// Records the 60-second demo: one scene per narration clip, CDP screencast frames stamped with wall-clock time.
// node record.mjs <playwright-core path> <app url> <dallopay link> <out dir>
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [, , pwPath, APP, LINK, OUT] = process.argv;
const { chromium } = createRequire(import.meta.url)(pwPath);
const durations = Object.fromEntries(readFileSync('durations.txt', 'utf8').trim().split('\n').map((l) => { const [f, d] = l.split(' '); return [f.replace('.mp3', ''), Number(d)]; }));
mkdirSync(`${OUT}/frames`, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });

// Visible cursor + click ripple (headless video has no pointer), and the card overlay.
await page.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style');
    st.textContent = `
#vc{position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transform:translate(640px,360px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))}
.vr{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid #14b8a6;z-index:2147483646;pointer-events:none;animation:vr .5s ease-out forwards}
@keyframes vr{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
#card{position:fixed;inset:0;z-index:2147483600;display:grid;place-items:center;background:radial-gradient(1200px 700px at 30% 20%,#11312e 0%,#0b0f14 55%);color:#e6edf3;opacity:0;transition:opacity .45s ease;pointer-events:none;font-family:system-ui,Segoe UI,Roboto,sans-serif}
#card.on{opacity:1}
body.carding #vc{opacity:0}
#vc{transition:opacity .3s}
#card .in{width:1080px}
#card h1{text-transform:none;color:#e6edf3;font-size:46px;line-height:1.08;margin:0 0 14px;letter-spacing:-.02em}
#card h2{font-size:32px;margin:0 0 24px;letter-spacing:-.01em;text-transform:none;color:#e6edf3;font-weight:700}
#card p{font-size:20px;color:#a9b7c9;margin:0 0 26px;max-width:860px}
#card .logo{width:54px;height:54px;border-radius:13px;background:#14b8a6;display:grid;place-items:center;font:800 26px system-ui;color:#04201d;margin-bottom:22px}
#card .pills{display:flex;flex-wrap:wrap;gap:10px}
#card .pill{font:600 15px ui-monospace,Consolas,monospace;padding:8px 14px;border-radius:999px;border:1px solid #2a3b4f;background:#121821}
#card .pill b{color:#14b8a6}
#card .flow{display:grid;grid-template-columns:200px 1fr 190px;gap:26px;align-items:center}
#card .box{border:1px solid #2a3b4f;background:#121821;border-radius:12px;padding:14px 16px;font-size:16px}
#card .box small{display:block;color:#8b9bb0;font-size:13px;margin-top:3px}
#card .subs{display:grid;grid-template-columns:1fr 1fr;gap:10px}
#card .sub{border:1px solid #2a3b4f;background:#121821;border-radius:12px;padding:12px 14px;transition:border-color .35s,background .35s,transform .35s}
#card .sub.hi{border-color:#14b8a6;background:#0f2a28;transform:translateY(-2px)}
#card .sub .t{font:700 13px ui-monospace,Consolas,monospace;color:#14b8a6}
#card .sub .n{font-size:17px;font-weight:650;margin-top:2px}
#card .sub .r{font-size:13px;color:#8b9bb0}
#card .out div{border-radius:10px;padding:10px 12px;margin:8px 0;font:700 15px ui-monospace,Consolas,monospace}
#card .seg{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:8px}
#card .seg .box{font-size:15px;padding:18px}
#card .seg .box b{display:block;font-size:19px;margin-bottom:6px;color:#e6edf3}
#ff{position:fixed;right:24px;top:22px;box-shadow:0 4px 14px rgba(0,0,0,.45);z-index:2147483500;font:600 13px ui-monospace,Consolas,monospace;color:#04201d;background:#14b8a6;border-radius:999px;padding:7px 12px;opacity:0;transition:opacity .2s}#ff.on{opacity:1}
#card .url{font:600 20px ui-monospace,Consolas,monospace;color:#14b8a6}`;
    document.head.appendChild(st);
    const c = document.createElement('div'); c.id = 'vc';
    c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#fff" stroke="#0b0f14" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
    addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = 'vr'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 600); }, true);
    const card = document.createElement('div'); card.id = 'card'; document.body.appendChild(card);
    const ff = document.createElement('div'); ff.id = 'ff'; ff.textContent = '⏩ live subnet calls · fast-forwarded'; document.body.appendChild(ff);
  });
});

// Screencast: every frame with its wall-clock timestamp.
const frames = [];
const cdp = await page.context().newCDPSession(page);
cdp.on('Page.screencastFrame', async (f) => {
  frames.push({ t: f.metadata.timestamp, data: f.data });
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});

