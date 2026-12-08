#!/usr/bin/env node
// DalloPay orchestrator: 10-second self-check for judges. One line, no install, no keys:
//   curl -sL https://raw.githubusercontent.com/Xx1132/dallopay-bittensor-orchestrator/main/scripts/verify.mjs | node
// It checks, against live services:
//   1. Bittensor Finney: the six NetUIDs are registered and carry the expected subnet identities
//   2. the six subnets answer an Adversarial Replay: three attacks, each frozen by a subnet veto
//   3. every report hash is recomputed here from the report the server returned
//   4. a clean invoice is approved with x402 payment requirements
//   5. Base Sepolia: the settlement tx and the block audit-log tx carry the frozen memos, succeeded,
//      and their report hashes recompute from the published records
//   6. dallopay.com/api/v1 answers live
//   7. the live Finney metagraph: six stake-weighted vote weights, SubnetTAO re-read from Finney here
//   8. every subnet call carries an Ed25519 dendrite signature that verifies here
// Self-contained on purpose (no imports, Node 18+, built-in fetch and Web Crypto): it trusts nothing in this repo,
// and runs both as a file (ES module) and piped into `node` (CommonJS).

const BASE = (process.env.ORCH_URL || 'https://dallopay-bittensor-orchestrator.nanna5934.workers.dev').replace(/\/$/, '');
const RPC = process.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org';
const DALLOPAY = process.env.DALLOPAY_ORIGIN || 'https://dallopay.com';
const EXPECT = { 64: 'chutes', 60: 'bitsec', 50: 'synth', 34: ['bitmind', 'yugos'], 22: 'desearch', 6: 'numinous' };
const HASHED_KEYS = ['runId', 'startedAt', 'product', 'request', 'invoice', 'amountUsd', 'verdict', 'subnets', 'chainBlock', 'chainError', 'stages', 'freeze', 'timeline', 'dallopayRail', 'metagraph', 'consensus', 'calls'];

const sha = async (s) => Buffer.from(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');
const digest = (r) => sha(JSON.stringify(Object.fromEntries(HASHED_KEYS.map((k) => [k, r[k] === undefined ? null : r[k]]))));
const findMemo = (hex) => Buffer.from(String(hex || '').replace(/^0x/, ''), 'hex').toString('latin1').match(/DPO1\|(?:SETTLE|BLOCK)\|[\x21-\x7e]+/)?.[0] ?? null;
const t0 = Date.now();
const results = [];
const C = process.stdout.isTTY ? { g: '\x1b[32m', r: '\x1b[31m', d: '\x1b[2m', b: '\x1b[1m', x: '\x1b[0m' } : { g: '', r: '', d: '', b: '', x: '' };
// Each part writes its own lines; they print in order once all parts are done (the parts run in parallel).
const checker = (lines) => (name, ok, detail = '') => { results.push({ name, ok }); lines.push(`${ok ? `${C.g}✓` : `${C.r}✗`}${C.x} ${name}${detail ? ` ${C.d}${detail}${C.x}` : ''}`); return ok; };

async function http(url, init = {}, ms = 30000) {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal, headers: { 'content-type': 'application/json', 'user-agent': 'dallopay-verify/1.0', ...(init.headers || {}) } });
    const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, body };
  } finally { clearTimeout(timer); }
}
const rpc = async (method, params) => { const r = await http(RPC, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); if (r.body?.error) throw new Error(r.body.error.message); return r.body?.result; };
const settle = (text) => http(`${BASE}/api/settle`, { method: 'POST', body: JSON.stringify({ text }) }, 60000);

async function subnets(check) {
  const r = await http(`${BASE}/api/subnets`);
  const rows = r.body?.rows || [];
  for (const [uid, exp] of Object.entries(EXPECT)) {
    const row = rows.find((x) => x.netuid === Number(uid));
    const name = `${row?.onchainName || ''} ${row?.github || ''}`.toLowerCase();
    check(`Finney SN${uid} registered as ${[].concat(exp)[0]}`, !!row?.registered && [].concat(exp).some((e) => name.includes(e)), row ? `"${row.onchainName}", ${row.neurons} neurons, block #${r.body.block}` : `HTTP ${r.status}`);
  }
}

