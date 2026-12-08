// Stake-weighted consensus over the six subnet votes.
//
// Each stage casts one vote for its subnet: VETO (a hard finding), REVIEW (a held finding, or risk at the block
// threshold), APPROVE, or ABSTAIN (nothing to judge, e.g. no receipt image). The vote counts with the subnet's
// live Finney weight (TAO staked in the subnet × stake-weighted validator trust, see lib/metagraph.js) times an
// evidence factor: 1 for a live subnet answer, 0.8 partial-live, 0.5 for a labelled fallback.
//
// Rules (fail-closed):
//   • any VETO freezes the settlement at once. A veto cannot be outvoted by stake: a low-stake subnet that sees a
//     poisoned address still stops the payment. The freeze records the vetoing subnet's stake weight.
//   • otherwise settlement needs a stake-weighted supermajority: APPROVE ≥ 2/3 of the non-abstaining weight.
//   • without live stake weights there is no consensus to count, so the payment is held.
export const QUORUM = 2 / 3;
export const EVIDENCE = { live: 1, 'partial-live': 0.8, fallback: 0.5, 'not-applicable': 0 };

export function voteOf(stage, blockAt = 0.55) {
  if (stage.hardBlock) return 'VETO';
  if (stage.mode === 'not-applicable') return 'ABSTAIN';
  if (stage.review || stage.risk >= blockAt) return 'REVIEW';
  return 'APPROVE';
}

export function stakeConsensus(stages, metagraph, { blockAt = 0.55 } = {}) {
  const weights = metagraph?.weights || {};
  const have = !metagraph?.error && Object.keys(weights).length > 0;
  const votes = stages.map((s) => {
    const vote = voteOf(s, blockAt);
    const stakeWeight = weights[s.netuid] ?? 0;
    const evidence = vote === 'ABSTAIN' ? 0 : EVIDENCE[s.mode] ?? 0.5;
    return { stage: s.stage, netuid: s.netuid, subnet: s.subnet, vote, mode: s.mode, stakeWeight, evidence, effective: Math.round(stakeWeight * evidence * 10000) / 10000 };
  });
  const counted = votes.filter((v) => v.vote !== 'ABSTAIN');
  const total = counted.reduce((a, v) => a + v.effective, 0);
  const share = (k) => (total ? Math.round((counted.filter((v) => v.vote === k).reduce((a, v) => a + v.effective, 0) / total) * 10000) / 10000 : 0);
  const out = { quorum: Math.round(QUORUM * 10000) / 10000, votes, approveShare: share('APPROVE'), reviewShare: share('REVIEW'), vetoShare: share('VETO'), block: metagraph?.block ?? null };
  const vetoes = votes.filter((v) => v.vote === 'VETO');
  if (vetoes.length) return { ...out, decision: 'BLOCK', reason: `stake-weighted veto: ${vetoes.map((v) => `SN${v.netuid} ${v.subnet} (${(v.stakeWeight * 100).toFixed(1)}% of stake)`).join(', ')}` };
  if (!have) return { ...out, decision: 'REVIEW', reason: `no live Finney stake weights (${metagraph?.error || 'metagraph unavailable'}): consensus cannot be counted` };
  if (out.approveShare < QUORUM) return { ...out, decision: 'REVIEW', reason: `stake-weighted approval ${(out.approveShare * 100).toFixed(1)}% < ${(QUORUM * 100).toFixed(1)}% quorum` };
  return { ...out, decision: 'APPROVE', reason: `stake-weighted approval ${(out.approveShare * 100).toFixed(1)}% ≥ ${(QUORUM * 100).toFixed(1)}% quorum` };
}
