#!/usr/bin/env node
// Records the Base Sepolia transactions that carry the frozen memos.
//   node scripts/attach-proofs.mjs                → scans recent blocks for each memo
//   node scripts/attach-proofs.mjs settle=0x… block=0x…
// A wallet may relay through a smart account, so the memo is searched anywhere in the calldata.
import { readFileSync, writeFileSync } from 'node:fs';
import { findMemo } from '../src/memo.js';

const RPC = process.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org';
const rpc = async (method, params) => {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json(); if (j.error) throw new Error(`${method}: ${j.error.message}`); return j.result;
};
const file = (k) => new URL(`../proofs/${k}.json`, import.meta.url);
const proofs = Object.fromEntries(['settle', 'block'].map((k) => [k, JSON.parse(readFileSync(file(k), 'utf8'))]));
const given = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));

async function confirm(k, hash) {
  const [tx, rc] = await Promise.all([rpc('eth_getTransactionByHash', [hash]), rpc('eth_getTransactionReceipt', [hash])]);
  if (!tx || !rc) throw new Error(`${k}: ${hash} not found`);
  if (rc.status !== '0x1') throw new Error(`${k}: ${hash} reverted`);
  if (findMemo(tx.input) !== proofs[k].memo) throw new Error(`${k}: ${hash} does not carry the frozen memo`);
  return { txHash: hash, blockNumber: parseInt(rc.blockNumber, 16), from: tx.from, txTo: tx.to };
}

const todo = Object.keys(proofs).filter((k) => !proofs[k].txHash);
const found = {};
for (const k of todo) if (given[k]) found[k] = await confirm(k, given[k]);
const scan = todo.filter((k) => !found[k]);
if (scan.length) {
  const head = parseInt(await rpc('eth_blockNumber', []), 16);
  const depth = Number(process.env.SCAN_BLOCKS || 4000);
  console.log(`scanning blocks ${head - depth}–${head} for ${scan.join(', ')}…`);
  for (let n = head; n > head - depth && scan.some((k) => !found[k]); n -= 20) {
    const blocks = await Promise.all(Array.from({ length: 20 }, (_, i) => rpc('eth_getBlockByNumber', ['0x' + (n - i).toString(16), true]).catch(() => null)));
    for (const b of blocks) for (const tx of b?.transactions || []) {
      const memo = findMemo(tx.input);
      for (const k of scan) if (!found[k] && memo === proofs[k].memo) found[k] = await confirm(k, tx.hash);
    }
  }
}
for (const [k, v] of Object.entries(found)) {
  Object.assign(proofs[k], v);
  writeFileSync(file(k), JSON.stringify(proofs[k], null, 2) + '\n');
  console.log(`${k}: ${v.txHash} (block ${v.blockNumber})`);
}
const missing = todo.filter((k) => !found[k]);
if (missing.length) { console.log(`not found yet: ${missing.join(', ')}`); process.exitCode = 1; }