async function replay(check) {
  const attacks = (await http(`${BASE}/api/adversarial`)).body || [];
  check('Adversarial Replay: three attack invoices published', attacks.length === 3, attacks.map((a) => a.attack).join(', '));
  const runs = await Promise.all(attacks.map((a) => settle(a.text)));
  for (const [i, r] of runs.entries()) {
    const rep = r.body || {}; const a = attacks[i];
    const stages = (rep.stages || []).map((s) => `SN${s.netuid}:${s.mode}`);
    check(`  ${a.attack}: six subnets answered`, new Set((rep.stages || []).map((s) => s.netuid)).size === 6, stages.join(' '));
    check(`  ${a.attack}: settlement frozen by a subnet veto`, rep.verdict?.decision === 'BLOCK' && !!rep.freeze && rep.settlement?.status === 'BLOCKED' && !rep.settlement?.x402,
      rep.freeze ? `SN${rep.freeze.netuid} ${rep.freeze.subnet} at ${rep.freeze.atMs} ms: ${rep.freeze.reason}` : `decision ${rep.verdict?.decision}`);
    check(`  ${a.attack}: report hash recomputed here`, !!rep.reportHash && (await digest(rep)) === rep.reportHash, rep.reportHash);
    const c = rep.consensus || {};
    check(`  ${a.attack}: stake-weighted consensus BLOCK, freeze carries the vetoing subnet's stake`, c.decision === 'BLOCK' && typeof rep.freeze?.stakeWeight === 'number' && rep.freeze.stakeWeight === rep.metagraph?.weights?.[rep.freeze.netuid],
      `veto ${((c.vetoShare || 0) * 100).toFixed(1)}% · SN${rep.freeze?.netuid} weight ${rep.freeze?.stakeWeight}`);
    const syn = (rep.calls || []).filter((x) => x.synapse);
    const ok = (await Promise.all(syn.map((x) => verifySyn(x.synapse)))).filter(Boolean).length;
    check(`  ${a.attack}: Ed25519 dendrite signatures verify`, syn.length > 0 && ok === syn.length, `${ok}/${syn.length} synapses, hotkey ${syn[0]?.synapse.dendrite.hotkey || '—'}`);
  }
}

async function clean(check) {
  const scenarios = (await http(`${BASE}/api/scenarios`)).body || [];
  const s = scenarios.find((x) => x.id === 'clean');
  const rep = (await settle(s.text)).body || {};
  check('Clean invoice approved with x402 requirements', rep.verdict?.decision === 'APPROVE' && rep.settlement?.x402?.supported === true,
    rep.settlement?.x402?.accepts ? `${rep.settlement.x402.accepts[0].maxAmountRequired} USDC units → ${rep.settlement.x402.accepts[0].payTo}` : rep.verdict?.decision);
  check('  clean report hash recomputed here', !!rep.reportHash && (await digest(rep)) === rep.reportHash, rep.reportHash);
}

async function onchain(check) {
  const proofs = (await http(`${BASE}/api/proofs`)).body || {};
  for (const k of ['settle', 'block']) {
    const p = proofs[k];
    if (!p?.txHash) { check(`Base Sepolia ${k} tx`, false, 'not anchored yet'); continue; }
    if (k === 'settle') check('  settle record hash recomputes', (await digest(p.report)) === p.reportHash && p.memo === `DPO1|SETTLE|${p.report.runId}|${p.reportHash}`, p.reportHash);
    else {
      const each = (await Promise.all(p.attacks.map(async (a) => (await digest(a.report)) === a.reportHash && a.report.verdict?.decision === 'BLOCK' && !!a.report.freeze))).every(Boolean);
      const bundle = await sha(JSON.stringify(p.attacks.map((a) => a.reportHash)));
      check('  block audit records recompute (3 frozen attacks)', each && bundle === p.bundleHash && p.memo === `DPO1|BLOCK|adversarial-replay|${bundle}|${p.vetoes.join(',')}`, `bundle ${bundle}`);
    }
    const [tx, rc] = await Promise.all([rpc('eth_getTransactionByHash', [p.txHash]), rpc('eth_getTransactionReceipt', [p.txHash])]);
    const memo = findMemo(tx?.input);
    check(`Base Sepolia ${k} tx carries the memo and succeeded`, rc?.status === '0x1' && memo === p.memo, `${p.txHash} block ${rc ? parseInt(rc.blockNumber, 16) : '?'}`);
    if (k === 'settle' && rc) {
      const n = parseInt(rc.blockNumber, 16);
      const [before, after] = await Promise.all([rpc('eth_getBalance', [p.to, '0x' + (n - 1).toString(16)]), rpc('eth_getBalance', [p.to, '0x' + n.toString(16)])]);
      const got = BigInt(after) - BigInt(before);
      check('  payee received the settled value in that block', got >= BigInt(p.valueWei), `${got} wei → ${p.to}`);
    }
  }
}

