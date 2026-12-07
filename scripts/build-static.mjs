// Builds dist/index.html: the Web UI as one self-contained file (styles, script and the recorded real runs inline),
// for any static host. With no API to reach, the UI plays back public/replay.json and shows a REPLAY badge.
// Usage: node scripts/build-static.mjs   (run `npm run record-replay` first to refresh the runs)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const pub = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const noClose = (s) => s.replace(/<\/(script|style)/gi, '<\\/$1');
const replay = JSON.parse(pub('replay.json'));
for (const r of replay.runs) delete r.markdown; // regenerated nowhere in replay mode; keeps the file small

const SEARCH = 'A replay of the DalloPay settlement orchestrator: a payment request is checked by six Bittensor subnets '
  + '(Chutes, Bitsec, Synth, BitMind, Desearch, Numinous) before a stablecoin x402 payment is approved, held or blocked. '
  + 'Pick a scenario, run it, and watch each stage, the call log and the audit decision. Recorded real runs, dark dashboard look.';

let html = pub('index.html')
  .replace(/<link rel="stylesheet" href="\/styles.css" \/>/, () => `<style>\n${noClose(pub('styles.css'))}\n</style>`)
  .replace(/<script type="module" src="\/app.js"><\/script>/, () => `<script>window.DALLOPAY_REPLAY=${noClose(JSON.stringify(replay))};</script>\n<script type="module">\n${noClose(pub('app.js'))}\n</script>`)
  .replace(/(<title>[^<]*<\/title>)/, (m) => `${m}\n  <meta name="claude:search" content="${SEARCH.replace(/"/g, '&quot;')}" />`);
if (!html.includes('window.DALLOPAY_REPLAY') || html.includes('href="/styles.css"')) throw new Error('index.html changed: update build-static.mjs');

mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('../dist/index.html', import.meta.url), html);
console.log(`wrote dist/index.html (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB, ${replay.runs.length} recorded runs from ${replay.recordedAt})`);
