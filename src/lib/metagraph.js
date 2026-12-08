// Live Finney metagraph for the six subnets, read straight from SubtensorModule storage in one
// state_queryStorageAt call (no SDK, no key):
//   SubnetTAO            TAO staked in the subnet's pool (rao, u64)     → the subnet's economic weight
//   ValidatorPermit      Vec<bool>   which UIDs may validate
//   StakeWeight          Vec<u16>    each UID's normalised stake weight
//   ValidatorTrust       Vec<u16>    how far each validator's weights agree with consensus
//   Consensus, Incentive Vec<u16>    miner consensus / incentive
//   Active               Vec<bool>
//   LastUpdate           Vec<u64>    block each UID last set weights
//   Tempo                u16         blocks per epoch
// Validators that are inactive, have no stake, or have not set weights for 3 tempos are filtered out
// before anything is averaged (the same filter a dendrite applies to unresponsive axons).
import { twox128 } from './xxhash64.js';
import { loggedFetch } from './calllog.js';

const PALLET = twox128('SubtensorModule');
const le16 = (n) => (n & 255).toString(16).padStart(2, '0') + (n >> 8).toString(16).padStart(2, '0');
export const metagraphKey = (item, netuid) => '0x' + PALLET + twox128(item) + le16(netuid);
const key = metagraphKey;
export const ITEMS = ['SubnetTAO', 'ValidatorPermit', 'StakeWeight', 'ValidatorTrust', 'Consensus', 'Incentive', 'Active', 'LastUpdate', 'Tempo'];
const U16 = 65535;

const bytes = (h) => Uint8Array.from(Buffer.from(String(h || '').replace(/^0x/, ''), 'hex'));
function compact(b, o) {
  const m = b[o] & 3;
  if (m === 0) return [b[o] >> 2, 1];
  if (m === 1) return [(b[o] | (b[o + 1] << 8)) >> 2, 2];
  if (m === 2) return [(b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 2, 4];
  throw new Error('big compact');
}
const vec = (h, size, read) => { const b = bytes(h); if (!b.length) return []; const [n, o] = compact(b, 0); return Array.from({ length: n }, (_, i) => read(b, o + i * size)); };
export const decode = {
  bools: (h) => vec(h, 1, (b, o) => b[o] === 1),
  u16s: (h) => vec(h, 2, (b, o) => b[o] | (b[o + 1] << 8)),
  u64s: (h) => vec(h, 8, (b, o) => Number(new DataView(b.buffer, b.byteOffset + o, 8).getBigUint64(0, true))),
  u64: (h) => { const b = bytes(h); return b.length >= 8 ? Number(new DataView(b.buffer, b.byteOffset, 8).getBigUint64(0, true)) : 0; },
  u16: (h) => { const b = bytes(h); return b.length >= 2 ? b[0] | (b[1] << 8) : 0; },
};

/** Per-subnet figures from raw storage values. Pure, so tests can feed it vectors. */
export function summarise(raw, block) {
  const permit = decode.bools(raw.ValidatorPermit), sw = decode.u16s(raw.StakeWeight), vt = decode.u16s(raw.ValidatorTrust);
  const cons = decode.u16s(raw.Consensus), inc = decode.u16s(raw.Incentive), active = decode.bools(raw.Active), last = decode.u64s(raw.LastUpdate);
  const tempo = decode.u16(raw.Tempo) || 360;
  const staleAfter = 3 * tempo;
  const validators = []; const filtered = { inactive: 0, noStake: 0, stale: 0 };
  permit.forEach((p, uid) => {
    if (!p) return;
    if (active.length && !active[uid]) { filtered.inactive++; return; }
    if (!(sw[uid] > 0)) { filtered.noStake++; return; }
    const age = block && last[uid] ? block - last[uid] : null;
    if (age !== null && age > staleAfter) { filtered.stale++; return; }
    validators.push({ uid, stakeWeight: sw[uid] / U16, vtrust: (vt[uid] ?? 0) / U16, lastUpdateAge: age });
  });
  const stakeSum = validators.reduce((a, v) => a + v.stakeWeight, 0);
  const swVtrust = stakeSum ? validators.reduce((a, v) => a + v.stakeWeight * v.vtrust, 0) / stakeSum : 0;
  const miners = inc.filter((x) => x > 0).length;
  const incSum = inc.reduce((a, x) => a + x, 0);
  return {
    taoStake: decode.u64(raw.SubnetTAO) / 1e9,
    uids: permit.length, tempo,
    validators: validators.length, filteredValidators: filtered,
    stakeWeightedVtrust: Math.round(swVtrust * 10000) / 10000,
    topValidators: validators.sort((a, b) => b.stakeWeight - a.stakeWeight).slice(0, 3).map((v) => ({ ...v, stakeWeight: Math.round(v.stakeWeight * 10000) / 10000, vtrust: Math.round(v.vtrust * 10000) / 10000 })),
    minersWithIncentive: miners,
    topMinerIncentive: incSum ? Math.round((Math.max(...inc) / incSum) * 10000) / 10000 : 0,
  };
}

/**
 * Stake-weighted vote weight of each subnet: TAO staked in the subnet × the stake-weighted validator trust
 * (how much of that stake actually agrees in consensus), normalised over the six subnets.
 */
export function voteWeights(subnets) {
  const raw = Object.fromEntries(Object.entries(subnets).map(([n, s]) => [n, (s?.taoStake || 0) * (s?.stakeWeightedVtrust || 0)]));
  const total = Object.values(raw).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(raw).map(([n, w]) => [n, total ? Math.round((w / total) * 10000) / 10000 : 0]));
}

let cache = null;
const CACHE_MS = 2 * 60 * 1000;

export async function readMetagraphs(netuids, { log, cfg, fetchImpl, force = false } = {}) {
  const t0 = performance.now();
  if (!force && cache && Date.now() - cache.at < CACHE_MS && netuids.every((n) => cache.subnets[n])) return { ...cache.value, cached: true, latencyMs: 0 };
  const rpc = async (method, params) => {
    const r = await loggedFetch(log, { stage: 'chain', subnet: 'Bittensor Finney', netuid: 0, mode: 'live', call: `metagraph ${method}` }, cfg.finneyRpc,
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }) }, cfg.stageTimeoutMs, fetchImpl);
    if (!r.ok || r.data?.error) throw new Error(r.error || r.data?.error?.message || 'rpc error');
    return r.data.result;
  };
  try {
    const head = await rpc('chain_getFinalizedHead', []);
    const keys = netuids.flatMap((n) => ITEMS.map((i) => key(i, n)));
    const [header, [{ changes }]] = await Promise.all([rpc('chain_getHeader', [head]), rpc('state_queryStorageAt', [keys, head])]);
    const block = parseInt(header.number, 16);
    const val = Object.fromEntries(changes);
    const subnets = {};
    for (const n of netuids) subnets[n] = summarise(Object.fromEntries(ITEMS.map((i) => [i, val[key(i, n)]])), block);
    const value = { block, blockHash: head, subnets, weights: voteWeights(subnets), source: 'SubtensorModule storage @ finalized head' };
    cache = { at: Date.now(), subnets, value };
    return { ...value, cached: false, latencyMs: Math.round(performance.now() - t0) };
  } catch (e) {
    return { block: null, subnets: {}, weights: {}, error: e.message, latencyMs: Math.round(performance.now() - t0) };
  }
}
export const _resetMetagraphCache = () => { cache = null; };