let mouse = { x: 640, y: 360 };
async function moveTo(x, y, ms = 700) {
  // Time-based: each mouse event is slow while screencasting, so steps follow the clock, not a fixed count.
  const sx = mouse.x, sy = mouse.y; const t0 = Date.now();
  for (;;) {
    const k = Math.min(1, (Date.now() - t0) / ms); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e);
    if (k >= 1) break; await sleep(12);
  }
  mouse = { x, y };
}
async function typeText(text, ms = 1300) {
  const t0 = Date.now(); let i = 0;
  while (i < text.length) {
    const want = Math.ceil(text.length * Math.min(1, (Date.now() - t0) / ms)) || 1;
    if (want > i) { await page.keyboard.insertText(text.slice(i, want)); i = want; }
    await sleep(25);
  }
}
async function clickOn(sel, { ms = 650, pause = 180 } = {}) {
  const el = page.locator(sel).first(); await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox(); await moveTo(b.x + b.width / 2, b.y + b.height / 2, ms);
  await sleep(pause); await page.mouse.down(); await sleep(70); await page.mouse.up();
}
// Eased window scroll (Windows animation effects are off here, so native smooth scroll would jump).
async function scrollToY(y, ms = 900) {
  await page.evaluate(([to, dur]) => new Promise((done) => {
    const from = scrollY; const t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / dur); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; scrollTo(0, from + (to - from) * e); k < 1 ? requestAnimationFrame(step) : done(); };
    requestAnimationFrame(step);
  }), [y, ms]);
}
const yOf = (sel, offset = 90) => page.evaluate(([s, o]) => document.querySelector(s).getBoundingClientRect().top + scrollY - o, [sel, offset]);
const card = (html) => page.evaluate((h) => { const c = document.getElementById('card'); c.innerHTML = `<div class="in">${h}</div>`; document.body.classList.add('carding'); requestAnimationFrame(() => c.classList.add('on')); }, html);
const hideCard = () => page.evaluate(() => (document.getElementById('card').classList.remove('on'), document.body.classList.remove('carding')));
const waitDecision = (cls) => page.waitForSelector(`#decision.${cls}`, { timeout: 30000 });

const markers = []; const fast = [];
async function runAndWait(cls) {
  await clickOn('#run');
  const a = Date.now() / 1000; await page.evaluate(() => document.getElementById('ff').classList.add('on'));
  await waitDecision(cls);
  await page.evaluate(() => document.getElementById('ff').classList.remove('on'));
  fast.push([a + 0.25, Date.now() / 1000]);
}
async function scene(id, body) {
  console.log("scene", id, new Date().toISOString().slice(11, 19));
  const start = Date.now() / 1000; markers.push({ id, t: start });
  await body();
  const left = start + durations[id] + 0.55 - Date.now() / 1000;
  if (left > 0) await sleep(left * 1000); // narration needs at least this long; waits inside may later be fast-forwarded
  markers[markers.length - 1].end = Date.now() / 1000;
}

console.log('goto'); await page.goto(APP, { waitUntil: 'networkidle' }); console.log('loaded');
await page.waitForSelector('#scenarios .chip');
await page.waitForSelector('.reg');
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
await sleep(400);
const T0 = Date.now() / 1000;

const SUBS = [['A · SN64', 'Chutes', 'invoice JSON'], ['B · SN60', 'Bitsec', 'address & memo security'], ['C · SN50', 'Synth', 'FX / de-peg risk'],
  ['D · SN34', 'BitMind', 'forged receipt check'], ['E · SN22', 'Desearch', 'counterparty intel'], ['F · SN6', 'Numinous', 'impersonation graph']];

await scene('s1', async () => {
  await card(`<div class="logo">D</div><h1>DalloPay Settlement Orchestrator</h1>
    <p>Six Bittensor subnets check every stablecoin payment before money moves. Approve with x402, or block with evidence.</p>
    <div class="pills">${SUBS.map(([t, n]) => `<span class="pill"><b>${t.split(' · ')[1]}</b> ${n}</span>`).join('')}</div>`);
});

await scene('s2', async () => {
  await page.evaluate((subs) => {
    const c = document.getElementById('card');
    c.querySelector('.in').innerHTML = `<h2>One payment, six independent subnet checks</h2>
      <div class="flow">
        <div><div class="box">Payment request<small>plain language</small></div><div style="height:14px"></div><div class="box">DalloPay payment link<small>read-only public API</small></div></div>
        <div class="subs">${subs.map(([t, n, r], i) => `<div class="sub" data-i="${i}"><div class="t">${t}</div><div class="n">${n}</div><div class="r">${r}</div></div>`).join('')}</div>
        <div class="out"><div class="box" style="margin-bottom:6px">Policy<small>weights · hard blocks</small></div>
          <div style="background:#0d2418;color:#22c55e">APPROVE → x402</div><div style="background:#2a1e07;color:#f59e0b">REVIEW → held</div><div style="background:#2a0d0d;color:#ef4444">BLOCK → no payment</div></div>
      </div>`;
  }, SUBS);
  // Light each subnet as the narration names it (about 1.7 s apart, after the first clause).
  for (let i = 0; i < 6; i++) {
    await sleep(i === 0 ? 300 : 1750);
    await page.evaluate((k) => document.querySelectorAll('#card .sub').forEach((s, j) => s.classList.toggle('hi', j === k)), i);
  }
});

