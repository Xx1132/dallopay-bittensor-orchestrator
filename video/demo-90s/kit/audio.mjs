#!/usr/bin/env node
// Synthesises the orchestrator film soundtrack in code: an ambient tech bed, a transition whoosh, a subnet tick, an
// approval bell, a block hit and a title rise. No third-party music, samples or voices are used, so there is nothing
// to license. The DSP helpers come from DalloPay's promo/scripts/generate-audio.mjs. Fixed seeds: every run writes
// identical files. Output: public/audio/*.wav (48 kHz, 16-bit, stereo).
//
// Usage: node audio.mjs <out dir> [film seconds]   (copied from the orchestrator film; bed length and chord changes follow the film length)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const OUT = path.resolve(process.argv[2] ?? 'public/audio');
const SR = 48000;
const TAU = Math.PI * 2;

const db = (d) => Math.pow(10, d / 20);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function mulberry32(seed) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const panGains = (pan) => [Math.cos(((pan + 1) * Math.PI) / 4), Math.sin(((pan + 1) * Math.PI) / 4)];

// One-pole low-pass / high-pass.
function lowpass(x, hz) {
  const a = Math.exp((-TAU * hz) / SR);
  const y = new Float32Array(x.length);
  let s = 0;
  for (let i = 0; i < x.length; i++) y[i] = s = (1 - a) * x[i] + a * s;
  return y;
}
function highpass(x, hz) {
  const lp = lowpass(x, hz);
  return x.map((v, i) => v - lp[i]);
}
// Chamberlin state-variable band-pass with a per-sample centre frequency.
function bandpassSweep(x, fcAt, q = 0.9) {
  const y = new Float32Array(x.length);
  let low = 0, band = 0;
  for (let i = 0; i < x.length; i++) {
    const f = 2 * Math.sin((Math.PI * Math.min(fcAt(i / SR), SR / 6)) / SR);
    low += f * band;
    const high = x[i] - low - q * band;
    band += f * high;
    y[i] = band;
  }
  return y;
}
// Small Freeverb-style room (4 combs + 2 all-passes per channel).
function reverb(L, R, {wet = 0.25, room = 0.82, damp = 0.35, tail = 0} = {}) {
  const n = L.length + Math.round(tail * SR);
  const outL = new Float32Array(n), outR = new Float32Array(n);
  const k = SR / 44100;
  const combs = [1116, 1188, 1277, 1356].map((d) => Math.round(d * k));
  const alls = [556, 441].map((d) => Math.round(d * k));
  const run = (input, spread, out, dry) => {
    const cb = combs.map((d) => ({buf: new Float32Array(d + spread), i: 0, s: 0}));
    const ab = alls.map((d) => ({buf: new Float32Array(d + spread), i: 0}));
    for (let i = 0; i < n; i++) {
      const x = (i < input.length ? input[i] : 0) * 0.015;
      let acc = 0;
      for (const c of cb) {
        const o = c.buf[c.i];
        c.s = o * (1 - damp) + c.s * damp;
        c.buf[c.i] = x + c.s * room;
        c.i = (c.i + 1) % c.buf.length;
        acc += o;
      }
      for (const a of ab) {
        const b = a.buf[a.i];
        const o = -acc + b;
        a.buf[a.i] = acc + b * 0.5;
        a.i = (a.i + 1) % a.buf.length;
        acc = o;
      }
      out[i] = (i < dry.length ? dry[i] : 0) * (1 - wet) + acc * wet * 3;
    }
  };
  run(L, 0, outL, L);
  run(R, 23, outR, R);
  return [outL, outR];
}
function normalize([L, R], peakDb) {
  let peak = 0;
  for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = peak > 0 ? db(peakDb) / peak : 1;
  return [L.map((v) => v * g), R.map((v) => v * g)];
}
function fadeEdges([L, R], inSec = 0.004, outSec = 0.02) {
  const n = L.length, a = Math.round(inSec * SR), b = Math.round(outSec * SR);
  for (let i = 0; i < n; i++) {
    const g = Math.min(1, i / Math.max(1, a), (n - 1 - i) / Math.max(1, b));
    L[i] *= g;
    R[i] *= g;
  }
  return [L, R];
}
function writeWav(file, [L, R]) {
  const n = L.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  const q = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(q(L[i]), 44 + i * 4);
    buf.writeInt16LE(q(R[i]), 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
  let peak = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    sum += L[i] * L[i] + R[i] * R[i];
  }
  const rms = Math.sqrt(sum / (2 * n));
  console.log(`${path.basename(file).padEnd(11)} ${(n / SR).toFixed(2)} s  peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS  rms ${(20 * Math.log10(rms)).toFixed(1)} dBFS`);
}

