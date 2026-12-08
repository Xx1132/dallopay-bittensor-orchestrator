// DalloPay Decentralized Settlement Risk & Invoice Orchestrator.
//   [DalloPay link read] → A (SN64 Chutes) → [B (SN60 Bitsec) ‖ C (SN50 Synth) → D (SN34 BitMind) ‖ E (SN22 Desearch) ‖ F (SN6 Numinous)]
//   → policy → x402 authorisation or block → audit report (narrative by SN64).
import { randomUUID } from 'node:crypto';
import { config as defaultConfig, SUBNETS } from './config.js';
import { CallLog } from './lib/calllog.js';
import { verifySubnetsOnChain } from './lib/chain.js';
import { runInvoiceStage, chutesChat } from './subnets/sn64-chutes.js';
import { runContractStage } from './subnets/sn60-bitsec.js';
import { runMarketStage } from './subnets/sn50-synth.js';
import { runEvidenceStage } from './subnets/sn34-bitmind.js';
import { runReputationStage } from './subnets/sn22-desearch.js';
import { runKnowledgeStage } from './subnets/sn6-numinous.js';
import { findLink, readLink, invoiceFromLink, linkFindings } from './dallopay-link.js';
import { decide, DEFAULT_POLICY } from './policy.js';
import { buildPaymentRequirements, signTicket, sha256 } from './x402.js';
import { loggedFetch } from './lib/calllog.js';
import { reportDigest } from './memo.js';
import { readMetagraphs } from './lib/metagraph.js';
import { stakeConsensus } from './consensus.js';

/** DalloPay's live public API: is the settlement asset an open payment rail on dallopay.com right now? */
export async function dallopayRail({ log, cfg = defaultConfig, fetchImpl, assetId = null } = {}) {
  const r = await loggedFetch(log, { stage: 'rail', subnet: 'DalloPay api/v1', netuid: null, mode: 'live', call: 'assets?operation=payment' },
    `${cfg.dallopayOrigin}/api/v1/assets?operation=payment`, { headers: { accept: 'application/json', 'user-agent': 'dallopay-settlement-orchestrator/2.1' } }, 8000, fetchImpl);
  const assets = r.ok && Array.isArray(r.data?.data?.assets) ? r.data.data.assets : null;
  const open = assets ? assets.filter((a) => a.available).map((a) => a.assetId) : [];
  return {
    ok: !!assets, endpoint: `${cfg.dallopayOrigin.replace(/^https?:\/\//, '')}/api/v1/assets`, status: r.status, latencyMs: r.latencyMs, error: assets ? null : r.error || 'unexpected payload',
    apiVersion: r.data?.apiVersion ?? null, assetCount: assets?.length ?? null, openRails: open,
    assetId, available: assetId && assets ? open.includes(assetId) : null,
  };
}

/** Compare on-chain identities with the subnet each stage claims to use. */
export function identityCheck(chain) {
  const rows = []; const drift = [];
  for (const [stage, s] of Object.entries(SUBNETS)) {
    const c = chain?.subnets?.[s.netuid];
    const onchainName = c?.identity?.subnet_name || null;
    const blob = `${onchainName || ''} ${c?.identity?.github_repo || ''}`.toLowerCase();
    const match = c ? s.expect.some((e) => blob.includes(e)) : null;
    if (c && (!c.registered || match === false)) drift.push(`SN${s.netuid} expected ${s.name}, chain says "${onchainName}"`);
    rows.push({ stage, netuid: s.netuid, expected: s.name, onchainName, github: c?.identity?.github_repo || null, url: c?.identity?.subnet_url || null, registered: c?.registered ?? null, neurons: c?.neurons ?? null, match });
  }
  return { rows, drift };
}

