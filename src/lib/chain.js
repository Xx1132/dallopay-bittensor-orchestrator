// Live Bittensor (Finney) registry verification over plain JSON-RPC — no SDK, no key.
// Reads SubtensorModule storage: NetworksAdded, SubnetworkN, SubnetIdentitiesV3.
import { twox128 } from './xxhash64.js';
import { loggedFetch } from './calllog.js';

const hex16le = (n) => (n & 255).toString(16).padStart(2, '0') + (n >> 8).toString(16).padStart(2, '0');
const PALLET = twox128('SubtensorModule');
const key = (item) => '0x' + PALLET + twox128(item);

/** SCALE compact-prefixed Vec<u8> → [string, nextOffset]. */
export function readScaleBytes(buf, o) {
  const b = buf[o]; let len, n;
  switch (b & 3) {
    case 0: len = b >> 2; n = 1; break;
    case 1: len = (buf[o] | (buf[o + 1] << 8)) >> 2; n = 2; break;
    case 2: len = (buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16) | (buf[o + 3] << 24)) >>> 2; n = 4; break;
    default: throw new Error('big-integer compact not supported');
  }
  return [new TextDecoder().decode(buf.subarray(o + n, o + n + len)), o + n + len];
}

export function decodeIdentity(hex) {
  const buf = Uint8Array.from(Buffer.from(hex.replace(/^0x/, ''), 'hex'));
  const names = ['subnet_name', 'github_repo', 'subnet_contact', 'subnet_url', 'discord', 'description', 'logo_url', 'additional'];
  const out = {}; let o = 0;
  for (const f of names) { if (o >= buf.length) break; const [s, no] = readScaleBytes(buf, o); out[f] = s; o = no; }
  return out;
}

const netuidFromKey = (k) => parseInt(k.slice(-2) + k.slice(-4, -2), 16);

let cache = null; // { at, byNetuid, block }
const CACHE_MS = 10 * 60 * 1000;

async function rpc(log, cfg, method, params, fetchImpl) {
  const r = await loggedFetch(log, { stage: 'chain', subnet: 'Bittensor Finney', netuid: 0, mode: 'live', call: method },
    cfg.finneyRpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }) },
    cfg.stageTimeoutMs, fetchImpl);
  if (!r.ok || r.data?.error) throw new Error(r.error || r.data?.error?.message || 'rpc error');
  return r.data.result;
}

/**
 * Verify that each netuid is registered on Finney and read its on-chain identity.
 * Returns { block, subnets: { [netuid]: { registered, neurons, identity } }, latencyMs, error? }.
 */
export async function verifySubnetsOnChain(netuids, { log, cfg, fetchImpl, force = false } = {}) {
  const t0 = performance.now();
  if (!force && cache && Date.now() - cache.at < CACHE_MS && netuids.every((n) => cache.byNetuid[n])) {
    return { block: cache.block, subnets: pick(cache.byNetuid, netuids), cached: true, latencyMs: 0 };
  }
  try {
    const idPrefix = key('SubnetIdentitiesV3');
    const [header, idKeys] = await Promise.all([
      rpc(log, cfg, 'chain_getHeader', [], fetchImpl),
      rpc(log, cfg, 'state_getKeysPaged', [idPrefix, 1000, idPrefix], fetchImpl),
    ]);
    const idKeyByNetuid = Object.fromEntries(idKeys.map((k) => [netuidFromKey(k), k]));
    const queryKeys = [];
    for (const n of netuids) {
      queryKeys.push(key('NetworksAdded') + hex16le(n), key('SubnetworkN') + hex16le(n));
      if (idKeyByNetuid[n]) queryKeys.push(idKeyByNetuid[n]);
    }
    const [{ changes }] = await rpc(log, cfg, 'state_queryStorageAt', [queryKeys], fetchImpl);
    const val = Object.fromEntries(changes);
    const byNetuid = {};
    for (const n of netuids) {
      const added = val[key('NetworksAdded') + hex16le(n)];
      const nN = val[key('SubnetworkN') + hex16le(n)];
      const idHex = idKeyByNetuid[n] ? val[idKeyByNetuid[n]] : null;
      byNetuid[n] = {
        registered: added === '0x01',
        neurons: nN ? parseInt(nN.slice(4, 6) + nN.slice(2, 4), 16) : 0,
        identity: idHex ? decodeIdentity(idHex) : null,
      };
    }
    const block = parseInt(header.number, 16);
    cache = { at: Date.now(), byNetuid: { ...(cache?.byNetuid || {}), ...byNetuid }, block };
    return { block, subnets: byNetuid, cached: false, latencyMs: Math.round(performance.now() - t0) };
  } catch (e) {
    return { block: null, subnets: {}, error: e.message, latencyMs: Math.round(performance.now() - t0) };
  }
}
const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k]]));
export const _resetChainCache = () => { cache = null; };