// ---- Sounds for the orchestrator film (the helpers above come from DalloPay's promo/scripts/generate-audio.mjs). ----
const FILM = Number(process.argv[3] ?? 92);
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// 66 s ambient tech bed: slow chords that follow the story (D for the hook and the approval, B minor under the
// attack, G for the architecture, D6/9 for the outro), a soft eighth-note pulse, and air. Kept far under the voice.
function bed() {
  const n = FILM * SR, rnd = mulberry32(7);
  const chords = [
    {at: 0, notes: [38, 45, 54, 61, 64]},   // Dmaj9
    {at: FILM * 0.36, notes: [35, 42, 50, 57, 61]}, // Bm9
    {at: FILM * 0.6, notes: [31, 38, 47, 54, 57]}, // Gmaj9
    {at: FILM * 0.83, notes: [38, 45, 52, 54, 59]}, // D6/9
  ].map((c) => ({...c, voices: c.notes.map((m, i) => ({f: hz(m), g: db([-6, -8, -10, -13, -14][i]), ph: rnd() * TAU, det: 0.0012 + rnd() * 0.0012, pan: (i % 2 ? 1 : -1) * (0.2 + rnd() * 0.35), lfo: 0.05 + rnd() * 0.07, lph: rnd() * TAU}))}));
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = smooth(0, 2.5, t) * (1 - smooth(FILM - 2.5, FILM - 0.05, t));
    let l = 0, r = 0;
    chords.forEach((c, k) => {
      const next = chords[k + 1];
      const w = smooth(c.at - 1.2, c.at + 0.3, t) * (next ? 1 - smooth(next.at - 1.2, next.at + 0.3, t) : 1);
      if (k === 0 && t < 1) { /* first chord is on from the start */ }
      const wf = k === 0 ? (next ? 1 - smooth(next.at - 1.2, next.at + 0.3, t) : 1) : w;
      if (wf <= 0) return;
      for (const v of c.voices) {
        const am = 0.8 + 0.2 * Math.sin(TAU * v.lfo * t + v.lph);
        const s = Math.sin(TAU * v.f * (1 + v.det) * t + v.ph) + Math.sin(TAU * v.f * (1 - v.det) * t + v.ph * 1.7)
          + 0.3 * Math.sin(TAU * 2 * v.f * t + v.ph * 0.3) + 0.1 * Math.sin(TAU * 3 * v.f * t + v.ph * 0.6);
        const val = s * v.g * am * wf * env;
        const [gl, gr] = panGains(v.pan);
        l += val * gl; r += val * gr;
      }
    });
    L[i] = l; R[i] = r;
  }
  // Soft pulse: muted plucks on the chord root two octaves up, eighth notes at 96 bpm, from the first scene on.
  const step = 60 / 96 / 2;
  for (let k = 0; k * step < FILM; k++) {
    const t0 = k * step; if (t0 < 7.6 || t0 > FILM - 3) continue;
    const c = [...chords].reverse().find((x) => x.at <= t0);
    const f = hz(c.notes[0] + 24 + (k % 4 === 2 ? 7 : 0));
    const accent = k % 2 ? 0.55 : 1;
    const [gl, gr] = panGains(k % 2 ? 0.3 : -0.3);
    for (let i = Math.round(t0 * SR), e = Math.min(n, i + Math.round(0.22 * SR)); i < e; i++) {
      const t = i / SR - t0;
      const s = Math.sin(TAU * f * t) * Math.exp(-t / 0.06) * 0.22 * accent;
      L[i] += s * gl; R[i] += s * gr;
    }
  }
  const nr = mulberry32(11);
  const air = highpass(lowpass(Float32Array.from({length: n}, () => nr() * 2 - 1), 900), 160);
  for (let i = 0; i < n; i++) {
    const t = i / SR; const e = smooth(0, 3, t) * (1 - smooth(FILM - 2.5, FILM, t)) * db(-31);
    L[i] += air[i] * e; R[i] += air[(i + 997) % n] * e;
  }
  const out = reverb(lowpass(L, 2400), lowpass(R, 2400), {wet: 0.3, room: 0.84, damp: 0.4});
  return fadeEdges(normalize([out[0].slice(0, n), out[1].slice(0, n)], -10), 0.01, 0.05);
}

// Scene transition: a short airy sweep moving left to right.
function whoosh() {
  const dur = 1.3, n = Math.round(dur * SR), rnd = mulberry32(31);
  const peak = 0.45;
  const fc = (t) => (t < peak ? 420 * Math.pow(3200 / 420, t / peak) : 3200 * Math.pow(900 / 3200, Math.min(1, (t - peak) / 0.7)));
  const x = bandpassSweep(Float32Array.from({length: n}, () => rnd() * 2 - 1), fc, 1.1);
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = t < peak ? Math.pow(smooth(0, peak, t), 1.4) : Math.exp(-(t - peak) / 0.22);
    const [gl, gr] = panGains(-0.5 + smooth(0, dur, t));
    L[i] = x[i] * env * gl; R[i] = x[i] * env * gr;
  }
  return fadeEdges(normalize(reverb(L, R, {wet: 0.18}).map((c) => c.slice(0, n)), -10));
}

