// Scene times, narration cues and the live-run data the film is synced to.
// marks.json comes from scripts/footage.mjs (the real runs, the live Finney metagraph, the proof records);
// narration.json from scripts/narration.py; verify.txt is a real run of scripts/verify.mjs against the deployed Worker.
import marksJson from '../public/footage/marks.json';
import narrationJson from '../public/audio/narration.json';

export const FPS = 60;
export const sec = (s: number) => Math.round(s * FPS);

export const SCENES = {
  hook: {from: 0, to: 8},
  metagraph: {from: 8, to: 23},
  approve: {from: 23, to: 41},
  attack: {from: 41, to: 60},
  anchor: {from: 60, to: 71},
  outro: {from: 71, to: 79},
};
export const TOTAL = sec(SCENES.outro.to);

type Rect = {x: number; y: number; w: number; h: number};
type Mark = {k: string; at: number; mode?: string; v?: string; meta?: string; rect?: Rect};
export type Vote = {stage: string; netuid: number; subnet: string; vote: string; mode: string; stakeWeight: number; evidence: number; effective: number};
export type Consensus = {quorum: number; votes: Vote[]; approveShare: number; reviewShare: number; vetoShare: number; block: number; decision: string; reason: string};
type Freeze = {stage: string; netuid: number; subnet: string; stakeWeight: number; reason: string; atMs: number};
type Clip = {length: number; frames: number; marks: Mark[]; data: {report: null | {decision: string; durationMs: number; consensus: Consensus; reportHash: string; synapses: number; hotkey: string};
  replay: {freeze: Freeze; decision: string; consensus: Consensus; reportHash: string}[]}};
export type Subnet = {taoStake: number; uids: number; validators: number; filteredValidators: {inactive: number; noStake: number; stale: number}; stakeWeightedVtrust: number; minersWithIncentive: number};
type Proof = {memo: string; txHash: string | null; to: string; reportHash: string | null; bundleHash: string | null; attacks: string[]; vetoes: string[] | null};
const marks = marksJson as unknown as {approve: Clip; attack: Clip; metagraph: {block: number; blockHash: string; weights: Record<string, number>; subnets: Record<string, Subnet>}; proofs: {settle: Proof; block: Proof}};

const clipInfo = (c: Clip) => {
  const find = (k: string) => c.marks.find((m) => m.k === k);
  return {length: c.length, frames: c.frames, at: (k: string) => find(k)?.at ?? 0, data: c.data};
};
export const APPROVE_RUN = clipInfo(marks.approve);
export const ATTACK_RUN = clipInfo(marks.attack);
export const METAGRAPH = marks.metagraph;
export const PROOFS = marks.proofs;

const narration = narrationJson as {lines: Record<string, string>; lengths: Record<string, number>};
const CUES: [string, number][] = [['n1', 0.5], ['n2', 5.0], ['n3', 8.6], ['n4', 23.5], ['n5', 41.6], ['n6', 60.5], ['n7', 71.6]];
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