await scene('s3', async () => {
  await hideCard(); await sleep(350);
  await clickOn('#text', { ms: 800 });
  await page.keyboard.press('Control+A'); await page.keyboard.press('Delete');
  await typeText(`Settle this DalloPay payment link: ${LINK}`, 1400);
  await sleep(300);
  await runAndWait('APPROVE');
  await sleep(500);
  await moveTo(900, 150, 600);
  await sleep(1200);
  await clickOn('.tabs button[data-tab="settlement"]');
  await sleep(300);
  await scrollToY(await yOf('.tabs', 140), 1000);
});

await scene('s4', async () => {
  await scrollToY(0, 700);
  await clickOn('#scenarios .chip:nth-child(3)');
  await sleep(250);
  await runAndWait('BLOCK');
  await sleep(400);
  await scrollToY(await yOf('#stage-D', 120), 900);
  const b = await page.locator('#stage-D .flag').first().boundingBox().catch(() => null);
  if (b) await moveTo(b.x + 40, b.y + b.height / 2, 700);
});

await scene('s5', async () => {
  await scrollToY(0, 700);
  await clickOn('#scenarios .chip:nth-child(7)');
  await sleep(250);
  await runAndWait('REVIEW');
  await sleep(400);
  await scrollToY(await yOf('#stage-F', 120), 900);
  const b = await page.locator('#stage-F .flag').first().boundingBox().catch(() => null);
  if (b) await moveTo(b.x + 40, b.y + b.height / 2, 700);
});

await scene('s6', async () => {
  await clickOn('.tabs button[data-tab="calls"]');
  await sleep(200);
  await scrollToY(await yOf('.tabs', 100), 900);
  await moveTo(700, 420, 700);
  await sleep(2600);
  await scrollToY(await yOf('#registry', 160), 1100);
  await moveTo(300, 420, 700);
});

await scene('s7', async () => {
  await card(`<h2>Go to market <span style="font-weight:500;color:#8b9bb0;font-size:22px">· plan</span></h2>
    <p>The same check, in front of every stablecoin payment. Each check costs the subnet calls it made, so the price follows cost.</p>
    <div class="seg">
      <div class="box"><b>DalloPay merchants</b>Built into payment links: the payer sees the decision before signing.</div>
      <div class="box"><b>AI agents on x402</b>One call before every outbound payment, paid per check with x402.</div>
      <div class="box"><b>Wallets &amp; processors</b>Pre-transfer risk API with a monthly volume of checks.</div>
    </div>`);
});

await scene('s8', async () => {
  await page.evaluate(() => { const c = document.querySelector('#card .in'); c.style.transition = 'opacity .35s'; c.style.opacity = '0'; });
  await sleep(380);
  await page.evaluate(() => {
    const c = document.querySelector('#card .in');
    c.innerHTML = `<div class="logo">D</div><h1>DalloPay</h1><p>Safe stablecoin settlement, powered by Bittensor.</p>
      <div class="url">github.com/Xx1132/dallopay-bittensor-orchestrator</div>
      <p style="margin-top:14px;font-size:16px">Bittensor Global Hackathon · Track 3 · SN64 · SN60 · SN50 · SN34 · SN22 · SN6</p>`;
    c.style.opacity = '1';
  });
});
await sleep(600);
console.log('stopping'); await Promise.race([cdp.send('Page.stopScreencast'), sleep(3000)]); console.log('stopped');
const END = Date.now() / 1000;
await Promise.race([browser.close(), sleep(5000)]); console.log('closed');

const fs2 = frames.filter((f) => f.t >= T0 - 0.2).sort((a, b) => a.t - b.t);
const meta = fs2.map((f, i) => { const name = `f${String(i).padStart(5, '0')}.jpg`; writeFileSync(`${OUT}/frames/${name}`, Buffer.from(f.data, 'base64')); return { name, t: f.t }; });
writeFileSync(`${OUT}/raw.json`, JSON.stringify({ T0, END, frames: meta, markers, fast, durations }));
console.log(`frames ${meta.length}, wall length ${(END - T0).toFixed(1)} s, fast ${fast.map(([a, b]) => (b - a).toFixed(1)).join(', ')}`);