export async function runSettlement(request, opts = {}) {
  const cfg = opts.cfg || defaultConfig;
  const policy = { ...DEFAULT_POLICY, ...(opts.policy || {}) };
  const log = opts.log || new CallLog();
  const runId = opts.runId || randomUUID();
  const outerEmit = opts.emit || (() => {});
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  // Fail-closed: the first subnet veto freezes the settlement at once; later stages still finish for the audit.
  const timeline = []; let freeze = null; let weights = {};
  const emit = (ev) => {
    const at = Math.round(performance.now() - t0);
    if (ev.type === 'stage:start') timeline.push({ stage: ev.stage, netuid: ev.netuid, subnet: ev.subnet, stakeWeight: weights[ev.netuid] ?? null, startMs: at, doneMs: null, verdict: null });
    if (ev.type === 'stage:done') {
      const row = timeline.find((t) => t.stage === ev.stage && t.doneMs === null);
      const verdict = ev.result.hardBlock ? 'VETO' : ev.result.review ? 'REVIEW' : 'PASS';
      if (row) Object.assign(row, { doneMs: at, verdict, mode: ev.result.mode });
      outerEmit({ ...ev, atMs: at });
      if (verdict === 'VETO' && !freeze) {
        freeze = { stage: ev.stage, netuid: ev.result.netuid, subnet: ev.result.subnet, stakeWeight: weights[ev.result.netuid] ?? null, reason: ev.result.hardBlock, atMs: at };
        outerEmit({ type: 'freeze', ...freeze });
      }
      return;
    }
    outerEmit({ ...ev, atMs: at });
  };
  log.onEntry((e) => emit({ type: 'call', entry: e }));
  const ctx = { cfg, log, emit, fetch: opts.fetch, subnets: SUBNETS, policy, request };

  emit({ type: 'run:start', runId, startedAt });
  const chainP = verifySubnetsOnChain(Object.values(SUBNETS).map((s) => s.netuid), { log, cfg, fetchImpl: opts.fetch })
    .then((c) => { const id = identityCheck(c); const out = { ...c, ...id }; emit({ type: 'chain', chain: out }); return out; });

  const railP = dallopayRail({ log, cfg, fetchImpl: opts.fetch }).catch((e) => ({ ok: false, error: e.message }));

  // Live Finney metagraph: each subnet's stake-weighted vote weight, loaded before any subnet votes.
  const metagraph = await readMetagraphs(Object.values(SUBNETS).map((s) => s.netuid), { log, cfg, fetchImpl: opts.fetch });
  weights = metagraph.weights || {};
  emit({ type: 'metagraph', metagraph });

  // A DalloPay payment link in the request is read from DalloPay's public API and becomes the invoice.
  const linkId = request.dallopayLink ? findLink(request.dallopayLink) || findLink(`https://dallopay.com/pay/${String(request.dallopayLink).trim()}`) : findLink(request.text);
  let linkError = null;
  if (linkId) {
    emit({ type: 'link:start', id: linkId });
    const l = await readLink(ctx, linkId);
    if (l.ok) { const inv = invoiceFromLink(l.request, request.text); request = { ...request, linkInvoice: { invoice: inv, findings: linkFindings(inv) } }; ctx.request = request; }
    else linkError = l.error;
    emit({ type: 'link:done', id: linkId, ok: l.ok, error: l.error || null });
  }

  // Stage A — invoice structuring (gate for everything else)
  const A = await runInvoiceStage(ctx, request);
  if (linkError) A.signals.push(`DalloPay link ${linkId} could not be read (${linkError}); parsed the text instead`);
  const invoice = { ...A.output.invoice };
  for (const k of ['memo', 'payee_address', 'payee_name']) if (!invoice[k] && request[k]) invoice[k] = request[k];
  if (request.chain) invoice.chain = request.chain;
  A.output.invoice = invoice;

  let stages;
  if (A.hardBlock && !invoice.payee_address) {
    stages = [A];
  } else {
    const C = runMarketStage(ctx, invoice);
    const D = C.then((c) => { ctx.amountUsd = c.output.amountUsd; return runEvidenceStage(ctx, invoice, request); });
    stages = [A, ...(await Promise.all([runContractStage(ctx, invoice), C, D, runReputationStage(ctx, invoice), runKnowledgeStage(ctx, invoice)]))];
  }
  const chain = await chainP;
  const usdLike = ['USD', 'USDC', 'USDT', 'DAI', 'PYUSD'].includes(invoice.invoice_currency);
  const amountUsd = stages.find((s) => s.stage === 'C')?.output?.amountUsd ?? (usdLike ? invoice.amount ?? 0 : 0);
  const rail = await railP;
  const assetId = `${invoice.chain || 'base'}:${String(invoice.settlement_token || '').toLowerCase()}`;
  rail.assetId = assetId; rail.available = rail.ok ? rail.openRails.includes(assetId) : null;
  emit({ type: 'rail', rail });
  const verdict = decide(stages, { strictLive: cfg.strictLive, amountUsd, chain, policy });
  if (rail.ok && !rail.available) {
    verdict.reviews.push(`DalloPay api/v1 lists no open payment rail for ${assetId}`);
    if (verdict.decision === 'APPROVE') verdict.decision = 'REVIEW';
  }
  const consensus = stakeConsensus(stages, metagraph, { blockAt: policy.blockAt });
  emit({ type: 'consensus', consensus });
  if (verdict.decision === 'APPROVE' && consensus.decision !== 'APPROVE') { verdict.decision = 'REVIEW'; verdict.reviews.push(consensus.reason); }

  const baseReport = {
    runId, startedAt, product: 'DalloPay Decentralized Settlement Risk & Invoice Orchestrator',
    request: { text: request.text, dallopayLink: linkId, hasEvidence: !!(request.evidenceImage || invoice.evidence_url) },
    invoice, amountUsd, verdict,
    subnets: chain.rows, chainBlock: chain.block, chainError: chain.error || null,
    stages,
    freeze, timeline, dallopayRail: rail,
    metagraph: { block: metagraph.block, blockHash: metagraph.blockHash ?? null, source: metagraph.source ?? null, error: metagraph.error ?? null, weights: metagraph.weights, subnets: metagraph.subnets },
    consensus,
  };
  // The hash covers the evidence and every call made up to the decision; the SN64 narrative call that follows is kept apart.
  const auditCalls = log.entries.slice();
  const reportHash = reportDigest({ ...baseReport, calls: auditCalls });

  let settlement;
  if (verdict.decision === 'APPROVE') {
    const reqs = buildPaymentRequirements({ invoice, amountUsd, runId, resourceBase: opts.publicBaseUrl || '' });
    const ticket = signTicket({
      runId, decision: 'APPROVE', payTo: invoice.payee_address, invoiceId: invoice.invoice_id,
      amount: reqs.supported ? reqs.accepts[0].maxAmountRequired : String(invoice.amount), asset: reqs.supported ? reqs.accepts[0].asset : invoice.settlement_token,
      network: invoice.chain, reportHash, expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }, cfg.signingSecret);
    settlement = { status: 'AUTHORISED', x402: reqs, ticket };
  } else {
    settlement = { status: verdict.decision === 'BLOCK' ? 'BLOCKED' : 'HELD_FOR_REVIEW', x402: null, ticket: null };
  }

  const narrative = await auditNarrative(ctx, baseReport, verdict);
  const report = { ...baseReport, settlement, narrative, reportHash, calls: auditCalls, narrativeCalls: log.entries.slice(auditCalls.length), durationMs: Math.round(performance.now() - t0) };
  report.markdown = renderMarkdown(report);
  emit({ type: 'run:done', report });
  return report;
}

