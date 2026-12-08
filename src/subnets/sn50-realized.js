// SN50 Synth, keyless: the realized price paths that SN50 validators score miners against.
// /validation/prompts lists the 24h prompts (5-minute steps); /validation/realized-path returns the real prices of a
// prompt once it has been scored. We take the most recent scored path and compute realized volatility from it, so
// the settlement-risk model runs on SN50's own market data instead of a hard-coded prior.
//
// Only some prompts are scored, so finding the newest scored one can take many calls, and the API rate-limits
// bursts (429). The search therefore continues where the previous request stopped (a cursor per asset), never
// re-asks a start time that answered 404, stops at the first 429, and remembers the scored start time on disk
// (.cache/sn50.json, git-ignored) so a restarted server needs one call. `warmRealized` runs the search in the
// background at server start.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { loggedFetch } from '../lib/calllog.js';
import { meta } from './stage.js';

const STEP_S = 300; const LENGTH_S = 86400;
const PER_YEAR = (365 * 86400) / STEP_S;
const CACHE_MS = 30 * 60 * 1000;
let DISK = null;
try { DISK = new URL('../../.cache/sn50.json', import.meta.url); } catch { /* no file system (Workers) */ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = new Map(); // asset → { value, at, starts, listedAt, cursor, missing:Set, busy }
let disk = null;
const readDisk = () => { if (disk === null) { try { disk = JSON.parse(readFileSync(DISK, 'utf8')); } catch { disk = {}; } } return disk; };
const writeDisk = (asset, startTime) => {
  if (process.env.NODE_TEST_CONTEXT) return;
  try { readDisk()[asset] = startTime; mkdirSync(new URL('.', DISK), { recursive: true }); writeFileSync(DISK, JSON.stringify(disk)); } catch { /* best effort */ }
};

/** Annualised volatility from a price series sampled every STEP_S seconds. */
export function annualisedVol(prices) {
  const p = (prices || []).filter((x) => Number.isFinite(x) && x > 0);
  if (p.length < 12) return null;
  const r = p.slice(1).map((x, i) => Math.log(x / p[i]));
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(variance * PER_YEAR);
}

const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

async function readPath(ctx, asset, start) {
  const r = await loggedFetch(ctx.log, meta(ctx, 'C', 'validation/realized-path'),
    `${ctx.cfg.synth.url}/validation/realized-path?start_time=${start}&asset=${asset}&time_increment=${STEP_S}&time_length=${LENGTH_S}`,
    {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
  const prices = r.ok ? r.data?.real_prices : null;
  const vol = annualisedVol(prices);
  if (vol) return { value: { asset, vol, startTime: start, points: prices.length, lastPrice: prices[prices.length - 1], ageHours: Math.round((Date.now() - Date.parse(start)) / 3.6e6) } };
  return { limited: r.status === 429, missing: r.status === 404 };
}

/**
 * Most recent scored SN50 realized path for an asset (BTC, ETH, SOL, XAU).
 * Returns { vol, startTime, points, lastPrice, ageHours } or null. Every call is logged.
 */
export async function realizedVolatility(ctx, asset, { tries = 5, stride = 12, gapMs = 0 } = {}) {
  let s = state.get(asset);
  if (!s) state.set(asset, (s = { value: null, at: 0, starts: null, listedAt: 0, cursor: null, missing: new Set() }));
  if (s.value && Date.now() - s.at < CACHE_MS) return s.value;

  // A start time found earlier (this process or a previous one): one call.
  const known = s.value?.startTime || readDisk()[asset];
  if (known && !s.missing.has(known)) {
    const r = await readPath(ctx, asset, known);
    if (r.value) { s.value = r.value; s.at = Date.now(); return r.value; }
    if (r.limited) return s.value;
    s.missing.add(known);
  }

  if (!s.starts || Date.now() - s.listedAt > 6 * 3.6e6) {
    const now = Date.now();
    const list = await loggedFetch(ctx.log, meta(ctx, 'C', 'validation/prompts'),
      `${ctx.cfg.synth.url}/validation/prompts?from=${iso(now - 20 * 864e5)}&to=${iso(now)}&asset=${asset}&time_increment=${STEP_S}&time_length=${LENGTH_S}`,
      {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
    const starts = list.ok ? list.data?.start_times : null;
    if (!Array.isArray(starts) || !starts.length) return s.value;
    s.starts = starts; s.listedAt = Date.now(); s.cursor = starts.length - 1;
  }
  // Walk back from where the last search stopped.
  for (let k = 0; k < tries && s.cursor >= 0; k++, s.cursor -= stride) {
    const start = s.starts[s.cursor];
    if (s.missing.has(start)) continue;
    if (gapMs && k) await sleep(gapMs);
    const r = await readPath(ctx, asset, start);
    if (r.value) { s.value = r.value; s.at = Date.now(); writeDisk(asset, start); return r.value; }
    if (r.limited) break; // 429: stop now, resume from this start next time
    s.missing.add(start);
  }
  if (s.cursor < 0) s.starts = null; // exhausted: list again later
  return s.value;
}

/** Background warm-up so the first settlement already has SN50 data. */
export async function warmRealized(ctx, assets = ['ETH', 'BTC']) {
  for (const a of assets) await realizedVolatility(ctx, a, { tries: 40, gapMs: 1200 }).catch(() => null);
}

export const _resetRealizedCache = () => { state.clear(); disk = {}; };
