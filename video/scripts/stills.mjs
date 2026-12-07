// Renders review stills of the film at given seconds: node scripts/stills.mjs <chrome.exe> 3 12.5 30 ...
// Writes out/stills/t<sec>.png (1920×1080). Bundles once.
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [chrome, ...times] = process.argv.slice(2);
const serveUrl = await bundle({entryPoint: path.join(ROOT, 'src', 'index.ts'), publicDir: path.join(ROOT, 'public')});
const comp = await selectComposition({serveUrl, id: 'OrchestratorFilm', browserExecutable: chrome, chromeMode: 'chrome-for-testing'});
fs.mkdirSync(path.join(ROOT, 'out', 'stills'), {recursive: true});
for (const t of times) {
  const out = path.join(ROOT, 'out', 'stills', `t${t}.png`);
  await renderStill({serveUrl, composition: comp, frame: Math.round(Number(t) * comp.fps), output: out, browserExecutable: chrome, chromeMode: 'chrome-for-testing'});
  console.log('still', t);
}