async function auditNarrative(ctx, r, v) {
  const template = () => {
    const top = Object.entries(v.contributions).sort((a, b) => b[1] - a[1])[0];
    return `${v.decision}: composite risk ${v.composite} from ${v.liveStages}/${v.totalStages} subnet stages with live data. ` +
      (v.reasons.length ? `Blocking evidence — ${v.reasons.join(' ')} ` : '') +
      (v.reviews.length ? `Review items — ${v.reviews.join(' ')} ` : '') +
      `Largest contributor: stage ${top?.[0]} (${top?.[1]}).`;
  };
  if (!ctx.cfg.chutes.key) return { text: template(), source: 'template (SN64 key not configured)' };
  const brief = { decision: v.decision, composite: v.composite, reasons: v.reasons, reviews: v.reviews, invoice: r.invoice, stages: r.stages.map((s) => ({ stage: s.stage, subnet: `SN${s.netuid} ${s.subnet}`, mode: s.mode, risk: s.risk, signals: s.signals.slice(0, 5) })) };
  const res = await chutesChat(ctx, 'A', [
    { role: 'system', content: 'You are a payments risk auditor. Write a 4-6 sentence audit rationale for the decision, citing which Bittensor subnet produced each piece of evidence and noting any stage that ran on fallback. Do not change the decision. Plain text.' },
    { role: 'user', content: JSON.stringify(brief) },
  ], { maxTokens: 400 }).catch((e) => ({ ok: false, error: e.message }));
  const text = res.ok ? res.content.replace(/<think>[\s\S]*?<\/think>/g, '').trim() : '';
  return text ? { text, source: `SN64 Chutes · ${res.model}` } : { text: template(), source: `template (SN64 narrative failed: ${res.error || 'empty'})` };
}

