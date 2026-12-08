// Cloudflare Worker entry: the same pipeline and API as src/server.js, served from the edge.
// Static UI files come from the ASSETS binding (public/). Keys are Worker secrets (process.env).
import { config, SUBNETS } from './config.js';
import { runSettlement, identityCheck, dallopayRail } from './pipeline.js';
import { verifySubnetsOnChain } from './lib/chain.js';
import { verifyTicket } from './x402.js';
import { SCENARIOS, ADVERSARIAL } from './scenarios.js';
import { CallLog } from './lib/calllog.js';
import { PROOFS } from './proofs.js';
import { anchorHtml } from './anchor.js';
import { readMetagraphs } from './lib/metagraph.js';
import { dendriteKey } from './lib/dendrite.js';

const runs = new Map();
const remember = (r) => { runs.set(r.runId, r); if (runs.size > 100) runs.delete(runs.keys().next().value); };
const hits = new Map();
const rateLimited = (ip, limit = Number(process.env.RATE_LIMIT_PER_MIN || 30)) => {
  const now = Date.now(); const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr); return arr.length > limit;
};
const HEAD = { 'cache-control': 'no-store', 'access-control-allow-origin': '*' };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body, null, 2), { status, headers: { 'content-type': 'application/json', ...HEAD, ...headers } });
const fail = (code, message) => Object.assign(new Error(message), { code });

async function readJson(request) {
  const text = await request.text();
  if (text.length > 8 * 1024 * 1024) throw fail(413, 'body too large');
  try { return JSON.parse(text || '{}'); } catch { throw fail(400, 'invalid JSON'); }
}

function validate(b) {
  if (typeof b.text !== 'string' || b.text.trim().length < 8) throw fail(400, '"text" (natural-language payment request) is required');
  if (b.text.length > 4000) throw fail(400, '"text" too long (max 4000 chars)');
  if (b.evidenceImage && !/^(data:image\/[a-z+.-]+;base64,|https:\/\/)/i.test(b.evidenceImage)) throw fail(400, '"evidenceImage" must be an https URL or image data URI');
  const h = b.settlementHorizonHours == null ? undefined : Number(b.settlementHorizonHours);
  if (h !== undefined && !(h > 0 && h <= 720)) throw fail(400, '"settlementHorizonHours" must be 1–720');
  return { text: b.text.trim(), evidenceImage: b.evidenceImage || null, memo: b.memo || null, chain: b.chain || null, settlementHorizonHours: h };
}

function stream(run) {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter(); const enc = new TextEncoder();
  const write = (ev) => writer.write(enc.encode(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`)).catch(() => {});
  const done = run(write).catch((e) => write({ type: 'error', message: e.message })).finally(() => writer.close().catch(() => {}));
  return { response: new Response(readable, { headers: { 'content-type': 'text/event-stream', 'x-accel-buffering': 'no', ...HEAD } }), done };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const base = process.env.PUBLIC_BASE_URL || url.origin;
    const ip = request.headers.get('cf-connecting-ip') || 'x';
    try {
      if (request.method === 'OPTIONS') return new Response(null, { headers: { ...HEAD, 'access-control-allow-methods': 'GET,POST', 'access-control-allow-headers': 'content-type' } });
      if (request.method === 'GET' && url.pathname === '/api/health') {
        return json({ ok: true, service: 'dallopay-settlement-orchestrator', runtime: 'cloudflare-worker', strictLive: config.strictLive,
          keys: { chutes: !!config.chutes.key, bitsec: !!config.bitsec.key, synth: !!config.synth.key, bitmind: !!config.bitmind.key, desearch: !!config.desearch.key, numinous: true } });
      }
      if (request.method === 'GET' && url.pathname === '/api/subnets') {
        const chain = await verifySubnetsOnChain(Object.values(SUBNETS).map((s) => s.netuid), { cfg: config, force: url.searchParams.has('refresh') });
        return json({ block: chain.block, error: chain.error || null, latencyMs: chain.latencyMs, cached: !!chain.cached, ...identityCheck(chain), roles: SUBNETS });
      }
      if (request.method === 'GET' && url.pathname === '/api/dallopay') return json(await dallopayRail({ log: new CallLog(), cfg: config, assetId: 'base:usdc' }));
      if (request.method === 'GET' && url.pathname === '/api/scenarios') return json(SCENARIOS);
      if (request.method === 'GET' && url.pathname === '/api/adversarial') return json(ADVERSARIAL);
      if (request.method === 'GET' && url.pathname === '/api/proofs') return json(PROOFS);
      if (request.method === 'GET' && url.pathname === '/api/metagraph') { const mg = await readMetagraphs(Object.values(SUBNETS).map((s) => s.netuid), { log: new CallLog(), cfg: config, force: url.searchParams.has('refresh') }); return json(mg); }
      if (request.method === 'GET' && url.pathname === '/api/dendrite') { const k = await dendriteKey(); return json({ hotkey: k.hotkey, pubkey: k.pubkey, scheme: 'Ed25519', persistent: k.persistent, message: '{nonce}.{dendrite.hotkey}.{axon}.{uuid}.{computed_body_hash}' }); }
      if (request.method === 'GET' && url.pathname === '/anchor') return new Response(anchorHtml(PROOFS), { headers: { 'content-type': 'text/html; charset=utf-8', ...HEAD } });
      if (request.method === 'POST' && (url.pathname === '/api/settle' || url.pathname === '/api/settle/stream')) {
        if (rateLimited(ip)) return json({ error: 'rate limit: try again in a minute' }, 429);
        const body = validate(await readJson(request));
        if (url.pathname === '/api/settle') { const report = await runSettlement(body, { publicBaseUrl: base }); remember(report); return json(report); }
        const { response, done } = stream(async (write) => { const report = await runSettlement(body, { publicBaseUrl: base, emit: write }); remember(report); });
        ctx.waitUntil(done);
        return response;
      }
      let m;
      if (request.method === 'GET' && (m = url.pathname.match(/^\/api\/report\/([\w-]+)(\.md)?$/))) {
        const r = runs.get(m[1]); if (!r) return json({ error: 'unknown run (reports live in the worker that ran them; download the .json from the UI to keep one)' }, 404);
        return m[2] ? new Response(r.markdown, { headers: { 'content-type': 'text/markdown; charset=utf-8', ...HEAD } }) : json(r);
      }
      if (request.method === 'GET' && (m = url.pathname.match(/^\/api\/pay\/([\w-]+)$/))) {
        const r = runs.get(m[1]); if (!r) return json({ error: 'unknown run' }, 404);
        if (r.settlement.status !== 'AUTHORISED') return json({ error: `settlement ${r.settlement.status}`, reasons: r.verdict.reasons, reviews: r.verdict.reviews, freeze: r.freeze }, 403);
        if (!r.settlement.x402.supported) return json({ error: r.settlement.x402.reason, ticket: r.settlement.ticket }, 409);
        return json({ x402Version: 1, error: 'X-PAYMENT header is required', accepts: r.settlement.x402.accepts, dallopay: { ticket: r.settlement.ticket, reportHash: r.reportHash } }, 402);
      }
      if (request.method === 'POST' && url.pathname === '/api/ticket/verify') return json({ valid: verifyTicket(await readJson(request), config.signingSecret) });
      if (request.method === 'GET' && !url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: e.message }, e.code >= 400 && e.code < 600 ? e.code : 500);
    }
  },
};
