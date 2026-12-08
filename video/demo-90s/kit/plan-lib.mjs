// Helpers for a project's plan.mjs: read recorded clips and narration, turn boxes into camera keys, build subtitles,
// and write public/timeline.json for the Walk composition.
import fs from 'node:fs';
import path from 'node:path';

// Recorded clips live in <project>/clips (served to the renderer by frame-server.mjs), or in public/clips.
export const clipsDir = (pub) => (fs.existsSync(path.join(pub, '..', 'clips')) ? path.join(pub, '..', 'clips') : path.join(pub, 'clips'));
export const load = (pub) => {
  const clips = {};
  const clip = (name) => {
    if (!clips[name]) clips[name] = JSON.parse(fs.readFileSync(path.join(clipsDir(pub), `${name}.json`), 'utf8'));
    return clips[name];
  };
  const narration = JSON.parse(fs.readFileSync(path.join(pub, 'audio', 'narration.json'), 'utf8'));
  return { clip, clips, narration, voice: (id) => narration.find((n) => n.id === id) };
};

// Source time of a mark (first match).
export const at = (c, k) => { const m = c.marks.find((x) => x.k === k); if (!m) throw Error(`no mark ${k} in ${c.name}`); return m.at; };
export const boxOf = (c, k) => { const m = c.marks.find((x) => x.k === k); if (!m?.box) throw Error(`no box ${k} in ${c.name}`); return m.box; };

// Camera key that frames a box (CSS px of the clip viewport), with margin, capped zoom.
export const frame = (c, t, box, { margin = 1.25, max = 1.9, min = 1 } = {}) => {
  const [x, y, w, h] = box; const { width: vw, height: vh } = c.viewport;
  const z = Math.max(min, Math.min(max, vw / (w * margin), vh / (h * margin)));
  return { t, cx: x + w / 2, cy: y + h / 2, z: +z.toFixed(3) };
};
export const full = (c, t) => ({ t, cx: c.viewport.width / 2, cy: c.viewport.height / 2, z: 1 });

// Output time of a source time inside a scene's time map (inverse of the piecewise-linear map).
export const outOf = (map, s) => {
  for (let i = 1; i < map.length; i++) {
    const [a, sa] = map[i - 1], [b, sb] = map[i];
    if (s <= sb) return a + ((s - sa) / Math.max(1e-6, sb - sa)) * (b - a);
  }
  return map[map.length - 1][0];
};

// Subtitle chunks from the word timings: split at sentence ends, at commas once a chunk has 4+ words, or at 9 words.
export function subtitles(line, start) {
  const text = line.text; let pos = 0; const toks = [];
  for (const w of line.words) {
    const i = text.indexOf(w.w, pos);
    if (i < 0) { toks.push({ ...w, s: w.w }); continue; }
    let j = i + w.w.length; while (j < text.length && /[.,!?;:'’")\]]/.test(text[j])) j++;
    toks.push({ ...w, s: text.slice(i, j) }); pos = j;
  }
  const chunks = []; let cur = [];
  const flush = () => { if (cur.length) { chunks.push(cur); cur = []; } };
  for (const tk of toks) {
    cur.push(tk);
    const end = /[.!?]$/.test(tk.s), comma = /[,;:]$/.test(tk.s);
    const weak = /^(a|an|the|to|of|with|and|in|its|on|for|from|by|is|it|over|at|as|or)$/i.test(tk.s);
    if (end || (comma && cur.length >= 4) || (cur.length >= 9 && !weak) || cur.length >= 12) flush();
  }
  flush();
  return chunks.map((ch, i) => {
    const s = start + ch[0].at; const last = ch[ch.length - 1];
    const next = chunks[i + 1] ? start + chunks[i + 1][0].at : Infinity;
    return { start: +s.toFixed(3), end: +Math.min(start + last.at + last.d + 0.35, next).toFixed(3), text: ch.map((t) => t.s).join(' ') };
  });
}

export function write(pub, tl) {
  // Only the frames each scene can reach are listed, so the props stay small.
  const used = {};
  for (const s of tl.scenes) if (s.kind === 'clip') {
    const src = s.map.map((m) => m[1]); const lo = Math.min(...src) - 0.5, hi = Math.max(...src) + 0.5;
    (used[s.clip] ??= []).push([lo, hi]);
  }
  tl.clips = {};
  for (const [name, ranges] of Object.entries(used)) {
    const c = JSON.parse(fs.readFileSync(path.join(clipsDir(pub), `${name}.json`), 'utf8'));
    const keep = c.frames.filter(([t], i) => ranges.some(([a, b]) => t >= a && t <= b) || (c.frames[i + 1] && ranges.some(([a]) => c.frames[i + 1][0] > a && t < a)));
    tl.clips[name] = { viewport: c.viewport, frames: keep.length ? keep : [c.frames[0]] };
  }
  if (clipsDir(pub) !== path.join(pub, 'clips')) tl.clipBase = `http://127.0.0.1:${tl.framePort ?? 8731}`;
  fs.writeFileSync(path.join(pub, 'timeline.json'), JSON.stringify(tl));
  fs.writeFileSync(path.join(pub, '..', 'props.json'), JSON.stringify({ tl }));
  const n = Object.values(tl.clips).reduce((s, c) => s + c.frames.length, 0);
  console.log(`timeline: ${tl.duration} s, ${tl.scenes.length} scenes, ${n} frames referenced, ${tl.subs.length} subtitles`);
}