export function renderMarkdown(r) {
  const v = r.verdict;
  const lines = [
    `# DalloPay Settlement Audit — ${v.decision}`, '',
    `- Run: \`${r.runId}\` · ${r.startedAt} · ${r.durationMs} ms`,
    `- Report hash (sha256): \`${r.reportHash}\``,
    `- Bittensor Finney block: ${r.chainBlock ?? 'n/a'}${r.chainError ? ` (registry check failed: ${r.chainError})` : ''}`,
    `- Composite risk: **${v.composite}** · live subnet stages: ${v.liveStages}/${v.totalStages}`,
    `- Settlement: **${r.settlement.status}**`, '',
    '## Invoice', '', '```json', JSON.stringify(r.invoice, null, 2), '```', '',
    '## Subnet evidence', '', '| Stage | NetUID | Subnet (on-chain) | Mode | Risk | Latency | Key signals |', '|---|---|---|---|---|---|---|',
    ...r.stages.map((s) => {
      const id = r.subnets.find((x) => x.netuid === s.netuid);
      return `| ${s.stage} | ${s.netuid} | ${s.subnet} (${id?.onchainName ?? '?'}) | ${s.mode}${s.fallbackReason ? ` — ${s.fallbackReason}` : ''} | ${s.risk.toFixed(2)} | ${s.latencyMs} ms | ${s.signals.slice(0, 3).join('<br>').replace(/\|/g, '/')} |`;
    }), '',
    '## Decision', '', ...(v.reasons.length ? v.reasons.map((x) => `- BLOCK: ${x}`) : []), ...(v.reviews.length ? v.reviews.map((x) => `- REVIEW: ${x}`) : []),
    ...(!v.reasons.length && !v.reviews.length ? ['- All gates passed.'] : []), '',
    '## Rationale', '', `${r.narrative.text}`, '', `_source: ${r.narrative.source}_`, '',
    '## Call log', '', '| Time | Stage | Target | Call | Status | Latency |', '|---|---|---|---|---|---|',
    ...[...r.calls, ...(r.narrativeCalls || [])].map((c) => `| ${c.at.slice(11, 23)} | ${c.stage} | ${c.netuid ? `SN${c.netuid} ` : ''}${c.subnet} | ${c.call} → ${c.endpoint} | ${c.ok ? c.status : `ERR ${c.status} ${String(c.error || '').slice(0, 60).replace(/\|/g, '/')}`} | ${c.latencyMs} ms |`),
  ];
  return lines.join('\n');
}
