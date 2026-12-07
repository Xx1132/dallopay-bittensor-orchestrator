// Decision policy: fuses the six subnet stage results into APPROVE / REVIEW / BLOCK.
export const DEFAULT_POLICY = {
  weights: { A: 0.1, B: 0.2, C: 0.15, D: 0.2, E: 0.2, F: 0.15 },
  blockAt: 0.55,
  reviewAt: 0.3,
  maxAutoApproveUsd: 50000,
  evidenceRequiredAboveUsd: 5000,
  aiImageBlockConfidence: 0.8,
};

/**
 * @param stages  array of stage results (A–F)
 * @param ctx     { strictLive, amountUsd, chain: on-chain verification, policy }
 */
export function decide(stages, { strictLive = false, amountUsd = 0, chain = null, policy = DEFAULT_POLICY } = {}) {
  const by = Object.fromEntries(stages.map((s) => [s.stage, s]));
  const composite = Math.round(stages.reduce((a, s) => a + (policy.weights[s.stage] ?? 0) * s.risk, 0) * 1000) / 1000;
  const reasons = []; const reviews = [];
  for (const s of stages) {
    if (s.hardBlock) reasons.push(`[${s.stage} · SN${s.netuid} ${s.subnet}] ${s.hardBlock}`);
    if (s.review) reviews.push(`[${s.stage} · SN${s.netuid} ${s.subnet}] ${s.review}`);
  }
  const live = stages.filter((s) => s.mode === 'live' || s.mode === 'partial-live' || s.mode === 'not-applicable');
  const degraded = stages.filter((s) => s.mode === 'fallback').map((s) => `SN${s.netuid} ${s.subnet}`);

  if (amountUsd > policy.maxAutoApproveUsd) reviews.push(`amount $${Math.round(amountUsd).toLocaleString('en-US')} exceeds auto-approve cap $${policy.maxAutoApproveUsd.toLocaleString('en-US')}`);
  if (chain?.drift?.length) reviews.push(`on-chain subnet identity drift: ${chain.drift.join('; ')}`);
  if (strictLive && degraded.length) reviews.push(`STRICT_LIVE: ${degraded.length} stage(s) ran on fallback (${degraded.join(', ')})`);

  let decision;
  if (reasons.length) decision = 'BLOCK';
  else if (composite >= policy.blockAt) { decision = 'BLOCK'; reasons.push(`composite risk ${composite} ≥ block threshold ${policy.blockAt}`); }
  else if (reviews.length || composite >= policy.reviewAt) { decision = 'REVIEW'; if (composite >= policy.reviewAt) reviews.push(`composite risk ${composite} ≥ review threshold ${policy.reviewAt}`); }
  else decision = 'APPROVE';

  return {
    decision, composite, reasons, reviews,
    liveStages: live.length, totalStages: stages.length, degradedStages: degraded,
    contributions: Object.fromEntries(stages.map((s) => [s.stage, Math.round((policy.weights[s.stage] ?? 0) * s.risk * 1000) / 1000])),
    gate: by.A?.output?.missing?.length ? `invoice missing ${by.A.output.missing.join(', ')}` : null,
  };
}
