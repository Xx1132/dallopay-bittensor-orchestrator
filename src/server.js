// Zero-dependency HTTP server: Web UI + JSON/SSE API + x402 pay endpoint.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, SUBNETS } from './config.js';
import { runSettlement, identityCheck, dallopayRail } from './pipeline.js';
import { verifySubnetsOnChain } from './lib/chain.js';
import { verifyTicket } from './x402.js';
import { SCENARIOS, ADVERSARIAL } from './scenarios.js';
import { PROOFS } from './proofs.js';
import { anchorHtml } from './anchor.js';
import { readMetagraphs } from './lib/metagraph.js';
import { dendriteKey } from './lib/dendrite.js';
import { warmRealized } from './subnets/sn50-realized.js';
import { CallLog } from './lib/calllog.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const MAX_BODY = 8 * 1024 * 1024;
const runs = new Map(); // runId → report (bounded)
const remember = (r) => { runs.set(r.runId, r); if (runs.size > 200) runs.delete(runs.keys().next().value); };

const hits = new Map();
function rateLimited(ip, limit = Number(process.env.RATE_LIMIT_PER_MIN || 20)) {
  const now = Date.now(); const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr); return arr.length > limit;
}

const send = (res, code, body, headers = {}) => {
  const isStr = typeof body === 'string';
  res.writeHead(code, { 'content-type': isStr ? 'text/plain; charset=utf-8' : 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(isStr ? body : JSON.stringify(body, null, 2));
};

async function readJson(req) {
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw Object.assign(new Error('body too large'), { code: 413 }); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { throw Object.assign(new Error('invalid JSON'), { code: 400 }); }
}

function validateRequest(b) {
  if (typeof b.text !== 'string' || b.text.trim().length < 8) throw Object.assign(new Error('"text" (natural-language payment request) is required'), { code: 400 });
  if (b.text.length > 4000) throw Object.assign(new Error('"text" too long (max 4000 chars)'), { code: 400 });
  if (b.evidenceImage && !/^(data:image\/[a-z+.-]+;base64,|https:\/\/)/i.test(b.evidenceImage)) throw Object.assign(new Error('"evidenceImage" must be an https URL or image data URI'), { code: 400 });
  const h = b.settlementHorizonHours == null ? undefined : Number(b.settlementHorizonHours);
  if (h !== undefined && !(h > 0 && h <= 720)) throw Object.assign(new Error('"settlementHorizonHours" must be 1–720'), { code: 400 });
  return { text: b.text.trim(), evidenceImage: b.evidenceImage || null, memo: b.memo || null, chain: b.chain || null, settlementHorizonHours: h };
}

const baseUrl = (req) => process.env.PUBLIC_BASE_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;

export function createApp() {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    try {
      if (req.method === 'GET' && url.pathname === '/api/health') {
        return send(res, 200, {
          ok: true, service: 'dallopay-settlement-orchestrator', strictLive: config.strictLive,
          keys: { chutes: !!config.chutes.key, bitsec: !!config.bitsec.key, synth: !!config.synth.key, bitmind: !!config.bitmind.key, desearch: !!config.desearch.key, numinous: true },
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/subnets') {
        const chain = await verifySubnetsOnChain(Object.values(SUBNETS).map((s) => s.netuid), { cfg: config, force: url.searchParams.has('refresh') });
        return send(res, 200, { block: chain.block, error: chain.error || null, latencyMs: chain.latencyMs, cached: !!chain.cached, ...identityCheck(chain), roles: SUBNETS });
      }
      if (req.method === 'GET' && url.pathname === '/api/scenarios') return send(res, 200, SCENARIOS);
      if (req.method === 'GET' && url.pathname === '/api/adversarial') return send(res, 200, ADVERSARIAL);
      if (req.method === 'GET' && url.pathname === '/api/proofs') return send(res, 200, PROOFS);
      if (req.method === 'GET' && url.pathname === '/api/metagraph') { const mg = await readMetagraphs(Object.values(SUBNETS).map((s) => s.netuid), { log: new CallLog(), cfg: config, force: url.searchParams.has('refresh') }); return send(res, 200, mg); }
      if (req.method === 'GET' && url.pathname === '/api/dendrite') { const k = await dendriteKey(); return send(res, 200, { hotkey: k.hotkey, pubkey: k.pubkey, scheme: 'Ed25519', persistent: k.persistent, message: '{nonce}.{dendrite.hotkey}.{axon}.{uuid}.{computed_body_hash}' }); }
      if (req.method === 'GET' && url.pathname === '/api/dallopay') return send(res, 200, await dallopayRail({ log: new CallLog(), cfg: config, assetId: 'base:usdc' }));
      if (req.method === 'GET' && url.pathname === '/anchor') return send(res, 200, anchorHtml(PROOFS), { 'content-type': 'text/html; charset=utf-8' });
      if (req.method === 'POST' && (url.pathname === '/api/settle' || url.pathname === '/api/settle/stream')) {
        if (rateLimited(ip)) return send(res, 429, { error: 'rate limit: try again in a minute' });
        const request = validateRequest(await readJson(req));
        if (url.pathname === '/api/settle') {
          const report = await runSettlement(request, { publicBaseUrl: baseUrl(req) });
          remember(report);
          return send(res, 200, report);
        }
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
        const write = (ev) => res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
        const report = await runSettlement(request, { publicBaseUrl: baseUrl(req), emit: write });
        remember(report);
        return res.end();
      }
      let m;
      if (req.method === 'GET' && (m = url.pathname.match(/^\/api\/report\/([\w-]+)(\.md)?$/))) {
        const r = runs.get(m[1]); if (!r) return send(res, 404, { error: 'unknown run' });
        return m[2] ? send(res, 200, r.markdown, { 'content-type': 'text/markdown; charset=utf-8' }) : send(res, 200, r);
      }
      if (req.method === 'GET' && (m = url.pathname.match(/^\/api\/pay\/([\w-]+)$/))) {
        const r = runs.get(m[1]); if (!r) return send(res, 404, { error: 'unknown run' });
        if (r.settlement.status !== 'AUTHORISED') return send(res, 403, { error: `settlement ${r.settlement.status}`, reasons: r.verdict.reasons, reviews: r.verdict.reviews, report: `/api/report/${r.runId}` });
        if (!r.settlement.x402.supported) return send(res, 409, { error: r.settlement.x402.reason, ticket: r.settlement.ticket });
        // x402: advertise payment requirements. A facilitator verifies/settles the X-PAYMENT header.
        return send(res, 402, { x402Version: 1, error: 'X-PAYMENT header is required', accepts: r.settlement.x402.accepts, dallopay: { ticket: r.settlement.ticket, reportHash: r.reportHash } });
      }
      if (req.method === 'POST' && url.pathname === '/api/ticket/verify') {
        const b = await readJson(req); return send(res, 200, { valid: verifyTicket(b, config.signingSecret) });
      }
      if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
        const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
        const file = join(PUBLIC, rel);
        if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden');
        try { const buf = await readFile(file); res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' }); return res.end(buf); }
        catch { return send(res, 404, 'not found'); }
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      if (!res.headersSent) return send(res, e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message });
      res.end();
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  createApp().listen(config.port, () => {
    const k = (v) => (v ? 'live' : 'fallback');
    console.log(`DalloPay orchestrator on http://localhost:${config.port}`);
    console.log(`  SN64 Chutes: ${k(config.chutes.key)} | SN60 Bitsec: registry live${config.bitsec.key ? ' + findings' : ''} | SN50 Synth: leaderboard live${config.synth.key ? ' + forecasts' : ''} | SN34 BitMind: ${k(config.bitmind.key)} | SN22 Desearch: ${k(config.desearch.key)} | SN6 Numinous: live (keyless)`);
    // Find SN50's newest scored realized path in the background (the API rate-limits bursts).
    warmRealized({ cfg: config, log: new CallLog(), subnets: SUBNETS }).then(() => console.log('  SN50 realized-path warm-up done'));
  });
}
