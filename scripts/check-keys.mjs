// One tiny live call per keyed subnet, to see whether a key works after you set or replace it.
// Prints only the HTTP status and a short reason, never the key. Usage: npm run check-keys
import { config } from '../src/config.js';
import { scrub } from '../src/lib/calllog.js';

const probes = [
  ['SN64 Chutes', config.chutes.key, () => fetch(config.chutes.url, {
    method: 'POST', headers: { authorization: `Bearer ${config.chutes.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: config.chutes.model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }) })],
  ['SN22 Desearch', config.desearch.key, () => fetch(config.desearch.url, {
    method: 'POST', headers: { authorization: config.desearch.key, 'content-type': 'application/json', 'user-agent': 'dallopay-settlement-orchestrator/1.0' },
    body: JSON.stringify({ query: 'Base USDC', count: 10, summary: false }) })],
  ['SN34 BitMind', config.bitmind.key, () => fetch(config.bitmind.url, {
    method: 'POST', headers: { authorization: `Bearer ${config.bitmind.key}`, 'x-bitmind-application': 'oracle-api', 'content-type': 'application/json' },
    // 1×1 PNG
    body: JSON.stringify({ image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }) })],
];

for (const [name, key, call] of probes) {
  if (!key) { console.log(`${name.padEnd(14)} no key  → stage runs its labelled fallback`); continue; }
  try {
    const r = await call(); const t = await r.text();
    const why = r.ok ? 'LIVE' : r.status === 402 ? 'key OK, no credits/balance → fallback until topped up' : r.status === 401 || r.status === 403 ? 'key rejected' : scrub(t).slice(0, 80);
    console.log(`${name.padEnd(14)} HTTP ${r.status}  ${why}`);
  } catch (e) { console.log(`${name.padEnd(14)} network error: ${e.cause?.code || e.message}`); }
}
console.log('SN50 Synth, SN60 Bitsec, SN6 Numinous need no key.');
