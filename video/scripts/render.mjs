// Renders out/demo-video.mp4: 1920×1080, 60 fps, H.264 (yuv420p, BT.709) + AAC 192k, with Remotion's CLI.
// Usage: node scripts/render.mjs <chrome.exe> [crf]
// Needs public/footage (scripts/footage.mjs), public/audio (scripts/audio.mjs + scripts/narration.py).
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [chrome, crf = '20'] = process.argv.slice(2);
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', '@remotion', 'cli', 'package.json'), 'utf8'));
const cli = path.join(ROOT, 'node_modules', '@remotion', 'cli', pkg.bin.remotion);
const t0 = Date.now();
const r = spawnSync(process.execPath, [cli, 'render', 'src/index.ts', 'OrchestratorFilm', 'out/demo-video.mp4', `--public-dir=${path.join(ROOT, 'public')}`, '--codec=h264', '--audio-codec=aac',
  '--audio-bitrate=192k', `--crf=${crf}`, '--pixel-format=yuv420p', '--color-space=bt709', '--image-format=png', '--x264-preset=slow',
  '--chrome-mode=chrome-for-testing', `--browser-executable=${chrome}`], {cwd: ROOT, stdio: 'inherit'});
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`out/demo-video.mp4: ${(fs.statSync(path.join(ROOT, 'out', 'demo-video.mp4')).size / 1048576).toFixed(1)} MiB in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
