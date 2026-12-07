// Stage E — Desearch (SN22): real-time counterparty reputation, scam & sanctions intelligence
// via POST https://api.desearch.ai/search. Always combined with the local deny-list
// (exact address match) so a sanctions hit never depends on a search engine being up.
import { readFileSync } from 'node:fs';
import { loggedFetch } from '../lib/calllog.js';
import { runStage, meta } from './stage.js';

const DENY = JSON.parse(readFileSync(new URL('../../data/denylist.json', import.meta.url), 'utf8'));

const NEG = [
  [/\b(ofac|sdn list|sanction(ed|s)?|blocked persons?|treasury designat)/i, 'sanctions', 0.5],
  [/\b(scam|fraud(ulent)?|ponzi|rug[\s-]?pull|exit scam|phishing|drainer)\b/i, 'fraud', 0.3],
  [/\b(hack(ed)?|exploit(ed)?|stolen funds|lazarus|money launder)/i, 'incident', 0.25],
  [/\b(lawsuit|indicted|charged|sec (charges|complaint)|cease and desist)\b/i, 'legal', 0.15],
];

/** Score search results for adverse media about a counterparty. */
export function scoreAdverseMedia(name, results) {
  const hits = [];
  const n = (name || '').toLowerCase();
  for (const r of results || []) {
    const text = `${r.title || ''} ${r.snippet || ''} ${(r.highlights || []).join(' ')}`;
    if (n && !text.toLowerCase().includes(n.split(/\s+/)[0])) continue; // must be about this counterparty
    for (const [re, cat, w] of NEG) if (re.test(text)) hits.push({ cat, w, url: r.url || r.link, title: r.title });
  }
  const byCat = {};
  for (const h of hits) byCat[h.cat] = Math.max(byCat[h.cat] || 0, h.w);
  const risk = Math.min(1, Object.values(byCat).reduce((a, b) => a + b, 0));
  return { hits, categories: Object.keys(byCat), risk };
}

export function denylistCheck(invoice) {
  const addr = (invoice.payee_address || '').toLowerCase();
  const name = (invoice.payee_name || '').toLowerCase();
  const a = DENY.addresses.find((d) => d.address.toLowerCase() === addr);
  const nm = DENY.names.find((d) => name && name.includes(d.name.toLowerCase()));
  return { addressHit: a || null, nameHit: nm || null };
}

export function runReputationStage(ctx, invoice) {
  const deny = denylistCheck(invoice);
  const denySignals = [];
  let hardBlock = null; let baseRisk = 0;
  if (deny.addressHit) { hardBlock = `recipient address on deny-list (${deny.addressHit.list}: ${deny.addressHit.label})`; denySignals.push(`[critical] ${hardBlock}`); }
  if (deny.nameHit) { baseRisk += 0.4; denySignals.push(`[high] payee name matches deny-list entry "${deny.nameHit.name}" (${deny.nameHit.list})`); }

  return runStage(ctx, 'E', {
    hasKey: !!ctx.cfg.desearch.key,
    live: async () => {
      if (!ctx.cfg.desearch.key) return { ok: false, error: 'no API key configured' };
      if (!invoice.payee_name) return { ok: false, error: 'no counterparty name to search' };
      const query = `"${invoice.payee_name}" crypto payments scam OR fraud OR sanctions OR OFAC OR hack`;
      const r = await loggedFetch(ctx.log, meta(ctx, 'E', 'search'), ctx.cfg.desearch.url, {
        // Desearch docs: raw key in Authorization (no Bearer); send a User-Agent (a default one can get 403 "error code: 1010").
        method: 'POST', headers: { 'content-type': 'application/json', authorization: ctx.cfg.desearch.key, 'user-agent': 'dallopay-settlement-orchestrator/1.0' },
        body: JSON.stringify({ query, count: 10, summary: true }),
      }, ctx.cfg.stageTimeoutMs, ctx.fetch);
      if (!r.ok || !Array.isArray(r.data?.results)) return { ok: false, error: r.error || 'unexpected SN22 payload' };
      const s = scoreAdverseMedia(invoice.payee_name, r.data.results);
      const sanctions = s.categories.includes('sanctions');
      return {
        ok: true,
        risk: Math.min(1, baseRisk + s.risk),
        hardBlock,
        review: !hardBlock && sanctions ? `SN22: adverse sanctions media for "${invoice.payee_name}" — compliance review` : null,
        signals: [...denySignals, `SN22 scanned ${r.data.results.length} live sources`, ...(s.hits.length ? s.hits.slice(0, 4).map((h) => `[${h.cat}] ${h.title} — ${h.url}`) : ['no adverse media found'])],
        output: { query, resultCount: r.data.results.length, categories: s.categories, hits: s.hits.slice(0, 8), summary: r.data.summary?.text?.slice(0, 600) || null, denylist: deny, costUsd: r.data.cost_usd ?? null, source: 'SN22 Desearch /search' },
      };
    },
    fallback: async () => ({
      risk: Math.min(1, baseRisk + 0.1),
      hardBlock,
      signals: [...denySignals, 'live web intelligence unavailable — deny-list only (fallback)'],
      output: { denylist: deny, source: 'local deny-list (fallback)' },
    }),
  });
}
