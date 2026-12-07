// raw.json (wall-clock frames, scenes, waits) → frames.txt (concat list with per-frame durations) + audio offsets, then ffmpeg.
// node build.mjs <ffmpeg.exe> <out.mp4>
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [, , FFMPEG, OUT] = process.argv;
const raw = JSON.parse(readFileSync('raw.json', 'utf8'));
const { T0, END, frames, markers, fast, durations } = raw;
const PAD = 0.55;

// Fast-forward factor per wait, chosen per scene so the scene still fits its narration.
const sceneOf = (t) => markers.find((m) => t >= m.t && t <= m.end);
const factor = new Map();
for (const m of markers) {
  const waits = fast.filter(([a]) => sceneOf(a) === m);
  if (!waits.length) continue;
  const L = m.end - m.t; const F = waits.reduce((s, [a, b]) => s + (b - a), 0); const N = durations[m.id] + PAD;
  const f = Math.min(0.6, Math.max(0.25, (N - (L - F)) / F));
  for (const w of waits) factor.set(w, f);
}
const compressedBefore = (t) => fast.reduce((s, w) => s + Math.max(0, Math.min(t, w[1]) - w[0]) * (1 - factor.get(w)), 0);
const base = (t) => (t - T0) - compressedBefore(t);
// Hold the last frame of a scene where the narration is longer than the (compressed) scene.
const holds = markers.map((m) => ({ at: m.end, hold: Math.max(0, durations[m.id] + PAD - (base(m.end) - base(m.t))) }));
const v = (t) => base(t) + holds.filter((h) => h.at <= t).reduce((s, h) => s + h.hold, 0);

let list = '';
const clip = (t) => Math.max(T0, t);
frames.forEach((f, i) => {
  const next = i + 1 < frames.length ? frames[i + 1].t : END;
  list += `file 'frames/${f.name}'\nduration ${Math.max(0.001, v(clip(next)) - v(clip(f.t))).toFixed(4)}\n`;
});
// Hold the outro card a little longer, and repeat the last entry so the concat demuxer keeps its duration.
const TAIL = 1.5; const total = v(END) + TAIL;
const last = frames[frames.length - 1].name;
list += `file 'frames/${last}'\nduration ${TAIL}\nfile 'frames/${last}'\n`;
writeFileSync('frames.txt', list);
const offsets = markers.map((m) => ({ id: m.id, at: v(m.t) }));
console.log(`video ${total.toFixed(1)} s; waits x${[...factor.values()].map((f) => (1 / f).toFixed(1)).join(', x')}; scenes`, offsets.map((o) => `${o.id}@${o.at.toFixed(1)}`).join(' '));

const args = ['-y', '-f', 'concat', '-safe', '0', '-i', 'frames.txt'];
offsets.forEach((o) => args.push('-i', `${o.id}.mp3`));
const delays = offsets.map((o, i) => `[${i + 1}:a]adelay=${Math.round((o.at + 0.15) * 1000)}|${Math.round((o.at + 0.15) * 1000)}[a${i}]`).join(';');
args.push('-filter_complex', `${delays};${offsets.map((_, i) => `[a${i}]`).join('')}amix=inputs=${offsets.length}:normalize=0:duration=longest[aout]`,
  '-map', '0:v', '-map', '[aout]', '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-t', total.toFixed(3), '-movflags', '+faststart', OUT);
execFileSync(FFMPEG, args, { stdio: ['ignore', 'ignore', 'inherit'] });
console.log('wrote', OUT);
