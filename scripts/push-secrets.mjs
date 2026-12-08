#!/usr/bin/env node
// Copies the subnet keys from the git-ignored .env (written by scripts/set-keys.ps1) to the Cloudflare Worker's secrets.
// The values go from the file straight into `wrangler secret bulk` on stdin: nothing is printed or written elsewhere.
//   npm run push-secrets
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NAMES = ['CHUTES_API_KEY', 'BITMIND_API_KEY', 'DESEARCH_API_KEY', 'BITSEC_API_KEY', 'SYNTH_API_KEY'];
let text = '';
try { text = readFileSync(new URL('../.env', import.meta.url), 'utf8'); } catch { console.error('No .env here. Run scripts/set-keys.ps1 first.'); process.exit(1); }
const secrets = {};
for (const line of text.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m && NAMES.includes(m[1]) && m[2]) secrets[m[1]] = m[2];
}
if (!Object.keys(secrets).length) { console.error('.env has none of: ' + NAMES.join(', ')); process.exit(1); }
console.log(`Uploading ${Object.keys(secrets).join(', ')} to the Worker "dallopay-bittensor-orchestrator"…`);
const r = spawnSync('npx', ['-y', 'wrangler@4', 'secret', 'bulk'], { cwd: ROOT, input: JSON.stringify(secrets), stdio: ['pipe', 'inherit', 'inherit'], shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
