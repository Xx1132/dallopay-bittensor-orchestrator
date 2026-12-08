// Dendrite side of the Bittensor request protocol, for HTTP subnet APIs.
//
// Every call to a subnet is wrapped in a Synapse envelope shaped like bittensor's:
//   computed_body_hash = SHA3-256 over the required hash fields (method, endpoint, body)
//   dendrite = { hotkey (SS58), nonce (ns), uuid, signature }
//   signature = Ed25519( "{nonce}.{dendrite.hotkey}.{axon}.{uuid}.{computed_body_hash}" )
// bittensor signs that same message with the dendrite's hotkey and puts the axon's hotkey in the middle.
// These subnets answer over HTTPS gateways that have no hotkey, so the axon field is the gateway host.
// The answer is recorded as the axon half: status_code (200 / 408 timeout / 5xx), process_time and the
// SHA3-256 of the response body. The envelope goes into the call log and the report hash; nothing extra is
// sent to the subnet (third-party APIs get their normal request).
import { sha3_256 } from './keccak.js';
import { ss58 } from './ss58.js';

const b64u = (bytes) => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => new Uint8Array(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
const hex = (bytes) => Buffer.from(bytes).toString('hex');
const PKCS8_ED25519 = '302e020100300506032b657004220420';

let keyPromise = null;
/** The orchestrator's dendrite hotkey: from DENDRITE_SEED (32-byte hex) when set, else one per process. */
export function dendriteKey(seedHex = globalThis.process?.env?.DENDRITE_SEED) {
  keyPromise ??= (async () => {
    const subtle = globalThis.crypto.subtle;
    let privateKey;
    if (seedHex && /^[0-9a-f]{64}$/i.test(seedHex)) {
      privateKey = await subtle.importKey('pkcs8', Buffer.from(PKCS8_ED25519 + seedHex, 'hex'), { name: 'Ed25519' }, true, ['sign']);
    } else {
      ({ privateKey } = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']));
    }
    const pub = fromB64u((await subtle.exportKey('jwk', privateKey)).x);
    return { privateKey, pubkey: hex(pub), hotkey: ss58(pub), persistent: !!seedHex };
  })();
  return keyPromise;
}
export const _resetDendrite = () => { keyPromise = null; };

export const synapseMessage = (s) => `${s.dendrite.nonce}.${s.dendrite.hotkey}.${s.axon.ip}.${s.dendrite.uuid}.${s.computed_body_hash}`;

/** Build and sign the request half of a synapse. */
export async function signSynapse({ name, method = 'GET', endpoint, body = '', timeoutMs, netuid }) {
  const key = await dendriteKey();
  const computed_body_hash = sha3_256(`${method}\n${endpoint}\n${body || ''}`);
  const s = {
    name, timeout: timeoutMs / 1000, required_hash_fields: ['method', 'endpoint', 'body'], computed_body_hash,
    dendrite: { hotkey: key.hotkey, pubkey: key.pubkey, nonce: String(BigInt(Date.now()) * 1000000n), uuid: globalThis.crypto.randomUUID(), version: 'dallopay-dendrite/1', signature: null },
    axon: { ip: endpoint.split('/')[0], netuid, hotkey: null, status_code: null, status_message: null, process_time: null, response_hash: null },
  };
  s.dendrite.signature = hex(new Uint8Array(await globalThis.crypto.subtle.sign({ name: 'Ed25519' }, key.privateKey, new TextEncoder().encode(synapseMessage(s)))));
  return s;
}

/** Fill the axon half once the answer (or the timeout) is in. */
export function completeSynapse(s, { status, error, latencyMs, text, timedOut }) {
  s.axon.status_code = timedOut ? 408 : status || 503;
  s.axon.status_message = timedOut ? 'Timeout' : error ? String(error).slice(0, 80) : 'Success';
  s.axon.process_time = latencyMs / 1000;
  s.axon.response_hash = text ? sha3_256(text) : null;
  return s;
}

/** Check a synapse signature with the public key it carries (anyone can run this). */
export async function verifySynapse(s) {
  try {
    const key = await globalThis.crypto.subtle.importKey('raw', Buffer.from(s.dendrite.pubkey, 'hex'), { name: 'Ed25519' }, false, ['verify']);
    return await globalThis.crypto.subtle.verify({ name: 'Ed25519' }, key, Buffer.from(s.dendrite.signature, 'hex'), new TextEncoder().encode(synapseMessage(s)));
  } catch { return false; }
}

/**
 * Axon response filter (what a validator does before scoring miners): drop answers that timed out or failed,
 * then, with three or more answers, numeric outliers: more than 5 % from the median and a robust z-score
 * |x - median| / (1.4826·MAD) above 3.5 (or any spread when the others agree exactly). Returns the kept answers, the dropped ones with a reason, and the median.
 */
export function filterAxons(answers, { timeoutMs = Infinity, relFloor = 0.05 } = {}) {
  const dropped = []; let ok = [];
  for (const a of answers) {
    if (a.timedOut || a.latencyMs > timeoutMs) dropped.push({ ...a, reason: `timeout (${a.latencyMs} ms > ${timeoutMs} ms)` });
    else if (a.stale) dropped.push({ ...a, reason: `stale (${a.stale})` });
    else if (!a.ok || !Number.isFinite(a.value)) dropped.push({ ...a, reason: a.error || 'no value' });
    else ok.push(a);
  }
  const median = (xs) => { const v = [...xs].sort((x, y) => x - y); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
  if (ok.length >= 3) {
    const med = median(ok.map((a) => a.value));
    const mad = median(ok.map((a) => Math.abs(a.value - med)));
    const kept = [];
    for (const a of ok) {
      const z = mad > 0 ? Math.abs(a.value - med) / (1.4826 * mad) : 0;
      const rel = Math.abs(a.value - med) / Math.abs(med || 1);
      if (rel > relFloor && (mad === 0 || z > 3.5)) dropped.push({ ...a, reason: `outlier: ${(rel * 100).toFixed(1)}% from the median ${med.toFixed(2)}` });
      else kept.push(a);
    }
    ok = kept;
  }
  return { kept: ok, dropped, median: ok.length ? median(ok.map((a) => a.value)) : null };
}
