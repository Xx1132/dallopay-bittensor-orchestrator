// On-chain audit memos (Base Sepolia calldata) and the exact bytes the report hash covers.
// verify.mjs repeats these few lines on purpose: a judge's check must not depend on this repo's code.
import { createHash } from 'node:crypto';

export const CHAIN_ID = 84532; // Base Sepolia
export const AUDIT_SINK = '0x5B35cc6D29896e87e1bE24976594d3dD5C95672B'; // keccak256('dallopay-audit-sink'), nobody's key
export const SETTLE_VALUE_WEI = '1000000000000'; // 0.000001 ETH testnet dust: the settlement leg of the demo

/** The report fields the SHA-256 covers, in this order. */
export const HASHED_KEYS = ['runId', 'startedAt', 'product', 'request', 'invoice', 'amountUsd', 'verdict', 'subnets', 'chainBlock', 'chainError', 'stages', 'freeze', 'timeline', 'dallopayRail', 'metagraph', 'consensus', 'calls'];
export const hashedPart = (r) => Object.fromEntries(HASHED_KEYS.map((k) => [k, r[k] === undefined ? null : r[k]]));
const sha = (s) => createHash('sha256').update(s).digest('hex');
export const reportDigest = (r) => sha(JSON.stringify(hashedPart(r)));
/** One digest over the attack reports of an Adversarial Replay, in run order. */
export const bundleDigest = (hashes) => sha(JSON.stringify(hashes));

export const settleMemo = (runId, reportHash) => `DPO1|SETTLE|${runId}|${reportHash}`;
export const blockMemo = (bundleHash, vetoes) => `DPO1|BLOCK|adversarial-replay|${bundleHash}|${vetoes.join(',')}`;
export const memoHex = (memo) => '0x' + Buffer.from(memo, 'utf8').toString('hex');

/** Finds a DPO1 memo anywhere in calldata (also nested inside a smart-account execute() call). */
export function findMemo(inputHex) {
  const text = Buffer.from(String(inputHex || '').replace(/^0x/, ''), 'hex').toString('latin1');
  return text.match(/DPO1\|(?:SETTLE|BLOCK)\|[\x21-\x7e]+/)?.[0] ?? null;
}