// UI tick (one per subnet that lights up): a short, soft glassy tick.
function tick() {
  const dur = 0.25, n = Math.round(dur * SR), rnd = mulberry32(41);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    x[i] = Math.sin(TAU * 2100 * t) * Math.exp(-t / 0.011) + 0.55 * Math.sin(TAU * 1250 * t) * Math.exp(-t / 0.028) + 0.25 * (rnd() * 2 - 1) * Math.exp(-t / 0.0018);
  }
  const y = lowpass(x, 5200);
  return fadeEdges(normalize(reverb(y, y.slice(), {wet: 0.12}).map((c) => c.slice(0, n)), -15), 0.0005, 0.05);
}

// Approval: two soft rising bell notes (D5, A5).
function approve() {
  const dur = 2.6, n = Math.round(dur * SR);
  const partials = [[1, 1, 1.5], [2.0, 0.32, 0.8], [3.01, 0.16, 0.45], [4.2, 0.07, 0.3]];
  const L = new Float32Array(n), R = new Float32Array(n);
  for (const [f0, start, pan, gain] of [[587.33, 0, -0.2, 1], [880.0, 0.11, 0.25, 0.8]]) {
    const [gl, gr] = panGains(pan);
    for (let i = Math.round(start * SR); i < n; i++) {
      const t = i / SR - start; let s = 0;
      for (const [ratio, amp, decay] of partials) s += amp * Math.sin(TAU * f0 * ratio * t) * Math.exp(-t / decay);
      s *= gain * Math.min(1, t / 0.004);
      L[i] += s * gl; R[i] += s * gr;
    }
  }
  return fadeEdges(normalize(reverb(L, R, {wet: 0.35, room: 0.86}).map((c) => c.slice(0, n)), -9), 0.002, 0.3);
}

// Block: a low thud with a falling pitch, a short filtered noise hit, and two muted low pulses (a closed gate).
function block() {
  const dur = 1.6, n = Math.round(dur * SR), rnd = mulberry32(51);
  const L = new Float32Array(n), R = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += (TAU * (40 + 70 * Math.exp(-t / 0.07))) / SR;
    let s = Math.sin(ph) * Math.exp(-t / 0.32) * 0.95;
    for (const p of [0.0, 0.2]) { const u = t - p; if (u >= 0) s += 0.35 * Math.sin(TAU * 110 * u) * Math.sin(TAU * 116.5 * u) * Math.exp(-u / 0.09); }
    L[i] = s; R[i] = s;
  }
  const noise = lowpass(Float32Array.from({length: n}, () => rnd() * 2 - 1), 1400);
  for (let i = 0; i < n; i++) { const t = i / SR; const e = Math.exp(-t / 0.035) * 0.6; L[i] += noise[i] * e; R[i] += noise[(i + 311) % n] * e; }
  return fadeEdges(normalize(reverb(L, R, {wet: 0.2, room: 0.8}).map((c) => c.slice(0, n)), -7), 0.001, 0.2);
}

// Title hit: a soft low swell into a bright shimmer, for the brand title.
function rise() {
  const dur = 2.0, n = dur * SR, r1 = mulberry32(21), r2 = mulberry32(22);
  const peak = 0.78;
  const fc = (t) => (t < peak ? 140 * Math.pow(2400 / 140, t / peak) : 2400 * Math.pow(500 / 2400, Math.min(1, (t - peak) / 0.9)));
  const nl = bandpassSweep(Float32Array.from({length: n}, () => r1() * 2 - 1), fc, 0.8);
  const nrt = bandpassSweep(Float32Array.from({length: n}, () => r2() * 2 - 1), (t) => fc(t) * 1.06, 0.8);
  const L = new Float32Array(n), R = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = t < peak ? Math.pow(smooth(0, peak, t), 1.6) : Math.exp(-(t - peak) / 0.32);
    ph += (TAU * (48 + 48 * smooth(0, 0.85, t))) / SR;
    const sub = Math.sin(ph) * 0.55 * env;
    L[i] = nl[i] * env + sub; R[i] = nrt[i] * env + sub;
  }
  return fadeEdges(normalize(reverb(L, R, {wet: 0.22}).map((c) => c.slice(0, n)), -8));
}

fs.mkdirSync(OUT, {recursive: true});
writeWav(path.join(OUT, 'bed.wav'), bed());
writeWav(path.join(OUT, 'whoosh.wav'), whoosh());
writeWav(path.join(OUT, 'tick.wav'), tick());
writeWav(path.join(OUT, 'approve.wav'), approve());
writeWav(path.join(OUT, 'block.wav'), block());
writeWav(path.join(OUT, 'rise.wav'), rise());
console.log('Wrote ' + path.relative(process.cwd(), OUT) + ' (synthesised in code, no third-party audio).');
