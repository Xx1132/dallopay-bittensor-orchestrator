// Scene times, narration cues and the live-run events the film is synced to.
// marks.json comes from scripts/footage.mjs (the real runs); narration.json from scripts/narration.py.
import marksJson from '../public/footage/marks.json';
import narrationJson from '../public/audio/narration.json';

export const FPS = 60;
export const sec = (s: number) => Math.round(s * FPS);

export const SCENES = {
  hook: {from: 0, to: 8},
  approve: {from: 8, to: 26},
  block: {from: 26, to: 42},
  arch: {from: 42, to: 56},
  outro: {from: 56, to: 65},
};
export const TOTAL = sec(SCENES.outro.to);

type Mark = {k: string; at: number; mode?: string; v?: string; meta?: string};
type Clip = {length: number; frames: number; marks: Mark[]};
const marks = marksJson as unknown as {approve: Clip; block: Clip};

const clipInfo = (c: Clip) => {
  const find = (k: string) => c.marks.find((m) => m.k === k);
  const decision = find('decision');
  const ms = Number(decision?.meta?.match(/(\d+) ms/)?.[1] ?? NaN);
  const risk = decision?.meta?.match(/composite risk ([\d.]+)/)?.[1] ?? '';
  const live = decision?.meta?.match(/live subnet stages (\d+)\/(\d+)/)?.slice(1).join(' of ') ?? '';
  const stages = c.marks.filter((m) => m.k.startsWith('stage:')).map((m) => ({id: m.k.slice(6), mode: m.mode ?? '', at: m.at}));
  return {length: c.length, frames: c.frames, at: (k: string) => find(k)?.at ?? 0, decisionAt: decision?.at ?? 0, ms, risk, live, stages};
};
export const APPROVE_RUN = clipInfo(marks.approve);
export const BLOCK_RUN = clipInfo(marks.block);

const narration = narrationJson as {lines: Record<string, string>; lengths: Record<string, number>};
const CUES: [string, number][] = [['n1', 0.5], ['n2', 5.2], ['n3', 8.6], ['n4', 26.5], ['n5', 42.5], ['n6', 56.6]];
export const VOICE = CUES.map(([id, at]) => ({id, at, length: narration.lengths[id], text: narration.lines[id]}));

// Captions: each line split into sentences, timed by its share of the characters.
export const CAPTIONS = VOICE.flatMap((v) => {
  const parts = v.text.match(/[^.?!]+[.?!]+/g)?.map((s) => s.trim()) ?? [v.text];
  const total = parts.reduce((s, p) => s + p.length, 0);
  let t = v.at;
  return parts.map((p) => {
    const d = (p.length / total) * v.length;
    const cue = {text: p, from: t, to: t + d};
    t += d;
    return cue;
  });
});
