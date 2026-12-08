// Bittensor orchestrator demo footage from the live Worker: header and metagraph, a clean vendor payment approved by
// six subnets in parallel (with its x402 requirements), the fail-closed Adversarial Attack Replay (3 attacks x 6
// subnets, frozen by the first veto), the malicious-memo invoice blocked, and the audit report. Then the repo's
// scripts/verify.mjs is run against the live deployment and its lines are stamped with their real times.
// Usage: node capture.mjs <playwright-core dir> <chrome.exe> <out dir> <repo dir>
import { openRecorder } from '../kit/capture-lib.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [PW, CHROME, OUT, REPO] = process.argv.slice(2);
const APP = 'https://dallopay-bittensor-orchestrator.nanna5934.workers.dev/';
fs.mkdirSync(OUT, { recursive: true });
const rec = await openRecorder({ pw: PW, chrome: CHROME, outDir: OUT, viewport: { width: 1440, height: 810 }, dpr: 1.5 });
const info = {};
await rec.clip('main', APP, async (h) => {
  const { page, sleep, mark, moveTo, hover, clickOn, box, scrollTo, scrollToY } = h;
  await page.waitForFunction(() => /live|LIVE/.test(document.getElementById('dp-badge')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  mark('top');
  await box('title', 'header h1, h1');
  await box('badges', '#dp-badge');
  const badges = await page.evaluate(() => { const b = document.getElementById('dp-badge'); const r = b.parentElement.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; });
  mark('badgeRow', { box: badges });
  await moveTo(560, 93, 900); await sleep(500); await moveTo(1100, 93, 1600); await sleep(400);
  await box('metagraph', '#mg');
  await sleep(1200);
  // 1 · Clean vendor payment
  await scrollTo('#req-h', 24, 1100); await sleep(400);
  await clickOn('#scenarios .chip:nth-child(1)', 800, 'chipClean'); await sleep(900);
  await box('text', '#text');
  await clickOn('#run', 700, 'runClean');
  const t0 = Date.now(); const seen = new Set();
  for (;;) {
    const st = await page.evaluate(() => [...document.querySelectorAll('.stage')].map((c) => ({ id: c.id, mode: c.querySelector('.mode')?.textContent?.trim() })));
    for (const s of st) if (s.mode && s.mode !== 'PENDING' && !seen.has(s.id)) { seen.add(s.id); await box(`clean:${s.id}:${s.mode}`, `#${s.id}`).catch(() => mark(`clean:${s.id}`)); }
    const d = await page.evaluate(() => document.getElementById('decision').className);
    if (/APPROVE|REVIEW|BLOCK/.test(d)) { await box(`cleanDecision:${d.split(' ').pop()}`, '#decision'); break; }
    if (Date.now() - t0 > 60000) break;
    await sleep(120);
  }
  await box('stages', '#stages'); await sleep(1500);
  await clickOn('.tabs button[data-tab="settlement"]', 800, 'x402Tab'); await sleep(600);
  await scrollTo('.tabs', 80, 900); await sleep(300);
  await box('settlement', '#tab-settlement');
  await sleep(2600);
  // 2 · Fail-closed Adversarial Attack Replay
  await scrollTo('#atk-h', 30, 1100); await sleep(400);
  await box('attackHead', '#atk-h');
  await clickOn('#attack', 800, 'attackClick');
  const a0 = Date.now(); let frozen = false;
  for (;;) {
    const s = await page.evaluate(() => ({ big: document.querySelector('#freeze .big')?.textContent ?? '', cards: document.querySelectorAll('#attack-lanes .atk').length, frozen: document.querySelectorAll('#attack-lanes .atk.frozen').length, done: !document.getElementById('attack').disabled }));
    if (s.frozen && !frozen) { frozen = true; mark('firstFreeze'); }
    if (s.done && s.cards) { mark('attackDone', { big: s.big }); break; }
    if (Date.now() - a0 > 90000) break;
    await sleep(150);
  }
  await sleep(500);
  await box('freeze', '#freeze');
  await scrollTo('#freeze', 90, 1000); await sleep(400);
  await box('lanes', '#attack-lanes');
  const atkN = await page.locator('#attack-lanes .atk').count();
  for (let i = 1; i <= atkN; i++) { await hover(`#attack-lanes .atk:nth-child(${i})`, 600); await box(`atk${i}`, `#attack-lanes .atk:nth-child(${i})`); await sleep(1300); }
  info.attack = await page.evaluate(() => ({ big: document.querySelector('#freeze .big')?.innerText, meta: document.querySelector('#freeze .meta')?.innerText, cards: [...document.querySelectorAll('#attack-lanes .atk')].map((a) => ({ title: a.querySelector('h3')?.innerText, st: a.querySelector('.st')?.innerText, why: a.querySelector('.why')?.innerText })) }));
  await sleep(800);
  // 3 · Malicious memo payload, blocked
  await scrollTo('#req-h', 24, 1100); await sleep(400);
  await clickOn('#scenarios .chip:nth-child(4)', 800, 'chipMemo'); await sleep(800);
  await clickOn('#run', 700, 'runMemo');
  const b0 = Date.now(); const seen2 = new Set();
  for (;;) {
    const st = await page.evaluate(() => [...document.querySelectorAll('.stage')].map((c) => ({ id: c.id, mode: c.querySelector('.mode')?.textContent?.trim() })));
    for (const s of st) if (s.mode && s.mode !== 'PENDING' && !seen2.has(s.id)) { seen2.add(s.id); mark(`memo:${s.id}:${s.mode}`); }
    const d = await page.evaluate(() => document.getElementById('decision').className);
    if (/APPROVE|REVIEW|BLOCK/.test(d)) { await box(`memoDecision:${d.split(' ').pop()}`, '#decision'); break; }
    if (Date.now() - b0 > 60000) break;
    await sleep(120);
  }
  await sleep(600);
  await box('memoStages', '#stages');
  await box('stageB', '.stage:nth-child(2)').catch(() => {});
  info.memo = await page.evaluate(() => ({ decision: document.getElementById('decision').innerText, stages: [...document.querySelectorAll('.stage')].map((c) => c.innerText.replace(/\s+/g, ' ').slice(0, 160)) }));
  await hover('.stage:nth-child(2)', 700); await sleep(1800);
  await clickOn('.tabs button[data-tab="report"]', 800, 'reportTab'); await sleep(500);
  await scrollTo('.tabs', 80, 900); await sleep(300);
  await box('report', '#narrative');
  await sleep(2800);
  mark('end');
}, { waitFor: '#scenarios .chip' });
await rec.close();
fs.writeFileSync(path.join(OUT, 'info.json'), JSON.stringify(info, null, 1));
console.log(JSON.stringify(info, null, 1));

const lines = []; const T0 = Date.now();
await new Promise((done) => {
  const p = spawn(process.execPath, [path.join(REPO, 'scripts', 'verify.mjs')], { cwd: REPO });
  let buf = '';
  const feed = (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push({ at: (Date.now() - T0) / 1000, text: buf.slice(0, i) }); buf = buf.slice(i + 1); } };
  p.stdout.on('data', feed); p.stderr.on('data', feed);
  p.on('close', (code) => { if (buf) lines.push({ at: (Date.now() - T0) / 1000, text: buf }); lines.push({ at: (Date.now() - T0) / 1000, text: `[exit ${code}]` }); done(); });
});
fs.writeFileSync(path.join(OUT, 'verify.json'), JSON.stringify({ command: 'node scripts/verify.mjs', lines }, null, 1));
console.log(lines.map((l) => `${l.at.toFixed(1)} ${l.text}`).join('\n'));
