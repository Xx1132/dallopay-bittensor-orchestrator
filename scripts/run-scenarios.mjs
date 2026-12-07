// Runs every demo scenario against the real endpoints and prints decision + per-stage mode.
// Usage: node scripts/run-scenarios.mjs [--json out.json]
import { writeFileSync } from 'node:fs';
import { runSettlement } from '../src/pipeline.js';
import { SCENARIOS } from '../src/scenarios.js';
import { config, SUBNETS } from '../src/config.js';
import { CallLog } from '../src/lib/calllog.js';
import { warmRealized } from '../src/subnets/sn50-realized.js';
await warmRealized({ cfg: config, log: new CallLog(), subnets: SUBNETS });
const out = [];
for (const s of SCENARIOS) {
  const r = await runSettlement({ text: s.text, evidenceImage: s.evidenceImage || null, settlementHorizonHours: s.settlementHorizonHours });
  const ok = r.verdict.decision === s.expect;
  console.log(`${ok ? 'PASS' : 'DIFF'} ${s.id.padEnd(15)} expected ${s.expect.padEnd(7)} got ${r.verdict.decision.padEnd(7)} composite ${r.verdict.composite} live ${r.verdict.liveStages}/${r.verdict.totalStages} ${r.durationMs}ms`);
  for (const st of r.stages) console.log(`     ${st.stage} SN${String(st.netuid).padEnd(2)} ${st.subnet.padEnd(8)} ${st.mode.padEnd(14)} risk ${st.risk.toFixed(2)} ${String(st.latencyMs).padStart(5)}ms  ${st.hardBlock || st.review || st.signals[0] || ''}`);
  out.push({ scenario: s.id, expect: s.expect, decision: r.verdict.decision, composite: r.verdict.composite, liveStages: r.verdict.liveStages, stages: r.stages.map(({ stage, netuid, subnet, mode, fallbackReason, risk, latencyMs, hardBlock, review, signals }) => ({ stage, netuid, subnet, mode, fallbackReason, risk, latencyMs, hardBlock, review, signals })), subnets: r.subnets, chainBlock: r.chainBlock, calls: r.calls, reportHash: r.reportHash });
}
const i = process.argv.indexOf('--json');
if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify({ generatedAt: new Date().toISOString(), runs: out }, null, 2));