// SubtensorModule.SubnetTAO storage key = twox128("SubtensorModule") ++ twox128("SubnetTAO") ++ netuid (u16 LE).
const SUBNET_TAO = '0x658faa385070e074c85bf6b568cf05557a57dce016211512d1700561066b85a3';
const le16 = (n) => (n & 255).toString(16).padStart(2, '0') + (n >> 8).toString(16).padStart(2, '0');
const u64le = (h) => { const b = Buffer.from(String(h || '').replace(/^0x/, ''), 'hex'); return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : 0; };

async function metagraph(check) {
  const mg = (await http(`${BASE}/api/metagraph`)).body || {};
  const uids = Object.keys(EXPECT);
  const sum = uids.reduce((a, u) => a + (mg.weights?.[u] || 0), 0);
  check('Finney metagraph read at the finalized head', !!mg.block && uids.every((u) => mg.subnets?.[u]), `block #${mg.block}, ${mg.source || mg.error}`);
  check('  six stake-weighted vote weights sum to 1', Math.abs(sum - 1) < 0.001, uids.map((u) => `SN${u} ${((mg.weights?.[u] || 0) * 100).toFixed(1)}%`).join(' '));
  // Read SubnetTAO straight from Finney at the same block and compare with what the server reported.
  const FINNEY = process.env.FINNEY_RPC_URL || 'https://entrypoint-finney.opentensor.ai:443';
  const keys = uids.map((u) => SUBNET_TAO + le16(Number(u)));
  const r = await http(FINNEY, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'state_queryStorageAt', params: [keys, mg.blockHash] }) });
  const vals = Object.fromEntries(r.body?.result?.[0]?.changes || []);
  const mine = uids.map((u, i) => u64le(vals[keys[i]]) / 1e9);
  const same = uids.every((u, i) => Math.abs(mine[i] - (mg.subnets?.[u]?.taoStake ?? -1)) < 1e-6);
  check('  SubnetTAO re-read from Finney here matches', same, uids.map((u, i) => `SN${u} ${Math.round(mine[i]).toLocaleString('en-US')} τ`).join(' '));
}

async function verifySyn(s) {
  try {
    const msg = `${s.dendrite.nonce}.${s.dendrite.hotkey}.${s.axon.ip}.${s.dendrite.uuid}.${s.computed_body_hash}`;
    const key = await globalThis.crypto.subtle.importKey('raw', Buffer.from(s.dendrite.pubkey, 'hex'), { name: 'Ed25519' }, false, ['verify']);
    return await globalThis.crypto.subtle.verify({ name: 'Ed25519' }, key, Buffer.from(s.dendrite.signature, 'hex'), new TextEncoder().encode(msg));
  } catch { return false; }
}

async function dallopay(check) {
  const r = await http(`${DALLOPAY}/api/v1/assets?operation=payment`);
  const assets = r.body?.data?.assets || [];
  check('dallopay.com/api/v1 answers live', r.status === 200 && assets.length > 0, `${assets.length} assets, open rails: ${assets.filter((a) => a.available).map((a) => a.assetId).join(', ')}`);
}

(async () => {
  console.log(`${C.b}DalloPay × Bittensor: settlement orchestrator self-check${C.x} ${C.d}(${BASE})${C.x}`);
  const parts = [['Finney registry', subnets], ['Finney metagraph stake weights', metagraph], ['Adversarial Replay', replay], ['Clean settlement', clean], ['Base Sepolia proofs', onchain], ['DalloPay live API', dallopay]];
  const lines = parts.map(() => []);
  const outs = await Promise.allSettled(parts.map(([, fn], i) => fn(checker(lines[i]))));
  outs.forEach((o, i) => { if (o.status === 'rejected') checker(lines[i])(`${parts[i][0]} could not run`, false, String(o.reason?.message || o.reason)); });
  parts.forEach(([title], i) => { console.log(`
${C.b}${title}${C.x}`); for (const l of lines[i]) console.log(l); });
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${failed ? `${C.r}${failed} of ${results.length} checks failed` : `${C.g}all ${results.length} checks passed`}${C.x} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exitCode = failed ? 1 : 0;
})();
