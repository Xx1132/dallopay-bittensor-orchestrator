// Renders the Walk composition with Remotion's Node API.
//   node render.mjs make   <project dir> <out.mp4> [--seconds=10] [--concurrency=4] [--fresh]   whole film (segments + audio, joined with ffmpeg)
//   node render.mjs stills <project dir> <dir> --stills=sec,sec,...                              review frames
// <project dir> holds public/ (clips, audio, fonts, brand, timeline.json) and props.json from plan.mjs.
// On this PC other jobs sometimes hold files for a moment (open/lstat fail with UNKNOWN or EBUSY, which crashes
// Remotion's file server), so every step runs in a child process and is retried; finished segments are kept.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawn, spawnSync, execFileSync} from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KIT = path.join(HERE, 'film');
const req = createRequire(path.join(KIT, 'package.json'));
const FFMPEG = path.join(path.dirname(req.resolve('@remotion/compositor-win32-x64-msvc/package.json')), 'ffmpeg.exe');
const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const [mode, ...pos] = args.filter((a) => !a.startsWith('--'));
const chrome = opt('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const props = (proj) => JSON.parse(fs.readFileSync(path.resolve(proj, 'props.json'), 'utf8'));
const child = (a, tries = 6) => {
  for (let i = 1; i <= tries; i++) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...a, ...args.filter((x) => x.startsWith('--'))], {stdio: 'inherit'});
    if (r.status === 0) return;
    console.log(`  retry ${i} of ${a[0]} ${a.slice(3).join(' ')}`);
  }
  throw Error(`failed: ${a.join(' ')}`);
};

if (mode === 'bundle') {
  const [proj, file] = pos;
  const {bundle} = req('@remotion/bundler');
  const url = await bundle({entryPoint: path.join(KIT, 'src', 'index.ts'), publicDir: path.resolve(proj, 'public'), onProgress: () => {}});
  fs.writeFileSync(file, url);
} else if (mode === 'seg' || mode === 'audio' || mode === 'still') {
  const [proj, serveUrl, a, b, out] = pos;
  const R = req('@remotion/renderer');
  const common = {serveUrl, inputProps: props(proj), browserExecutable: chrome, chromeMode: 'chrome-for-testing'};
  const composition = await R.selectComposition({...common, id: 'Walk'});
  if (mode === 'still') {
    await R.renderStill({...common, composition, frame: Math.min(composition.durationInFrames - 1, +a), output: out, imageFormat: 'jpeg', jpegQuality: 90});
  } else if (mode === 'audio') {
    await R.renderMedia({...common, composition, codec: 'wav', outputLocation: out, concurrency: 2});
  } else {
    const to = Math.min(+b, composition.durationInFrames - 1);
    await R.renderMedia({...common, composition, codec: 'h264', muted: true, crf: 17, pixelFormat: 'yuv420p', colorSpace: 'bt709', x264Preset: 'medium',
      imageFormat: 'jpeg', jpegQuality: 95, concurrency: +opt('concurrency', 4), frameRange: [+a, to], outputLocation: out});
  }
} else if (mode === 'make' || mode === 'stills') {
  const [proj, out] = pos;
  const work = path.resolve(proj, 'render-work'); fs.mkdirSync(work, {recursive: true});
  const t0 = Date.now();
  const urlFile = path.join(work, 'serve-url.txt');
  child(['bundle', proj, urlFile]);
  const serveUrl = fs.readFileSync(urlFile, 'utf8');
  const clips = path.resolve(proj, 'clips');
  const server = fs.existsSync(clips) ? spawn(process.execPath, [path.join(HERE, 'frame-server.mjs'), clips, new URL(props(proj).tl.clipBase ?? 'http://x:8731').port], {stdio: 'inherit'}) : null;
  await new Promise((r) => setTimeout(r, 800));
  const tl = props(proj).tl; const total = Math.round(tl.duration * tl.fps);
  console.log(`bundled in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${total} frames`);
  try {
    if (mode === 'stills') {
      fs.mkdirSync(out, {recursive: true});
      for (const s of opt('stills', '').split(',').map(Number)) child(['still', proj, serveUrl, String(Math.round(s * tl.fps)), '0', path.resolve(out, `still-${String(s).replace('.', '_')}.jpg`)]);
    } else {
      const per = Math.round(+opt('seconds', 10) * tl.fps);
      const segs = [];
      for (let a = 0, i = 0; a < total; a += per, i++) {
        const file = path.join(work, `seg${String(i).padStart(3, '0')}.mp4`); segs.push(file);
        if (fs.existsSync(file) && fs.statSync(file).size > 0 && !args.includes('--fresh')) continue;
        child(['seg', proj, serveUrl, String(a), String(a + per - 1), file]);
        console.log(`segment ${i + 1}/${Math.ceil(total / per)} done (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      }
      const wav = path.join(work, 'audio.wav');
      child(['audio', proj, serveUrl, '0', '0', wav]);
      fs.writeFileSync(path.join(work, 'list.txt'), segs.map((s) => `file '${s.replace(/\\/g, '/')}'`).join('\n'));
      execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(work, 'list.txt'), '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
        '-t', String(tl.duration), '-movflags', '+faststart', path.resolve(out)]);
      console.log(`${out}: ${(fs.statSync(out).size / 1048576).toFixed(1)} MiB in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  } finally {
    // The bundle is a copy of public/ in the temp folder: remove it so repeated renders do not fill the disk.
    server?.kill();
    if (/remotion-webpack-bundle-/.test(serveUrl)) fs.rmSync(serveUrl, {recursive: true, force: true});
  }
}
