// Records every demo scenario against the real endpoints into public/replay.json, so a static
// host (no server, no keys) can play back real runs. The UI labels these runs "REPLAY".
// Usage: node scripts/record-replay.mjs
import { writeFileSync } from 'node:fs';
import { runSettlement } from '../src/pipeline.js';
import { SCENARIOS } from '../src/scenarios.js';
import { config, SUBNETS } from '../src/config.js';
import { CallLog } from '../src/lib/calllog.js';
import { warmRealized } from '../src/subnets/sn50-realized.js';
await warmRealized({ cfg: config, log: new CallLog(), subnets: SUBNETS });

const runs = [];
for (const s of SCENARIOS) {
  const r = await runSettlement({ text: s.text, evidenceImage: s.evidenceImage || null, settlementHorizonHours: s.settlementHorizonHours });
  const { markdown, ...rest } = r;
  runs.push({ ...rest, markdown, scenario: s.id, title: s.title, expect: s.expect });
  console.log(`${r.verdict.decision === s.expect ? 'PASS' : 'FAIL'} ${s.id.padEnd(15)} ${r.verdict.decision.padEnd(7)} live ${r.verdict.liveStages}/${r.verdict.totalStages} ${r.durationMs}ms`);
}
const out = { recordedAt: new Date().toISOString(), note: 'Real runs recorded with the keys configured at record time; each stage says live, partial-live, not-applicable or fallback.', runs };
writeFileSync(new URL('../public/replay.json', import.meta.url), JSON.stringify(out));
console.log(`wrote public/replay.json (${runs.length} runs)`);
