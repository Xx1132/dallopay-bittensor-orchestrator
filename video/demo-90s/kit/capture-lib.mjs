// Records a live page through the DevTools screencast: every frame the browser paints is kept as a JPEG with its
// wall-clock time, so the film can replay the run exactly (and fast-forward the waits) without a screen recorder.
// A drawn cursor (or a touch dot on phones) and click ripples are injected into the page so the viewer sees each action.
//
//   const rec = await openRecorder({pw, chrome, outDir, viewport, dpr, touch});
//   await rec.clip('main', url, async (h) => { await h.clickOn('#run'); h.mark('run'); ... });
//   await rec.close();
//
// Output per clip: <outDir>/<name>/fNNNNN.jpg and <outDir>/<name>.json = {viewport, dpr, length, frames:[[t, file]], marks:[{k, at, box?}]}
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

export async function openRecorder({ pw, chrome, outDir, viewport, dpr = 1.5, touch = false, locale = 'en-US', quality = 88, userAgent }) {
  const { chromium } = createRequire(import.meta.url)(pw);
  const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--hide-scrollbars', '--force-color-profile=srgb', `--lang=${locale}`] });
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, locale, timezoneId: 'UTC', hasTouch: false, isMobile: false, userAgent, colorScheme: 'dark' });
  await context.addInitScript((touchMode) => {
    addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      st.textContent = '#__vc{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:opacity .2s}'
        + '#__vc.touch{width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgba(255,255,255,.28);border:2px solid rgba(255,255,255,.85);box-shadow:0 2px 10px rgba(0,0,0,.4)}'
        + '.__vr{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:2px solid #9cc5ff;z-index:2147483646;pointer-events:none;animation:__vr .55s ease-out forwards}'
        + '@keyframes __vr{from{transform:scale(.3);opacity:1}to{transform:scale(1.8);opacity:0}}'
        + '::-webkit-scrollbar{display:none}';
      document.head.appendChild(st);
      const c = document.createElement('div'); c.id = '__vc';
      if (touchMode) { c.className = 'touch'; c.style.opacity = '0'; }
      else c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" style="filter:drop-shadow(0 3px 4px rgba(0,0,0,.55))"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#fff" stroke="#061d3f" stroke-width="1.4" stroke-linejoin="round"/></svg>';
      c.style.transform = `translate(${window.__vx ?? innerWidth / 2}px,${window.__vy ?? innerHeight / 2}px)`;
      document.body.appendChild(c);
      addEventListener('mousemove', (e) => { window.__vx = e.clientX; window.__vy = e.clientY; c.style.transform = touchMode ? `translate(${e.clientX}px,${e.clientY}px)` : `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
      addEventListener('mousedown', (e) => {
        if (touchMode) { c.style.opacity = '1'; setTimeout(() => { c.style.opacity = '0'; }, 420); }
        const r = document.createElement('div'); r.className = '__vr'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 650);
      }, true);
    });
  }, touch);

  async function clip(name, url, act, { waitFor, settle = 1200, keep } = {}) {
    const page = await context.newPage();
    const dir = path.join(outDir, name);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    if (url) {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
      if (waitFor) await page.waitForSelector(waitFor, { timeout: 60000 });
      await page.evaluate(() => document.fonts.ready);
      await sleep(settle);
    }
    const frames = []; let n = 0;
    const cdp = await context.newCDPSession(page);
    cdp.on('Page.screencastFrame', (f) => {
      const file = `f${String(n++).padStart(5, '0')}.jpg`;
      fs.writeFileSync(path.join(dir, file), Buffer.from(f.data, 'base64'));
      frames.push([f.metadata.timestamp, file]);
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality, maxWidth: Math.round(viewport.width * dpr), maxHeight: Math.round(viewport.height * dpr) });
    await sleep(400);
    // Nudge one paint so the first frame exists even on a still page.
    await page.evaluate(() => { const c = document.getElementById('__vc'); if (c) c.style.outline = '0px solid transparent'; });
    const T0 = Date.now() / 1000; const marks = [];
    const mark = (k, extra = {}) => { const m = { k, at: +(Date.now() / 1000 - T0).toFixed(3), ...extra }; marks.push(m); console.log(`  [${name}] ${m.at.toFixed(1)}s ${k}`); return m; };
    let mouse = { x: viewport.width / 2, y: viewport.height / 2 };
    const moveTo = async (x, y, ms = 700) => {
      const sx = mouse.x, sy = mouse.y, t0 = Date.now();
      for (;;) { const k = Math.min(1, (Date.now() - t0) / ms); const e = ease(k); await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e); if (k >= 1) break; await sleep(14); }
      mouse = { x, y };
    };
    const rect = async (sel) => {
      const el = page.locator(sel).first();
      await el.waitFor({ state: 'visible', timeout: 60000 });
      const b = await el.boundingBox();
      return b && [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
    };
    const box = async (k, sel) => mark(k, { box: await rect(sel) });
    const hover = async (sel, ms = 700) => {
      let b = await rect(sel);
      // Off-screen target: bring it into view with a smooth scroll first (a click outside the viewport does nothing).
      if (b[1] < 60 || b[1] + Math.min(b[3], 200) > viewport.height - 20) {
        const y = await page.evaluate(() => scrollY);
        await scrollToY(Math.max(0, y + b[1] - viewport.height * 0.35), 900); await sleep(250); b = await rect(sel);
      }
      await moveTo(b[0] + b[2] / 2, b[1] + b[3] / 2, ms); return b;
    };
    const clickOn = async (sel, ms = 650, k) => {
      const b = await hover(sel, ms); await sleep(170);
      if (k) mark(k, { box: b });
      await page.mouse.down(); await sleep(80); await page.mouse.up();
      return b;
    };
    const scrollToY = (y, ms = 900) => page.evaluate(([to, dur]) => new Promise((done) => {
      const from = scrollY, t0 = performance.now();
      const step = (now) => { const k = Math.min(1, (now - t0) / dur); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; scrollTo(0, from + (to - from) * e); k < 1 ? requestAnimationFrame(step) : done(); };
      requestAnimationFrame(step);
    }), [y, ms]);
    const scrollTo = async (sel, offset = 90, ms = 900) => {
      const y = await page.evaluate(([s, o]) => { const el = document.querySelector(s); return el ? el.getBoundingClientRect().top + scrollY - o : scrollY; }, [sel, offset]);
      await scrollToY(Math.max(0, y), ms);
    };
    const scrollEl = (sel, y, ms = 900) => page.evaluate(([s, to, dur]) => new Promise((done) => {
      const el = document.querySelector(s); if (!el) return done();
      const from = el.scrollTop, t0 = performance.now();
      const step = (now) => { const k = Math.min(1, (now - t0) / dur); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; el.scrollTop = from + (to - from) * e; k < 1 ? requestAnimationFrame(step) : done(); };
      requestAnimationFrame(step);
    }), [sel, y, ms]);
    let out;
    try { out = await act({ page, sleep, mark, moveTo, hover, clickOn, rect, box, scrollToY, scrollTo, scrollEl }); }
    finally {
      await sleep(300);
      await Promise.race([cdp.send('Page.stopScreencast'), sleep(3000)]);
      const END = Date.now() / 1000;
      const list = frames.filter(([t]) => t >= T0 - 2).sort((a, b) => a[0] - b[0]).map(([t, f]) => [+(t - T0).toFixed(4), f]);
      const info = { name, viewport, dpr, length: +(END - T0).toFixed(3), frames: list, marks, out };
      fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(info));
      console.log(`${name}: ${info.length.toFixed(1)} s, ${list.length} frames`);
      if (!keep) await page.close();
    }
    return out;
  }
  return { browser, context, clip, close: () => browser.close() };
}
