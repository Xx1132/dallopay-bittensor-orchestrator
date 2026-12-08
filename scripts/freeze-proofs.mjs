#!/usr/bin/env node
// Runs the clean scenario and the three Adversarial Replay attacks against the real subnet endpoints,
// and freezes the reports the Base Sepolia memos will carry: proofs/settle.json and proofs/block.json.
// Run once, before the transactions are sent; scripts/attach-proofs.mjs then records the tx hashes.
import { writeFileSync } from 'node:fs';
import { runSettlement } from '../src/pipeline.js';
import { SCENARIOS, ADVERSARIAL } from '../src/scenarios.js';
import { CHAIN_ID, AUDIT_SINK, SETTLE_VALUE_WEI, hashedPart, reportDigest, bundleDigest, settleMemo, blockMemo, memoHex } from '../src/memo.js';

const out = (name, data) => writeFileSync(new URL(`../proofs/${name}.json`, import.meta.url), JSON.stringify(data, null, 2) + '\n');

const clean = await runSettlement({ text: SCENARIOS.find((s) => s.id === 'clean').text });
if (clean.verdict.decision !== 'APPROVE') throw new Error(`clean scenario returned ${clean.verdict.decision}: ${[...clean.verdict.reasons, ...clean.verdict.reviews].join('; ')}`);
if (reportDigest(JSON.parse(JSON.stringify(clean))) !== clean.reportHash) throw new Error('clean report hash does not survive a JSON round trip');
const sMemo = settleMemo(clean.runId, clean.reportHash);
out('settle', {
  kind: 'settle', title: 'Clean vendor payment → APPROVE → settlement', chainId: CHAIN_ID,
  to: clean.invoice.payee_address, valueWei: SETTLE_VALUE_WEI, memo: sMemo, data: memoHex(sMemo),
  reportHash: clean.reportHash, decision: clean.verdict.decision, finneyBlock: clean.chainBlock,
  report: hashedPart(clean), txHash: null, blockNumber: null,
});

const attacks = await Promise.all(ADVERSARIAL.map((a) => runSettlement({ text: a.text })));
attacks.forEach((r, i) => {
  if (r.verdict.decision !== 'BLOCK' || !r.freeze) throw new Error(`${ADVERSARIAL[i].id} was not frozen: ${r.verdict.decision}`);
  if (reportDigest(JSON.parse(JSON.stringify(r))) !== r.reportHash) throw new Error(`${ADVERSARIAL[i].id} hash does not survive a JSON round trip`);
});
const hashes = attacks.map((r) => r.reportHash);
const bundleHash = bundleDigest(hashes);
const vetoes = attacks.map((r) => `SN${r.freeze.netuid}`);
const bMemo = blockMemo(bundleHash, vetoes);
out('block', {
  kind: 'block', title: 'Adversarial Attack Replay → 3 × fail-closed BLOCK → audit log', chainId: CHAIN_ID,
  to: AUDIT_SINK, valueWei: '0', memo: bMemo, data: memoHex(bMemo), bundleHash, vetoes,
  attacks: attacks.map((r, i) => ({ scenario: ADVERSARIAL[i].id, attack: ADVERSARIAL[i].attack, reportHash: r.reportHash, freeze: r.freeze, report: hashedPart(r) })),
  txHash: null, blockNumber: null,
});

console.log(`settle: ${sMemo}`);
console.log(`block:  ${bMemo}`);
for (const [i, r] of attacks.entries()) console.log(`  ${ADVERSARIAL[i].id}: frozen by SN${r.freeze.netuid} ${r.freeze.subnet} at ${r.freeze.atMs} ms: ${r.freeze.reason}`);
