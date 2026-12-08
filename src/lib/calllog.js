import { signSynapse, completeSynapse } from './dendrite.js';

// Records every outbound call: stage, subnet, host/path, HTTP status, latency, mode.
export class CallLog {
  constructor() { this.entries = []; this.listeners = []; }
  onEntry(fn) { this.listeners.push(fn); }
  add(e) {
    const entry = { at: new Date().toISOString(), ...e };
    this.entries.push(entry);
    for (const fn of this.listeners) { try { fn(entry); } catch { /* listener errors never break the pipeline */ } }
    return entry;
  }
}

// Error bodies can carry account identifiers (e.g. a Chutes deposit address in a 402). Long base58 tokens are masked
// before anything reaches the log, the report or a recorded replay.
export const scrub = (t) => String(t).replace(/[1-9A-HJ-NP-Za-km-z]{32,}/g, (m) => `${m.slice(0, 4)}…[redacted]`);
const redact = (url) => { try { const u = new URL(url); return u.host + u.pathname; } catch { return String(url); } };

/**
 * fetch with timeout + latency measurement + log entry.
 * Returns { ok, status, data, text, latencyMs, error }. Never throws.
 */
export async function loggedFetch(log, meta, url, init = {}, timeoutMs = 10000, fetchImpl = globalThis.fetch) {
  // A call to a subnet (netuid > 0) travels as a signed Synapse (see dendrite.js).
  const synapse = meta?.netuid > 0
    ? await signSynapse({ name: `${meta.subnet}.${String(meta.call || 'forward').replace(/[^\w]+/g, '_')}`, method: init.method || 'GET', endpoint: redact(url), body: typeof init.body === 'string' ? init.body : '', timeoutMs, netuid: meta.netuid }).catch(() => null)
    : null;
  const t0 = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs);
  let res, text = '', data = null, error = null;
  try {
    res = await fetchImpl(url, { ...init, signal: ctrl.signal });
    text = await res.text();
    try { data = JSON.parse(text); } catch { data = null; }
    if (!res.ok) error = `HTTP ${res.status}: ${scrub(text).slice(0, 160)}`;
  } catch (e) {
    error = ctrl.signal.aborted ? `timeout after ${timeoutMs}ms` : (e?.cause?.code || e?.message || String(e));
  } finally { clearTimeout(timer); }
  const latencyMs = Math.round(performance.now() - t0);
  const timedOut = ctrl.signal.aborted;
  const out = { ok: !!res?.ok && !error, status: res?.status ?? 0, data, text, latencyMs, error, timedOut };
  if (synapse) out.synapse = completeSynapse(synapse, { status: out.status, error, latencyMs, text, timedOut });
  log?.add({ ...meta, endpoint: redact(url), method: init.method || 'GET', status: out.status, latencyMs, ok: out.ok, error, ...(synapse ? { synapse } : {}) });
  return out;
}
