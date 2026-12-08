// Records the two live clips the film uses, from the running orchestrator (real subnet calls, real Finney reads, nothing mocked):
//   approve: the clean vendor invoice, stake-weighted consensus APPROVE;  attack: the Fail-Closed Adversarial Replay (three attacks).
// Chrome headless at 1600x1500 CSS px, device scale 1.5, through the DevTools screencast with wall-clock timestamps.
// Writes public/footage/<clip>.mp4, its frames public/footage/<clip>/fNNNN.jpg and public/footage/marks.json
// (marks, element rectangles the camera aims at, the run data, the live metagraph and the proof records).
// Usage: node scripts/footage.mjs <playwright-core dir> <ffmpeg.exe> <app url>
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , PW, FFMPEG, APP, LINK] = process.argv;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'footage');
const TMP = path.join(ROOT, 'out', 'frames');
const { chromium } = createRequire(import.meta.url)(PW);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function clip(name, act) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1500 }, deviceScaleFactor: 1.5 });
  await page.addInitScript(() => {
    window.__marks = [];
    addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      st.textContent = '#vc{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 3px 4px rgba(0,0,0,.55))}'
        + '.vr{position:fixed;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:2px solid #9cc5ff;z-index:2147483646;pointer-events:none;animation:vr .5s ease-out forwards}'
        + '@keyframes vr{from{transform:scale(.3);opacity:1}to{transform:scale(1.7);opacity:0}}';
      document.head.appendChild(st);
      const c = document.createElement('div'); c.id = 'vc'; c.style.transform = 'translate(800px,450px)';
      c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#fff" stroke="#061d3f" stroke-width="1.4" stroke-linejoin="round"/></svg>';
      document.body.appendChild(c);
      addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
      addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = 'vr'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 600); }, true);
      // Stage results and the decision, stamped on the same clock as the screencast frames.
      const seen = new Set();
      new MutationObserver(() => {
        for (const card of document.querySelectorAll('.stage')) {
          const id = card.id.replace('stage-', ''); const mode = card.querySelector('.mode')?.textContent?.trim();
          if (mode && mode !== 'PENDING' && !seen.has(id)) { seen.add(id); window.__marks.push({ k: `stage:${id}`, mode, at: Date.now() / 1000 }); }
        }
        const d = document.getElementById('decision');
        for (const v of ['APPROVE', 'REVIEW', 'BLOCK']) if (d?.classList.contains(v) && !seen.has(v)) { seen.add(v); window.__marks.push({ k: 'decision', v, meta: d.querySelector('.meta')?.textContent, at: Date.now() / 1000 }); }
      }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    });
  });
  await page.goto(APP, { waitUntil: 'networkidle' });
  await page.waitForSelector('#scenarios .chip'); await page.waitForSelector('.reg');
  await page.evaluate(() => document.fonts.ready);
  const frames = []; const cdp = await page.context().newCDPSession(page);
  cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 2400, maxHeight: 2250 });
  await sleep(500);
  const T0 = Date.now() / 1000; const marks = [];
  const mark = (k, extra = {}) => marks.push({ k, at: Date.now() / 1000 - T0, ...extra });

  let mouse = { x: 800, y: 450 };
  const moveTo = async (x, y, ms = 700) => {
    const sx = mouse.x, sy = mouse.y, t0 = Date.now();
    for (;;) { const k = Math.min(1, (Date.now() - t0) / ms); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e); if (k >= 1) break; await sleep(12); }
    mouse = { x, y };
  };
  const clickOn = async (sel, ms = 650) => {
    const el = page.locator(sel).first(); const b = await el.boundingBox();
    await moveTo(b.x + b.width / 2, b.y + b.height / 2, ms); await sleep(160); await page.mouse.down(); await sleep(70); await page.mouse.up();
  };
  const scrollToY = (y, ms = 900) => page.evaluate(([to, dur]) => new Promise((done) => {
    const from = scrollY, t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / dur); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; scrollTo(0, from + (to - from) * e); k < 1 ? requestAnimationFrame(step) : done(); };
    requestAnimationFrame(step);
  }), [y, ms]);
  const yOf = (sel, off) => page.evaluate(([s, o]) => document.querySelector(s).getBoundingClientRect().top + scrollY - o, [sel, off]);

  await act({ page, sleep, moveTo, clickOn, scrollToY, yOf, mark });
  const pageMarks = await page.evaluate(() => window.__marks);
  const data = await page.evaluate(() => {
    const r = window.dalloLastReport;
    return {
      report: r ? { decision: r.verdict.decision, durationMs: r.durationMs, consensus: r.consensus, reportHash: r.reportHash, synapses: r.calls.filter((c) => c.synapse).length, hotkey: r.calls.find((c) => c.synapse)?.synapse.dendrite.hotkey } : null,
      replay: (window.dalloReplay || []).map((s) => ({ freeze: s.freeze, decision: s.report?.verdict?.decision, consensus: s.report?.consensus, reportHash: s.report?.reportHash })),
    };
  });
  await Promise.race([cdp.send('Page.stopScreencast'), sleep(3000)]);
  const END = Date.now() / 1000;
  await page.close();

  // Real-time clip: each screencast frame shown until the next one, encoded at 60 fps.
  rmSync(TMP, { recursive: true, force: true }); mkdirSync(TMP, { recursive: true });
  const fs = frames.filter((f) => f.t >= T0 - 0.3).sort((a, b) => a.t - b.t);
  let list = '';
  fs.forEach((f, i) => {
    const file = path.join(TMP, `f${String(i).padStart(5, '0')}.jpg`); writeFileSync(file, Buffer.from(f.data, 'base64'));
    const next = i + 1 < fs.length ? fs[i + 1].t : END;
    list += `file '${file.replace(/\\/g, '/')}'\nduration ${Math.max(0.001, next - Math.max(f.t, T0)).toFixed(4)}\n`;
  });
  const last = path.join(TMP, `f${String(fs.length - 1).padStart(5, '0')}.jpg`).replace(/\\/g, '/');
  list += `file '${last}'\nduration 1\nfile '${last}'\n`;
  writeFileSync(path.join(TMP, 'list.txt'), list);
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(TMP, 'list.txt'), '-r', '60', '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-bf', '0', '-g', '30',
    '-pix_fmt', 'yuv420p', '-t', (END - T0).toFixed(3), path.join(OUT, `${name}.mp4`)]);
  // The film reads the clip as a frame sequence (exact frames; OffthreadVideo dropped frames of these 2400×2250 clips).
  rmSync(path.join(OUT, name), { recursive: true, force: true }); mkdirSync(path.join(OUT, name));
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', path.join(OUT, `${name}.mp4`), '-q:v', '2', path.join(OUT, name, 'f%04d.jpg')]);
  const all = [...marks, ...pageMarks.map((m) => ({ ...m, at: m.at - T0 }))].sort((a, b) => a.at - b.at);
  console.log(`${name}: ${(END - T0).toFixed(1)} s, ${fs.length} frames;`, all.map((m) => `${m.k}${m.v ? '=' + m.v : ''}@${m.at.toFixed(2)}`).join(' '));
  const count = readdirSync(path.join(OUT, name)).filter((f) => f.endsWith('.jpg')).length;
  return { data, length: END - T0, frames: count, marks: all.map((m) => ({ ...m, at: +m.at.toFixed(3) })) };
}

