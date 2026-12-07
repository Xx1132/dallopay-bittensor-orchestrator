// Stage F — Numinous (SN6): counterparty knowledge graph → brand-impersonation (BEC) check.
// SN6 miners forecast relationships between real-world entities and the subnet keeps the resulting knowledge graph.
// Keyless API (https://api.numinouslabs.io/api/v3/dkg/...). If the payee name claims to be an enterprise the graph
// tracks, a stablecoin invoice to an unverified address is the classic business-email-compromise pattern: hold it
// for review and show what SN6 knows about that entity. Countries in the graph are treated as jurisdictions.
import { loggedFetch } from '../lib/calllog.js';
import { runStage, meta } from './stage.js';

const JURISDICTIONS = new Set(['russia', 'united states', 'israel', 'china', 'ukraine', 'iran', 'north korea', 'european union', 'india', 'japan']);
const SANCTIONED = new Set(['russia', 'iran', 'north korea']);
const SUFFIX = /\b(inc|incorporated|corp|corporation|co|company|llc|ltd|limited|plc|group|holdings|technologies|technology|ag|sa|gmbh)\b\.?/g;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').replace(SUFFIX, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The graph entity a payee name claims to be, if any (whole-word match on the normalised name). */
export function matchEntity(payeeName, companies) {
  const p = norm(payeeName);
  if (!p) return null;
  let best = null;
  for (const c of companies || []) {
    const n = norm(c.name);
    if (n.length < 3) continue;
    if (new RegExp(`(^|\\s)${esc(n)}(\\s|$)`).test(p) && (!best || n.length > norm(best.name).length)) best = c;
  }
  return best;
}

async function recentStatements(ctx, entityName) {
  const base = ctx.cfg.numinous.url;
  const rounds = await loggedFetch(ctx.log, meta(ctx, 'F', 'dkg/rounds'), `${base}/api/v3/dkg/rounds`, {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
  const round = rounds.ok ? (rounds.data?.rounds || []).find((r) => r.status !== 'accepting') : null;
  if (!round) return [];
  const f = await loggedFetch(ctx.log, meta(ctx, 'F', 'dkg/round forecasts'), `${base}/api/v3/dkg/rounds/${encodeURIComponent(round.id)}/forecasts?limit=200`, {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
  const out = [];
  for (const x of f.ok ? f.data?.forecasts || [] : []) {
    if (x.question?.entity !== entityName) continue;
    for (const s of x.statements || []) if (s.statement?.head && s.statement?.relation) out.push(`${s.statement.head} ${s.statement.relation} ${s.statement.tail || ''}`.trim() + (s.status ? ` [${s.status}]` : ''));
  }
  return [...new Set(out)].slice(0, 5);
}

export function runKnowledgeStage(ctx, invoice) {
  return runStage(ctx, 'F', {
    hasKey: true, // keyless subnet API
    live: async () => {
      const r = await loggedFetch(ctx.log, meta(ctx, 'F', 'dkg/graph/companies'), `${ctx.cfg.numinous.url}/api/v3/dkg/graph/companies`, {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
      const companies = r.ok ? r.data?.companies : null;
      if (!Array.isArray(companies) || !companies.length) return { ok: false, error: r.error || 'unexpected SN6 graph payload' };
      const match = matchEntity(invoice.payee_name, companies);
      if (!match) {
        return { ok: true, risk: 0, signals: [`payee "${invoice.payee_name || '—'}" is not an entity in the SN6 knowledge graph (${companies.length} tracked) — no brand-impersonation signal`], output: { entities: companies.length, match: null, source: 'SN6 Numinous DKG' } };
      }
      const key = norm(match.name);
      if (JURISDICTIONS.has(key)) {
        const sanctioned = SANCTIONED.has(key);
        return {
          ok: true, risk: sanctioned ? 0.5 : 0.1,
          review: sanctioned ? `SN6: payee name references sanctioned jurisdiction "${match.name}" — compliance review` : null,
          signals: [`payee name references jurisdiction "${match.name}" in the SN6 graph (${match.relationships} relationships)`],
          output: { entities: companies.length, match: { name: match.name, type: 'jurisdiction', relationships: match.relationships }, source: 'SN6 Numinous DKG' },
        };
      }
      const statements = await recentStatements(ctx, match.name).catch(() => []);
      return {
        ok: true, risk: 0.45,
        review: `SN6: payee claims to be "${match.name}", an enterprise tracked by the SN6 knowledge graph — confirm this address through ${match.name}'s official channel before paying (business-email-compromise pattern)`,
        signals: [`payee matches SN6 entity "${match.name}" (${match.relationships} relationships, ${match.relationships_last_week} last week, latest ${match.latest_at})`,
          ...statements.map((s) => `SN6 forecast: ${s}`)],
        output: { entities: companies.length, match: { name: match.name, entityId: match.entity_id, relationships: match.relationships, lastWeek: match.relationships_last_week, latestAt: match.latest_at }, statements, source: 'SN6 Numinous DKG' },
      };
    },
    fallback: async () => ({ risk: 0.05, signals: ['SN6 knowledge graph unavailable — brand-impersonation check skipped (fallback)'], output: { source: 'none (fallback)' } }),
  });
}
