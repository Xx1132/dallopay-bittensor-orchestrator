// 90-second cut of the Bittensor settlement orchestrator demo, from the live Worker run recorded by capture.mjs.
// Usage: node plan.mjs <public dir>
import { load, at, boxOf, frame, full, outOf, subtitles, write } from '../kit/plan-lib.mjs';

const PUB = process.argv[2];
const { clip, voice } = load(PUB);
const m = clip('main');
const scenes = [], captions = [], sfx = [];
const cap = (start, end, eyebrow, title, tone) => captions.push({ start, end, eyebrow, title, tone });
const scene = (s) => { scenes.push(s); sfx.push({ file: 'audio/whoosh.wav', start: Math.max(0, s.start - 0.2), volume: 0.28 }); return s; };
const box = (k) => boxOf(m, k);
const mk = (prefix) => m.marks.find((x) => x.k.startsWith(prefix));

// 1 · Header: six subnets and the live Finney metagraph (0–11.2 s)
{
  const S = 0, E = 11.2, map = [[0, 0], [E - S, 8.4]];
  const o = (k) => outOf(map, at(m, k));
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [full(m, 0), frame(m, 1.4, [20, 8, 1110, 110], { max: 1.25 }), frame(m, o('metagraph'), [24, 140, 1392, 300], { max: 1.05 }), frame(m, E - S, [24, 140, 1392, 300], { max: 1.05 })],
    highlights: [{ t0: 1.6, t1: o('metagraph') - 0.2, box: box('badgeRow'), label: 'Six Bittensor subnets' }, { t0: o('metagraph') + 0.3, t1: E - S - 0.4, box: [24, 150, 1392, 280], label: 'Live Finney metagraph · stake weights' }] });
  cap(0.4, 11, 'DalloPay × Bittensor', 'Every stablecoin payment, checked before it moves');
}
// 2 · Clean vendor invoice: six subnets in parallel, APPROVE, x402 requirements (11.2–31 s)
{
  const S = 11.2, E = 31.0, map = [[0, 8.2], [E - S, 25.0]];
  const o = (k) => outOf(map, at(m, k));
  const dec = mk('cleanDecision');
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [frame(m, 0, [24, 236, 430, 560], { max: 1.35 }), frame(m, o('runClean') - 0.2, [24, 236, 430, 560], { max: 1.35 }),
    frame(m, o('runClean') + 0.6, [470, 236, 940, 560], { max: 1.3 }), frame(m, outOf(map, dec.at) + 0.4, [470, 270, 940, 250], { max: 1.45 }), frame(m, o('x402Tab') - 0.6, [470, 270, 940, 250], { max: 1.45 }),
    frame(m, o('settlement'), box('settlement'), { max: 1.35 }), frame(m, E - S, box('settlement'), { max: 1.35 })],
    highlights: [{ t0: o('chipClean') - 0.4, t1: o('chipClean') + 1.0, box: box('chipClean'), label: 'Clean vendor payment' },
      { t0: o('runClean') - 0.4, t1: o('runClean') + 0.6, box: box('runClean') },
      { t0: outOf(map, dec.at) + 0.5, t1: o('x402Tab') - 0.5, box: dec.box, label: 'APPROVE · all gates passed', tone: 'ok' },
      { t0: o('settlement') + 0.5, t1: E - S - 0.2, box: box('settlement'), label: 'x402 payment requirements', tone: 'ok' }] });
  sfx.push({ file: 'audio/tick.wav', start: S + o('chipClean'), volume: 0.6 }, { file: 'audio/tick.wav', start: S + o('runClean'), volume: 0.6 }, { file: 'audio/approve.wav', start: S + outOf(map, dec.at), volume: 0.5 });
  cap(S + 0.3, S + o('runClean') + 0.2, 'Scenario 1', 'A clean vendor invoice');
  cap(S + o('runClean') + 0.2, S + o('x402Tab'), 'Six subnets in parallel', 'SN64 · SN60 · SN50 · SN34 · SN22 · SN6 → APPROVE', 'ok');
  cap(S + o('x402Tab'), E, 'x402', 'Standard payment requirements, ready to sign', 'ok');
}
// 3 · Fail-closed Adversarial Attack Replay, the lanes in slow motion (31–58 s)
{
  const S = 31.0, E = 58.0;
  const click = at(m, 'attackClick'), done = at(m, 'attackDone');
  const map = [[0, 25.0], [3.0, click + 0.25], [9.0, done + 0.6], [E - S, 41.0]];
  const o = (k) => outOf(map, at(m, k));
  const frozenBox = [41, 88, 1358, 108];
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [frame(m, 0, [24, 0, 1392, 230], { max: 1.15 }), frame(m, 3.2, [24, 0, 1392, 230], { max: 1.15 }), full(m, 4.2), full(m, o('lanes')),
    frame(m, o('lanes') + 0.6, [24, 80, 1392, 440], { max: 1.05 }), frame(m, o('atk1') + 0.2, box('atk1'), { max: 1.7 }), frame(m, o('atk2') + 0.2, box('atk2'), { max: 1.7 }), frame(m, o('atk3') + 0.2, box('atk3'), { max: 1.7 }), frame(m, E - S, [24, 80, 1392, 440], { max: 1.05 })],
    highlights: [{ t0: 2.0, t1: 3.2, box: box('attackClick'), label: 'Adversarial Attack Replay', tone: 'bad' },
      { t0: o('lanes') + 0.6, t1: o('atk1'), box: frozenBox, label: 'SETTLEMENT FROZEN · 3/3', tone: 'bad' },
      { t0: o('atk1') + 0.5, t1: o('atk2') - 0.1, box: box('atk1'), label: 'Phishing → SN60 Bitsec veto', tone: 'bad' },
      { t0: o('atk2') + 0.5, t1: o('atk3') - 0.1, box: box('atk2'), label: 'Laundering → SN22 Desearch veto', tone: 'bad' },
      { t0: o('atk3') + 0.5, t1: E - S - 2.2, box: box('atk3'), label: 'Manipulated FX → SN50 Synth veto', tone: 'bad' }] });
  sfx.push({ file: 'audio/tick.wav', start: S + o('attackClick'), volume: 0.6 }, { file: 'audio/block.wav', start: S + o('firstFreeze'), volume: 0.5 });
  cap(S + 0.3, S + o('firstFreeze'), 'Fail-closed adversarial replay', '3 malicious invoices × 6 subnets, at once', 'bad');
  cap(S + o('firstFreeze'), E, 'Settlement frozen · 3 of 3', 'The first veto freezes it · no x402 is issued', 'bad');
}
// 4 · Malicious memo payload: hidden approve() calldata, BLOCK (58–72 s)
{
  const S = 58.0, E = 72.0, map = [[0, 41.0], [E - S, 52.3]];
  const o = (k) => outOf(map, at(m, k));
  const dec = mk('memoDecision');
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [frame(m, 0, [24, 10, 430, 560], { max: 1.4 }), frame(m, o('runMemo') + 0.4, [24, 10, 430, 560], { max: 1.4 }),
    frame(m, outOf(map, dec.at) + 0.3, [470, 40, 940, 700], { max: 1.15 }), frame(m, o('stageB') + 0.6, [470, 40, 940, 700], { max: 1.15 }), frame(m, o('stageB') + 2.0, box('stageB'), { max: 1.6 }), frame(m, E - S, box('stageB'), { max: 1.6 })],
    highlights: [{ t0: o('chipMemo') + 0.9, t1: o('runMemo') - 0.3, box: [41, 262, 386, 112], label: 'approve() calldata in the memo', tone: 'bad' },
      { t0: outOf(map, dec.at) + 0.4, t1: o('stageB') + 1.8, box: dec.box, label: 'BLOCK', tone: 'bad' },
      { t0: o('stageB') + 2.2, t1: E - S - 0.2, box: box('stageB'), label: 'SN60 Bitsec · risk 1.00', tone: 'bad' }] });
  sfx.push({ file: 'audio/tick.wav', start: S + o('chipMemo'), volume: 0.6 }, { file: 'audio/tick.wav', start: S + o('runMemo'), volume: 0.6 }, { file: 'audio/block.wav', start: S + outOf(map, dec.at), volume: 0.5 });
  cap(S + 0.3, E, 'Scenario 2 · malicious memo', 'Hidden ERC-20 approve() → SN60 Bitsec veto → BLOCK', 'bad');
}
// 5 · Audit report and the on-chain subnet registry (72–83 s)
{
  const S = 72.0, E = 83.0, map = [[0, 52.3], [E - S, 57.8]];
  const o = (k) => outOf(map, at(m, k));
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [frame(m, 0, [24, 0, 1392, 760], { max: 1 }), frame(m, o('report') - 0.3, [24, 190, 1392, 560], { max: 1.05 }), frame(m, o('report') + 0.8, [470, 540, 940, 200], { max: 1.55 }), frame(m, E - S, [470, 540, 940, 200], { max: 1.55 })],
    highlights: [{ t0: 0.6, t1: o('report') - 0.2, box: [41, 200, 386, 482], label: 'Six subnets verified on Finney', tone: 'ok' },
      { t0: o('report') + 1.0, t1: E - S - 0.2, box: box('report'), label: 'report sha256', tone: 'ok' }] });
  cap(S + 0.3, E, 'Audit report', 'Every decision hashed (SHA-256), recomputable by anyone', 'ok');
}
// 6 · Outro (83–90 s)
scene({ kind: 'card', start: 83.0, end: 90.0, eyebrow: 'Bittensor · x402', title: 'Safe stablecoin settlement, gated by six subnets.', subtitle: 'Parallel subnet checks · stake-weighted consensus · fail-closed freeze · hashed audit reports',
  points: ['SN64 Chutes', 'SN60 Bitsec', 'SN50 Synth', 'SN34 BitMind', 'SN22 Desearch', 'SN6 Numinous'], footer: 'github.com/Xx1132/dallopay-bittensor-orchestrator' });

const cues = [['n1', 0.3], ['n2', 11.6], ['n3', 31.6], ['n4', 58.6], ['n5', 73.0]];
const subs = cues.flatMap(([id, t]) => subtitles(voice(id), t));
write(PUB, { framePort: 8732, fps: 60, duration: 90, layout: 'desktop', brand: 'DalloPay', accent: '#9cc5ff', scenes, captions, subs, voice: cues.map(([id, t]) => ({ file: `audio/${id}.mp3`, start: t })), sfx, bed: { file: 'audio/bed.wav', volume: 0.16 } });
