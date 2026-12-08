// A narrated walkthrough built from real screencast footage. Everything it shows comes from timeline.json, which a
// project's plan.mjs writes from the recorded clips (frames + marks) and the narration lengths. Nothing here is
// specific to one product: scenes are footage with a camera, highlights and captions, title cards, or a terminal.
import React from 'react';
import {AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
// DalloPay's own field, block material, button texture, tile colours and glyphs, read from the site source by kit/style.mjs.
import DP from './dp-style.json';

export type Key = {t: number; cx: number; cy: number; z: number};
export type Hi = {t0: number; t1: number; box: [number, number, number, number]; label?: string; tone?: 'ok' | 'bad' | 'link'};
export type ClipScene = {kind: 'clip'; start: number; end: number; clip: string; map: [number, number][]; camera: Key[]; highlights?: Hi[]; fade?: number};
// An icon is a settings-tile glyph ('shield') on a tile colour, or 'mark:usdc.svg' for an official coin/network mark.
export type Icon = {g?: string; m?: string; c?: keyof typeof DP.tiles};
export type Point = string | ({t: string} & Icon);
export type CardScene = {kind: 'card'; start: number; end: number; eyebrow?: string; title: string; subtitle?: string; points?: Point[]; footer?: string};
export type TermScene = {kind: 'terminal'; start: number; end: number; title: string; command: string; lines: {at: number; text: string}[]; summary?: string};
export type Scene = ClipScene | CardScene | TermScene;
export type Clip = {viewport: {width: number; height: number}; frames: [number, string][]};
export type Timeline = {
  fps: number; duration: number; layout: 'desktop' | 'phone'; brand: string; accent: string;
  clips: Record<string, Clip>; scenes: Scene[];
  captions: {start: number; end: number; eyebrow: string; title: string; tone?: 'ok' | 'bad' | 'link'; icon?: Icon}[];
  subs: {start: number; end: number; text: string}[];
  voice: {file: string; start: number}[];
  sfx: {file: string; start: number; volume: number}[];
  bed?: {file: string; volume: number};
  clipBase?: string;
};

const C = {
  haze: 'radial-gradient(ellipse 34% 96% at 106% 56%,#01001e 0,rgba(1,0,30,.82) 42%,rgba(1,0,30,0) 100%),radial-gradient(ellipse 18% 42% at 68% 40%,rgba(44,82,134,.6) 0,rgba(44,82,134,0) 100%),radial-gradient(ellipse 30% 30% at 56% 4%,rgba(40,78,128,.6) 0,rgba(40,78,128,0) 100%),radial-gradient(ellipse 34% 42% at 20% 104%,rgba(98,130,168,.55) 0,rgba(98,130,168,0) 100%),radial-gradient(ellipse 44% 62% at 26% 44%,rgba(38,70,112,.92) 0,rgba(38,70,112,0) 100%),linear-gradient(96deg,#072645 0,#0b2d56 26%,#0a2950 46%,#061c42 62%,#02102d 78%,#01001e 100%)',
  glass: DP.block,
  line: DP.line, ivory: '#f4f1e8', ink: '#0b1830', text: '#eef3ff', muted: '#9fb3d1', link: '#9cc5ff', ok: '#34d399', bad: '#f87171', warn: '#fbbf24',
};
const FONT = "'Pretendard', 'Segoe UI', system-ui, sans-serif";
const MONO = "'Cascadia Mono', 'Consolas', ui-monospace, monospace";
const tone = (t?: string) => (t === 'ok' ? C.ok : t === 'bad' ? C.bad : C.link);
const surface = (r: number): React.CSSProperties => ({background: DP.block, border: `1px solid ${DP.line}`, borderRadius: r, boxShadow: `${DP.edge}, ${DP.drop}`});
const toneTile = (t?: string): keyof typeof DP.tiles => (t === 'bad' ? 'magenta' : t === 'ok' ? 'cyan' : 'indigo');

// A settings-style tile: one colour, a white glyph; or an official mark on an ivory disc.
const Tile: React.FC<{icon: Icon; size: number; fallback?: keyof typeof DP.tiles}> = ({icon, size, fallback = 'indigo'}) => {
  if (icon.m) return (
    <div style={{width: size, height: size, borderRadius: size / 2, background: C.ivory, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', boxShadow: DP.edge}}>
      <Img src={staticFile(`marks/${icon.m}`)} style={{width: size * 0.74, height: size * 0.74, objectFit: 'contain'}} />
    </div>);
  const glyph = (DP.glyphs as Record<string, string>)[icon.g ?? 'checkDisc'] ?? '';
  return (
    <div style={{width: size, height: size, borderRadius: size * 0.23, background: DP.tiles[icon.c ?? fallback], display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', boxShadow: DP.edge, color: '#fff'}}>
      <div style={{width: size * 0.63, height: size * 0.63, display: 'flex'}} dangerouslySetInnerHTML={{__html: glyph.replace('<svg ', '<svg width="100%" height="100%" ')}} />
    </div>);
};

const smooth = (k: number) => k * k * (3 - 2 * k);
function lerpMap(map: [number, number][], t: number) {
  if (t <= map[0][0]) return map[0][1];
  for (let i = 1; i < map.length; i++) {
    const [a, sa] = map[i - 1], [b, sb] = map[i];
    if (t <= b) return sa + ((t - a) / (b - a)) * (sb - sa);
  }
  return map[map.length - 1][1];
}
function rateAt(map: [number, number][], t: number) {
  for (let i = 1; i < map.length; i++) if (t <= map[i][0]) return (map[i][1] - map[i - 1][1]) / Math.max(1e-6, map[i][0] - map[i - 1][0]);
  return 1;
}
function cameraAt(keys: Key[], t: number): Key {
  if (t <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) { const k = smooth((t - a.t) / Math.max(1e-6, b.t - a.t)); return {t, cx: a.cx + (b.cx - a.cx) * k, cy: a.cy + (b.cy - a.cy) * k, z: a.z + (b.z - a.z) * k}; }
  }
  return keys[keys.length - 1];
}
function frameAt(frames: [number, string][], s: number) {
  let lo = 0, hi = frames.length - 1;
  if (s <= frames[0][0]) return frames[0][1];
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid][0] <= s) lo = mid; else hi = mid - 1; }
  return frames[lo][1];
}

const Background: React.FC = () => (
  <AbsoluteFill style={{background: DP.field}} />
);

// The footage, with the camera (centre in clip CSS px, zoom relative to fitting the box) and highlights.
const Footage: React.FC<{tl: Timeline; s: ClipScene; t: number; box: {x: number; y: number; w: number; h: number; r: number}}> = ({tl, s, t, box}) => {
  const clip = tl.clips[s.clip];
  const vw = clip.viewport.width, vh = clip.viewport.height;
  const fit = Math.min(box.w / vw, box.h / vh);
  const cam = cameraAt(s.camera, t);
  const scale = fit * cam.z;
  // keep the page filling the box
  const halfW = box.w / 2 / scale, halfH = box.h / 2 / scale;
  const cx = Math.min(Math.max(cam.cx, halfW), vw - halfW) || vw / 2;
  const cy = Math.min(Math.max(cam.cy, halfH), vh - halfH) || vh / 2;
  const src = lerpMap(s.map, t);
  const file = frameAt(clip.frames, src);
  const tx = box.w / 2 - cx * scale, ty = box.h / 2 - cy * scale;
  return (
    <div style={{position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, overflow: 'hidden', borderRadius: box.r, background: '#050b18'}}>
      <Img maxRetries={6} src={tl.clipBase ? `${tl.clipBase}/${s.clip}/${file}` : staticFile(`clips/${s.clip}/${file}`)} style={{position: 'absolute', left: 0, top: 0, width: vw, height: vh, transformOrigin: '0 0', transform: `translate(${tx}px,${ty}px) scale(${scale})`}} />
      {(s.highlights ?? []).map((h, i) => {
        const fadeIn = interpolate(t, [h.t0, h.t0 + 0.35], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
        const fadeOut = interpolate(t, [h.t1 - 0.35, h.t1], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
        const o = Math.min(fadeIn, fadeOut);
        if (o <= 0) return null;
        const pad = 8;
        const [x, y, w, hh] = h.box;
        const col = tone(h.tone);
        const grow = 1 + 0.04 * (1 - fadeIn);
        return (
          <div key={i} style={{position: 'absolute', left: tx + (x - pad) * scale, top: ty + (y - pad) * scale, width: (w + pad * 2) * scale, height: (hh + pad * 2) * scale, borderRadius: 16,
            border: `3px solid ${col}`, boxShadow: `0 0 0 9999px rgba(2,8,22,${0.42 * o}), 0 0 28px ${col}88, inset 0 0 18px ${col}33`, opacity: o, transform: `scale(${grow})`}}>
            {h.label ? <div style={{position: 'absolute', left: Math.max(-3, 20 - (tx + (x - pad) * scale)), ...((box.w > 1000 ? box.y + ty + (y - pad) * scale < 250 : ty + (y - pad) * scale < 64) ? {bottom: -46} : {top: -46}), padding: '7px 16px', borderRadius: 999, background: h.tone ? col : C.ivory, color: h.tone ? '#06142c' : C.ink, font: `700 20px ${FONT}`, whiteSpace: 'nowrap', boxShadow: DP.edge}}>{h.label}</div> : null}
          </div>
        );
      })}
    </div>
  );
};

const SpeedBadge: React.FC<{rate: number; x: number; y: number}> = ({rate, x, y}) =>
  rate > 1.3 ? (
    <div style={{position: 'absolute', left: x, top: y, padding: '8px 16px', ...surface(999), color: C.text, font: `650 22px ${FONT}`, display: 'flex', gap: 8, alignItems: 'center'}}>
      <span style={{color: C.warn}}>▶▶</span> {rate >= 9.5 ? Math.round(rate) : rate.toFixed(1).replace(/\.0$/, '')}× real time
    </div>
  ) : null;

const Card: React.FC<{s: CardScene; t: number; brand: string}> = ({s, t, brand}) => {
  const a = interpolate(t, [0, 0.6], [0, 1], {extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', fontFamily: FONT, color: C.text}}>
      <div style={{width: 1320, padding: '60px 72px', ...surface(32), opacity: a, transform: `translateY(${(1 - a) * 26}px)`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 18, marginBottom: 30}}>
          <Img src={staticFile('brand/dallopay-icon.svg')} style={{width: 60, height: 60, borderRadius: 14}} />
          <div style={{font: `700 30px ${FONT}`, letterSpacing: '-.02em'}}>{brand}</div>
          {s.eyebrow ? <div style={{marginLeft: 'auto', padding: '9px 20px', borderRadius: 999, background: C.ivory, color: C.ink, font: `700 22px ${FONT}`}}>{s.eyebrow}</div> : null}
        </div>
        <div style={{font: `760 76px/1.05 ${FONT}`, letterSpacing: '-.035em'}}>{s.title}</div>
        {s.subtitle ? <div style={{marginTop: 22, font: `500 34px/1.35 ${FONT}`, color: C.muted}}>{s.subtitle}</div> : null}
        {s.points ? (
          <div style={{marginTop: 34, display: 'grid', gridTemplateColumns: `repeat(${s.points.length > 4 ? 3 : s.points.length}, 1fr)`, gap: 16}}>
            {s.points.map((p, i) => {
              const b = interpolate(t, [0.5 + i * 0.18, 0.9 + i * 0.18], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
              const pt = typeof p === 'string' ? {t: p} : p;
              return <div key={i} style={{padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 16, ...surface(18), font: `650 27px/1.25 ${FONT}`, opacity: b, transform: `translateY(${(1 - b) * 14}px)`}}>
                {pt.g || pt.m ? <Tile icon={pt} size={46} fallback={(['indigo', 'violet', 'cyan', 'magenta'] as const)[i % 4]} /> : null}<span>{pt.t}</span></div>;
            })}
          </div>
        ) : null}
        {s.footer ? <div style={{marginTop: 30, font: `500 26px ${MONO}`, color: C.link}}>{s.footer}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

const Terminal: React.FC<{s: TermScene; t: number}> = ({s, t}) => {
  const a = interpolate(t, [0, 0.5], [0, 1], {extrapolateRight: 'clamp'});
  const shown = s.lines.filter((l) => l.at <= t);
  const typed = Math.min(s.command.length, Math.floor(Math.max(0, t - 0.4) * 40));
  const rows = 17;
  const tail = shown.slice(-rows);
  const doneAt = s.lines.length ? s.lines[s.lines.length - 1].at : 0;
  const sum = interpolate(t, [doneAt + 0.2, doneAt + 0.7], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', fontFamily: FONT}}>
      <div style={{width: 1560, height: 860, ...surface(24), background: `linear-gradient(rgba(2,8,20,.62),rgba(2,8,20,.62)),${DP.block}`, overflow: 'hidden', opacity: a, transform: `scale(${0.97 + 0.03 * a})`}}>
        <div style={{height: 58, display: 'flex', alignItems: 'center', gap: 10, padding: '0 22px', background: 'rgba(214,228,255,.06)', borderBottom: `1px solid ${C.line}`}}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => <div key={c} style={{width: 15, height: 15, borderRadius: 8, background: c}} />)}
          <div style={{marginLeft: 18, color: C.muted, font: `600 22px ${FONT}`}}>{s.title}</div>
        </div>
        <div style={{padding: '24px 34px', font: `500 24px/1.62 ${MONO}`, color: '#d6e2f7'}}>
          <div><span style={{color: C.ok}}>$</span> {s.command.slice(0, typed)}{typed < s.command.length ? <span style={{opacity: Math.floor(t * 3) % 2 ? 1 : 0}}>▍</span> : null}</div>
          {tail.map((l, i) => {
            const pass = l.text.startsWith('✓'), fail = l.text.startsWith('✗');
            return <div key={i} style={{whiteSpace: 'pre', overflow: 'hidden', textOverflow: 'ellipsis', color: pass ? '#c9f7e2' : fail ? C.bad : l.text.startsWith('!') ? C.warn : '#c3d2ea'}}>
              {pass ? <span style={{color: C.ok}}>✓</span> : fail ? <span>✗</span> : null}{pass || fail ? l.text.slice(1) : l.text}
            </div>;
          })}
        </div>
      </div>
      {s.summary ? <div style={{position: 'absolute', bottom: 150, display: 'flex', alignItems: 'center', gap: 14, padding: '12px 30px 12px 14px', borderRadius: 999, background: C.ivory, color: C.ink, font: `760 32px ${FONT}`, boxShadow: DP.edge, opacity: sum, transform: `scale(${0.9 + 0.1 * sum})`}}><Tile icon={{g: 'checkDisc', c: 'cyan'}} size={46} />{s.summary}</div> : null}
    </AbsoluteFill>
  );
};

const PhoneFrame: React.FC<{children: React.ReactNode; x: number; y: number; w: number; h: number}> = ({children, x, y, w, h}) => (
  <div style={{position: 'absolute', left: x - 16, top: y - 16, width: w + 32, height: h + 32, borderRadius: 64, background: 'linear-gradient(160deg,#2a3550,#0b1222 40%,#1b2438)', boxShadow: '0 50px 120px -30px rgba(0,0,0,.85), inset 0 0 0 2px rgba(255,255,255,.08)'}}>
    <div style={{position: 'absolute', left: 16, top: 16, width: w, height: h, borderRadius: 50, overflow: 'hidden'}}>{children}</div>
    <div style={{position: 'absolute', left: (w + 32) / 2 - 60, top: 26, width: 120, height: 30, borderRadius: 20, background: '#000', opacity: 0.92}} />
  </div>
);

export const Walk: React.FC<{tl: Timeline}> = ({tl}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const T = frame / fps;
  const scene = tl.scenes.find((s) => T >= s.start && T < s.end) ?? tl.scenes[tl.scenes.length - 1];
  const prev = tl.scenes[tl.scenes.indexOf(scene) - 1];
  const t = T - scene.start;
  const phone = tl.layout === 'phone';
  const desktopBox = {x: 0, y: 0, w: 1920, h: 1080, r: 0};
  const phoneBox = {x: 300, y: 70, w: 433, h: 937, r: 0};
  const renderScene = (s: Scene, lt: number) => {
    if (s.kind === 'card') return <Card s={s} t={lt} brand={tl.brand} />;
    if (s.kind === 'terminal') return <Terminal s={s} t={lt} />;
    const fp = <Footage tl={tl} s={s} t={lt} box={phone ? phoneBox : desktopBox} />;
    return phone ? <PhoneFrame x={phoneBox.x} y={phoneBox.y} w={phoneBox.w} h={phoneBox.h}>{<Footage tl={tl} s={s} t={lt} box={{x: 0, y: 0, w: phoneBox.w, h: phoneBox.h, r: 0}} />}</PhoneFrame> : fp;
  };
  const fadeLen = 0.45;
  const fadeIn = interpolate(t, [0, fadeLen], [0, 1], {extrapolateRight: 'clamp'});
  const cap = tl.captions.find((c) => T >= c.start && T < c.end);
  const sub = tl.subs.find((c) => T >= c.start && T < c.end);
  const capA = cap ? Math.min(interpolate(T, [cap.start, cap.start + 0.4], [0, 1], {extrapolateRight: 'clamp'}), interpolate(T, [cap.end - 0.3, cap.end], [1, 0], {extrapolateLeft: 'clamp'})) : 0;
  const rate = scene.kind === 'clip' ? rateAt(scene.map, t) : 1;
  // In the phone layout the subtitles sit beside the phone; over a card or the terminal they go to the centre.
  const side = phone && scene.kind === 'clip';
  return (
    <AbsoluteFill style={{fontFamily: FONT}}>
      <Background />
      {prev && fadeIn < 1 ? <AbsoluteFill style={{opacity: 1 - fadeIn}}>{renderScene(prev, prev.end - prev.start - 0.001)}</AbsoluteFill> : null}
      <AbsoluteFill style={{opacity: fadeIn}}>{renderScene(scene, t)}</AbsoluteFill>
      {scene.kind === 'clip' ? <SpeedBadge rate={rate} x={phone ? 820 : 1600} y={phone ? 980 : 40} /> : null}
      {cap ? (
        phone ? (
          <div style={{position: 'absolute', left: 860, top: 300, width: 900, opacity: capA, transform: `translateX(${(1 - capA) * 30}px)`}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 18}}>
              <Tile icon={cap.icon ?? {g: 'checkDisc'}} size={64} fallback={toneTile(cap.tone)} />
              <div style={{color: tone(cap.tone), font: `700 30px ${FONT}`, letterSpacing: '.01em'}}>{cap.eyebrow}</div>
            </div>
            <div style={{marginTop: 28, color: C.text, font: `760 80px/1.06 ${FONT}`, letterSpacing: '-.035em'}}>{cap.title}</div>
          </div>
        ) : (
          <div style={{position: 'absolute', left: 56, top: 48, maxWidth: 980, display: 'flex', alignItems: 'center', gap: 20, padding: '16px 30px 16px 18px', ...surface(24), opacity: capA, transform: `translateY(${(1 - capA) * -14}px)`}}>
            <Tile icon={cap.icon ?? {g: 'checkDisc'}} size={62} fallback={toneTile(cap.tone)} />
            <div>
              <div style={{color: tone(cap.tone), font: `700 21px ${FONT}`, letterSpacing: '.05em', textTransform: 'uppercase'}}>{cap.eyebrow}</div>
              <div style={{marginTop: 4, color: C.text, font: `740 40px/1.15 ${FONT}`, letterSpacing: '-.02em'}}>{cap.title}</div>
            </div>
          </div>
        )
      ) : null}
      {sub ? (
        <div style={{position: 'absolute', left: side ? 860 : 0, right: side ? 100 : 0, bottom: side ? 150 : 46, display: 'flex', justifyContent: side ? 'flex-start' : 'center'}}>
          <div style={{maxWidth: side ? 900 : 1500, padding: '12px 26px', ...surface(16), background: `linear-gradient(rgba(2,8,20,.55),rgba(2,8,20,.55)),${DP.block}`, color: '#f3f6ff', font: `560 ${phone ? 30 : 32}px/1.35 ${FONT}`, textAlign: side ? 'left' : 'center'}}>{sub.text}</div>
        </div>
      ) : null}
      {tl.voice.map((v, i) => <Sequence key={`v${i}`} from={Math.round(v.start * fps)}><Audio src={staticFile(v.file)} volume={1} /></Sequence>)}
      {tl.sfx.map((v, i) => <Sequence key={`s${i}`} from={Math.round(v.start * fps)}><Audio src={staticFile(v.file)} volume={v.volume} /></Sequence>)}
      {tl.bed ? <Audio src={staticFile(tl.bed.file)} volume={tl.bed.volume} /> : null}
    </AbsoluteFill>
  );
};