// Viewport rectangle of an element at this moment (the film's camera aims at these).
const rectOf = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null; }, sel);

const result = {};
result.approve = await clip('approve', async ({ page, sleep, moveTo, clickOn, scrollToY, yOf, mark }) => {
  await page.waitForSelector('.mgc', { timeout: 30000 });
  mark('mg', { rect: await rectOf(page, '.panel.mg') });
  await sleep(1800);
  await scrollToY(await yOf('main', 16), 1100); await sleep(250);
  mark('main', { rect: await rectOf(page, 'main') });
  await clickOn('#scenarios .chip:nth-child(1)', 800); await sleep(700);
  await clickOn('#run'); mark('run');
  await page.waitForSelector('#decision.APPROVE', { timeout: 40000 });
  await page.waitForFunction(() => window.dalloLastReport);
  mark('result', { rect: await rectOf(page, '#decision'), consensusRect: await rectOf(page, '#consensus') });
  await moveTo(1150, 300, 700); await sleep(3600);
});
result.attack = await clip('attack', async ({ page, sleep, clickOn, scrollToY, yOf, mark }) => {
  await page.waitForSelector('.mgc', { timeout: 30000 });
  await scrollToY(await yOf('.panel.attack', 16), 900); await sleep(400);
  await clickOn('#attack', 800); mark('run');
  await page.waitForFunction(() => document.querySelectorAll('.atk.frozen').length >= 1, null, { timeout: 40000 }); mark('freeze1');
  await page.waitForFunction(() => (window.dalloReplay || []).every((s) => s.report), null, { timeout: 60000 });
  await sleep(500);
  mark('done', { rect: await rectOf(page, '#attack-lanes'), freezeRect: await rectOf(page, '#freeze') });
  await sleep(4000);
});
// Real data the film overlays, taken from the same page after both runs.
const app = process.argv[4];
const page = await browser.newPage();
result.metagraph = await (await page.request.get(`${app}/api/metagraph`)).json();
result.proofs = await (await page.request.get(`${app}/api/proofs`)).json();
await browser.close();
writeFileSync(path.join(OUT, 'marks.json'), JSON.stringify(result, null, 2));
