// DalloPay × 6 Bittensor subnets: a 65 s, 1920×1080, 60 fps film.
// The look is dallopay.com's own: the field texture (haze, rules, grain, floor), glass blocks, Pretendard,
// the action blue and the status colours (src/tokens.json, copied from the site's design tokens).
// The two app shots are real runs of the orchestrator (public/footage), framed by a camera that moves in the film.
import React from 'react';
import {AbsoluteFill, Audio, Easing, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont} from '@remotion/fonts';
import T from './tokens.json';
import {APPROVE_RUN, BLOCK_RUN, CAPTIONS, FPS, SCENES, VOICE, sec} from './timeline';

loadFont({family: 'Pretendard', url: staticFile('fonts/pretendard-variable-1.3.9.woff2'), weight: '100 900', format: 'woff2'}).catch(() => {});
const FONT = 'Pretendard, "Segoe UI", sans-serif';
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const INOUT = Easing.bezier(0.65, 0, 0.35, 1);
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ramp = (f: number, a: number, b: number, e = EASE) => interpolate(f, [a, b], [0, 1], {...clamp, easing: e});
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

// ---------- Brand surfaces ----------

/** dallopay.com's field, with the grain re-seeded every two frames and three slow liquid glows. */
const Field: React.FC<{danger?: number}> = ({danger = 0}) => {
  const f = useCurrentFrame();
  const g = Math.floor(f / 2);
  const blob = (x: number, y: number, size: number, color: string, sp: number, ph: number) => (
    <div style={{position: 'absolute', left: x + Math.sin(f / sp + ph) * 120, top: y + Math.cos(f / (sp * 1.3) + ph) * 80, width: size, height: size,
      borderRadius: '50%', background: `radial-gradient(circle, ${color} 0%, rgba(0,0,0,0) 62%)`, filter: 'blur(30px)', mixBlendMode: 'screen'}} />
  );
  return (
    <AbsoluteFill style={{background: T.solid, overflow: 'hidden'}}>
      <AbsoluteFill style={{background: T.haze}} />
      {blob(-260, 80, 1100, 'rgba(37,99,235,.30)', 210, 0)}
      {blob(980, -380, 1000, 'rgba(156,197,255,.16)', 260, 2)}
      {blob(620, 560, 900, 'rgba(70,90,220,.18)', 180, 4)}
      <AbsoluteFill style={{background: 'radial-gradient(ellipse 70% 70% at 50% 50%, rgba(248,113,113,.0) 0%, rgba(248,113,113,.38) 100%)', opacity: danger}} />
      <AbsoluteFill style={{background: T.rules}} />
      <AbsoluteFill style={{backgroundImage: T.grain, backgroundSize: `${T.grainTile} ${T.grainTile}`, backgroundPosition: `${(g * 37) % 200}px ${(g * 53) % 200}px`}} />
      <AbsoluteFill style={{background: T.floor}} />
    </AbsoluteFill>
  );
};

/** A glass block with a slowly turning glow border. tone: 'blue' | 'green' | 'red'. */
const Glass: React.FC<{style?: React.CSSProperties; radius?: number; tone?: number[]; glow?: number; children?: React.ReactNode; pad?: number}> = ({style, radius = 26, tone = [37, 99, 235], glow = 1, children, pad = 0}) => {
  const f = useCurrentFrame();
  const [r, g, b] = tone;
  return (
    <div style={{position: 'absolute', borderRadius: radius, padding: 1.5,
      background: `conic-gradient(from ${(f * 1.1) % 360}deg, rgba(${r},${g},${b},${0.95 * glow}), rgba(214,228,255,.10) 25%, rgba(${r},${g},${b},${0.55 * glow}) 50%, rgba(214,228,255,.08) 75%, rgba(${r},${g},${b},${0.95 * glow}))`,
      boxShadow: `0 0 ${46 * glow}px rgba(${r},${g},${b},${0.32 * glow}), ${T.sheetDrop}`, ...style}}>
      <div style={{width: '100%', height: '100%', borderRadius: radius - 1.5, background: T.block, boxShadow: T.edge, backdropFilter: 'blur(18px)',
        overflow: 'hidden', padding: pad, boxSizing: 'border-box', position: 'relative'}}>{children}</div>
    </div>
  );
};

const Pill: React.FC<{children: React.ReactNode; color?: string; style?: React.CSSProperties; dot?: string}> = ({children, color = '#eaf1fb', style, dot}) => {
  const f = useCurrentFrame();
  return (
    <div style={{display: 'inline-flex', alignItems: 'center', gap: 12, padding: '10px 20px', borderRadius: 999, background: 'rgba(214,228,255,.09)',
      border: `1px solid ${T.line}`, boxShadow: T.edge, color, font: `600 22px ${FONT}`, letterSpacing: '-.005em', whiteSpace: 'nowrap', ...style}}>
      {dot ? <span style={{width: 10, height: 10, borderRadius: 5, background: dot, boxShadow: `0 0 12px ${dot}`, opacity: 0.55 + 0.45 * Math.abs(Math.sin(f / 18))}} /> : null}
      {children}
    </div>
  );
};

// ---------- Scene 1: hook and brand title ----------

const Word: React.FC<{at: number; children: React.ReactNode; out: number; style?: React.CSSProperties}> = ({at, children, out, style}) => {
  const f = useCurrentFrame();
  const k = ramp(f, at, at + 22); const o = ramp(f, out, out + 18, INOUT);
  return <span style={{display: 'inline-block', opacity: k * (1 - o), transform: `translateY(${(1 - k) * 46 - o * 40}px)`, filter: `blur(${(1 - k) * 14 + o * 10}px)`, marginRight: '0.26em', ...style}}>{children}</span>;
};

const SUBNETS = [
  {id: 'A', sn: 'SN64', name: 'Chutes', role: 'invoice'},
  {id: 'B', sn: 'SN60', name: 'Bitsec', role: 'contract & memo'},
  {id: 'C', sn: 'SN50', name: 'Synth', role: 'market risk'},
  {id: 'D', sn: 'SN34', name: 'BitMind', role: 'receipt forensics'},
  {id: 'E', sn: 'SN22', name: 'Desearch', role: 'reputation'},
  {id: 'F', sn: 'SN6', name: 'Numinous', role: 'impersonation'},
];

const Hook: React.FC = () => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  const out = sec(4.75);
  const titleIn = spring({frame: f - sec(5.05), fps, config: {damping: 16, mass: 0.9}});
  const bad = ramp(f, sec(2.6), sec(3.4));
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 150, top: 300, width: 1620, font: `760 108px/1.04 ${FONT}`, letterSpacing: '-.035em', color: '#f3f7ff'}}>
        <div><Word at={sec(0.35)} out={out}>AI agents</Word><Word at={sec(0.75)} out={out}>can spend</Word><Word at={sec(1.15)} out={out} style={{color: T.link}}>money.</Word></div>
        <div style={{marginTop: 26}}>
          <Word at={sec(2.0)} out={out}>Who stops a</Word>
          <Word at={sec(2.45)} out={out} style={{color: '#ffd9d9', textShadow: `0 0 ${40 * bad}px rgba(248,113,113,${0.85 * bad})`}}>bad invoice?</Word>
        </div>
      </div>
      {f > sec(4.9) ? (
        <Glass radius={34} style={{left: 200, top: 280, width: 1520, height: 440, opacity: titleIn, transform: `perspective(1800px) rotateX(${(1 - titleIn) * 18}deg) scale(${0.9 + 0.1 * titleIn})`}} pad={56}>
          <div style={{display: 'flex', alignItems: 'center', gap: 34}}>
            <Img src={staticFile('brand/dallopay-mark.svg')} style={{width: 132, height: 132, filter: 'drop-shadow(0 10px 30px rgba(37,99,235,.55))'}} />
            <div style={{font: `780 92px/1 ${FONT}`, letterSpacing: '-.04em', color: '#f5f8ff', whiteSpace: 'nowrap'}}>DalloPay
              <span style={{color: T.link, fontWeight: 500, margin: '0 26px'}}>×</span>
              <span style={{background: 'linear-gradient(92deg,#ffffff 0%, #9cc5ff 60%, #6f9dff 100%)', WebkitBackgroundClip: 'text', color: 'transparent'}}>6 Bittensor Subnets</span>
            </div>
          </div>
          <div style={{marginTop: 40, font: `500 30px/1.4 ${FONT}`, color: '#b9c8de'}}>Every stablecoin payment is checked by six independent subnets before money moves.</div>
          <div style={{display: 'flex', gap: 14, marginTop: 40, flexWrap: 'wrap'}}>
            {SUBNETS.map((s, i) => {
              const k = ramp(f, sec(5.5) + i * 6, sec(5.5) + i * 6 + 18);
              return <div key={s.id} style={{opacity: k, transform: `translateY(${(1 - k) * 20}px)`}}><Pill><b style={{color: T.link, fontFamily: MONO, fontSize: 20}}>{s.sn}</b>{s.name}</Pill></div>;
            })}
          </div>
        </Glass>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------- Live footage on a moving camera ----------

type Rect = {t: number; x: number; y: number; w: number};
const WIN = {x: 64, y: 112, w: 1376, h: 796};
const camAt = (t: number, keys: Rect[]) => {
  if (t <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) { const k = INOUT((t - a.t) / (b.t - a.t)); return {t, x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k)}; }
  }
  return keys[keys.length - 1];
};

const Footage: React.FC<{src: string; frames: number; keys: Rect[]; tone: number[]; glow: number; shake?: number}> = ({src, frames, keys, tone, glow, shake = 0}) => {
  const f = useCurrentFrame(); const t = f / FPS;
  const cam = camAt(t, keys);
  const inner = {w: WIN.w - 3, h: WIN.h - 3};
  const scale = inner.w / cam.w;
  const enter = ramp(f, 0, 30);
  const rotY = -7 + 4 * ramp(f, 0, sec(12), INOUT) + Math.sin(f / 90) * 0.8;
  const rotX = 3.5 - 1.5 * ramp(f, 0, sec(12), INOUT);
  const sx = shake ? Math.sin(f * 2.3) * 9 * shake : 0;
  const lastFrame = frames - 1;
  // Frame sequence (public/footage/<clip>/fNNNN.jpg, 60 fps): exact frames, held on the last one.
  const n = String(Math.min(f, lastFrame) + 1).padStart(4, '0');
  return (
    <div style={{position: 'absolute', inset: 0, perspective: 2400}}>
      <Glass radius={28} tone={tone} glow={glow} style={{left: WIN.x + sx, top: WIN.y, width: WIN.w, height: WIN.h, opacity: enter,
        transform: `rotateY(${rotY}deg) rotateX(${rotX}deg) translateZ(${(1 - enter) * -200}px)`, transformOrigin: '60% 50%'}}>
        <div style={{position: 'absolute', left: 0, top: 0, width: 1600, height: 1500, transformOrigin: '0 0',
          transform: `translate(${-cam.x * scale}px, ${-cam.y * scale}px) scale(${scale})`}}>
          <Img src={staticFile(`footage/${src}/f${n}.jpg`)} style={{width: 1600, height: 1500}} />
        </div>
        <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,0) 18%)', pointerEvents: 'none'}} />
      </Glass>
    </div>
  );
};

const MODE_COLOR: Record<string, string> = {LIVE: T.ok, 'PARTIAL-LIVE': T.link, 'NOT-APPLICABLE': '#94a3b8', FALLBACK: T.warn};
const MODE_LABEL: Record<string, string> = {LIVE: 'LIVE', 'PARTIAL-LIVE': 'PARTIAL', 'NOT-APPLICABLE': 'N/A', FALLBACK: 'FALLBACK'};

/** The six subnets, each lit when its real result arrived (times from the recorded run). */
const Rail: React.FC<{run: typeof APPROVE_RUN; title: string; flag?: {id: string; label: string}}> = ({run, title, flag}) => {
  const f = useCurrentFrame();
  return (
    <Glass radius={26} style={{left: 1476, top: WIN.y, width: 380, height: WIN.h, opacity: ramp(f, 10, 40)}} pad={26}>
      <div style={{font: `700 22px ${FONT}`, color: '#c9d6ea', letterSpacing: '-.01em'}}>{title}</div>
      <div style={{display: 'grid', gap: 14, marginTop: 22}}>
        {SUBNETS.map((s) => {
          const st = run.stages.find((x) => x.id === s.id);
          const on = st ? ramp(f, sec(st.at), sec(st.at) + 14) : 0;
          const flagged = flag?.id === s.id;
          const color = flagged ? T.bad : MODE_COLOR[st?.mode ?? ''] ?? '#94a3b8';
          const label = flagged ? flag!.label : MODE_LABEL[st?.mode ?? ''] ?? '';
          return (
            <div key={s.id} style={{display: 'grid', gridTemplateColumns: '78px 1fr', alignItems: 'center', padding: '14px 16px', borderRadius: 16,
              background: `rgba(${flagged ? '248,113,113' : '214,228,255'},${0.05 + 0.08 * on})`, border: `1px solid rgba(214,228,255,${0.08 + 0.12 * on})`,
              boxShadow: on ? `0 0 ${24 * on}px ${color}55` : 'none', transform: `translateX(${(1 - on) * 8}px)`}}>
              <span style={{font: `700 20px ${MONO}`, color: on ? color : '#6b7a90'}}>{s.sn}</span>
              <span>
                <span style={{display: 'flex', justifyContent: 'space-between', alignItems: 'baseline'}}>
                  <b style={{font: `700 22px ${FONT}`, color: on ? '#eef3fb' : '#7f8ea5'}}>{s.name}</b>
                  <span style={{font: `700 14px ${MONO}`, color, opacity: on}}>{label}</span>
                </span>
                <span style={{font: `500 16px ${FONT}`, color: '#94a3b8'}}>{s.role}</span>
              </span>
            </div>
          );
        })}
      </div>
    </Glass>
  );
};

const Callout: React.FC<{at: number; x: number; y: number; w: number; tone: number[]; children: React.ReactNode; until?: number}> = ({at, x, y, w, tone, children, until}) => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  const k = spring({frame: f - at, fps, config: {damping: 14, mass: 0.7}});
  const o = until ? ramp(f, until, until + 16) : 0;
  if (f < at) return null;
  return (
    <Glass radius={24} tone={tone} glow={1.2} style={{left: x, top: y, width: w, opacity: Math.min(1, k) * (1 - o), transform: `scale(${0.82 + 0.18 * Math.min(1, k)}) translateY(${(1 - Math.min(1, k)) * 24}px)`}} pad={24}>
      {children}
    </Glass>
  );
};

// ---------- Scene 2: real link → APPROVE ----------

const APPROVE_KEYS = (r: typeof APPROVE_RUN): Rect[] => [
  {t: 0, x: 0, y: 0, w: 1600},
  {t: 1.2, x: 0, y: 120, w: 820},
  {t: r.at('run') - 0.3, x: 0, y: 120, w: 820},
  {t: r.at('run') + 0.9, x: 330, y: 60, w: 1270},
  {t: r.decisionAt, x: 330, y: 60, w: 1270},
  {t: r.decisionAt + 0.9, x: 350, y: 70, w: 900},
  {t: r.at('x402') - 0.6, x: 350, y: 70, w: 900},
  {t: r.at('x402') + 0.6, x: 340, y: 560, w: 1260},
  {t: r.length + 1.5, x: 0, y: 0, w: 1600},
];

const ApproveScene: React.FC = () => {
  const r = APPROVE_RUN; const secs = (r.ms / 1000).toFixed(1);
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: WIN.x, top: 36}}><Pill dot={T.ok}>LIVE · real DalloPay payment link · 0.1 USDC on Base</Pill></div>
      <Footage src="approve" frames={r.frames} keys={APPROVE_KEYS(r)} tone={[37, 99, 235]} glow={1} />
      <Rail run={r} title="6 subnets · live results" />
      <Callout at={sec(r.decisionAt) + 6} x={800} y={150} w={620} tone={[52, 211, 153]}>
        <div style={{display: 'flex', alignItems: 'center', gap: 18}}>
          <div style={{width: 64, height: 64, borderRadius: 32, background: 'rgba(52,211,153,.18)', border: `2px solid ${T.ok}`, display: 'grid', placeItems: 'center', color: T.ok, font: `800 36px ${FONT}`}}>✓</div>
          <div>
            <div style={{font: `800 46px/1 ${FONT}`, color: T.ok, letterSpacing: '-.02em'}}>APPROVE <span style={{color: '#eaf1fb'}}>in {secs} s</span></div>
            <div style={{font: `500 20px ${MONO}`, color: '#b9c8de', marginTop: 8}}>composite risk {r.risk} · {r.live} live</div>
          </div>
        </div>
      </Callout>
      <Callout at={sec(r.at('x402')) + 24} x={760} y={690} w={640} tone={[37, 99, 235]}>
        <div style={{font: `700 26px ${FONT}`, color: '#eef3fb'}}>x402 payment requirements</div>
        <div style={{font: `500 20px ${MONO}`, color: T.link, marginTop: 8}}>exact · 100000 units = 0.1 USDC · Base</div>
        <div style={{font: `500 18px ${FONT}`, color: '#94a3b8', marginTop: 6}}>plus an HMAC settlement ticket, valid 15 minutes</div>
      </Callout>
    </AbsoluteFill>
  );
};

// ---------- Scene 3: attack → fail-closed BLOCK ----------

const BLOCK_KEYS = (r: typeof BLOCK_RUN): Rect[] => [
  {t: 0, x: 0, y: 40, w: 1000},
  {t: 1.0, x: 0, y: 60, w: 820},
  {t: r.at('run') - 0.4, x: 0, y: 60, w: 820},
  {t: r.at('run') + 0.8, x: 330, y: 60, w: 1270},
  {t: r.decisionAt, x: 330, y: 60, w: 1270},
  {t: r.decisionAt + 0.8, x: 350, y: 70, w: 880},
  {t: r.at('stageB') - 0.3, x: 350, y: 70, w: 880},
  {t: r.at('stageB') + 1.0, x: 560, y: 210, w: 760},
  {t: r.length + 1.2, x: 300, y: 40, w: 1300},
];

const BlockScene: React.FC = () => {
  const f = useCurrentFrame(); const r = BLOCK_RUN;
  const hit = sec(r.decisionAt);
  const red = ramp(f, hit - 4, hit + 10);
  const pulse = f > hit ? Math.exp(-(f - hit) / 40) : 0;
  const blue = [37, 99, 235], warm = [248, 113, 113];
  const tone = blue.map((c, i) => Math.round(mix(c, warm[i], red)));
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: WIN.x, top: 36}}><Pill dot={red > 0.5 ? T.bad : T.warn}>ATTACK · unlimited approve() hidden in the invoice memo</Pill></div>
      <AbsoluteFill style={{boxShadow: `inset 0 0 ${120 + 120 * pulse}px rgba(248,113,113,${0.45 * red + 0.35 * pulse})`}} />
      <Footage src="block" frames={r.frames} keys={BLOCK_KEYS(r)} tone={tone} glow={1 + 0.8 * red} shake={pulse} />
      <Rail run={r} title="6 subnets · live results" flag={{id: 'B', label: 'HARD BLOCK'}} />
      <Callout at={hit + 8} x={800} y={140} w={600} tone={warm}>
        <div style={{font: `850 64px/1 ${FONT}`, color: T.bad, letterSpacing: '-.02em'}}>BLOCKED</div>
        <div style={{font: `700 24px ${FONT}`, color: '#ffe1e1', marginTop: 10}}>Fail-closed policy gate</div>
        <div style={{font: `500 19px ${MONO}`, color: '#d7c3c8', marginTop: 6}}>no x402 payment requirements issued</div>
      </Callout>
      <Callout at={sec(r.at('stageB')) + 40} x={140} y={700} w={700} tone={warm}>
        <div style={{font: `700 24px ${FONT}`, color: '#eef3fb'}}>SN60 Bitsec · memo payload check</div>
        <div style={{font: `500 19px ${MONO}`, color: '#ffc2c2', marginTop: 8}}>ERC-20 approve() calldata + prompt injection</div>
      </Callout>
    </AbsoluteFill>
  );
};

// ---------- Scene 4: orchestration flow and the three strengths ----------

const bez = (p0: number[], p1: number[], p2: number[], p3: number[], t: number) => {
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i]);
};
const Link: React.FC<{a: number[]; b: number[]; at: number; color: string; dots?: boolean}> = ({a, b, at, color, dots = true}) => {
  const f = useCurrentFrame();
  const c1 = [mix(a[0], b[0], 0.5), a[1]], c2 = [mix(a[0], b[0], 0.5), b[1]];
  const k = ramp(f, at, at + 26);
  const d = `M${a[0]},${a[1]} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${b[0]},${b[1]}`;
  const dot = (off: number) => { const t = ((f - at) / 70 + off) % 1; const [x, y] = bez(a, c1, c2, b, t); return <circle key={off} cx={x} cy={y} r={4.5} fill={color} style={{filter: `drop-shadow(0 0 8px ${color})`}} opacity={k} />; };
  return (
    <g>
      <path d={d} stroke={color} strokeOpacity={0.55} strokeWidth={2.2} fill="none" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - k} />
      {dots && f > at + 20 ? [0, 0.5].map(dot) : null}
    </g>
  );
};

const Node: React.FC<{x: number; y: number; w: number; h: number; at: number; tone?: number[]; children: React.ReactNode}> = ({x, y, w, h, at, tone, children}) => {
  const f = useCurrentFrame();
  const k = ramp(f, at, at + 20);
  return <Glass radius={20} tone={tone} glow={0.7} style={{left: x, top: y, width: w, height: h, opacity: k, transform: `scale(${0.9 + 0.1 * k})`}} pad={0}>
    <div style={{height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 22px'}}>{children}</div></Glass>;
};

const ArchScene: React.FC = () => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  const cardsAt = sec(6.6);
  const dim = ramp(f, cardsAt - 24, cardsAt + 6);
  const IN = {x: 90, y: 440, w: 300, h: 130};
  const SUB = SUBNETS.map((s, i) => ({...s, x: 640, y: 170 + i * 112, w: 380, h: 88}));
  const GATE = {x: 1180, y: 440, w: 280, h: 130};
  const OUT = [['APPROVE → x402', [52, 211, 153], T.ok, 300], ['REVIEW → held', [251, 191, 36], T.warn, 455], ['BLOCK → no payment', [248, 113, 113], T.bad, 610]] as const;
  const secs = (APPROVE_RUN.ms / 1000).toFixed(1);
  const cards = [
    {k: 'Real DalloPay link', big: '0.1 USDC', sub: `on Base · read-only API · APPROVE in ${secs} s`},
    {k: 'Fail-closed gate', big: 'BLOCK = no x402', sub: 'a hard block issues no payment requirements; STRICT_LIVE holds fallbacks'},
    {k: '6 distinct subnets', big: 'on Finney', sub: 'identities checked on-chain every run · 19 tests · 7 live scenarios'},
  ];
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 90, top: 56, font: `760 54px/1.08 ${FONT}`, letterSpacing: '-.03em', color: '#f3f7ff', opacity: ramp(f, 0, 24), transform: `translateY(${(1 - ramp(f, 0, 24)) * 24}px)`}}>
        One invoice. <span style={{color: T.link}}>Six independent subnets.</span> One gate.
      </div>
      <div style={{position: 'absolute', inset: 0, opacity: 1 - dim, transform: `translateY(${-40 * dim}px) scale(${1 - 0.06 * dim})`}}>
        <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
          {SUB.map((s, i) => <Link key={'a' + i} a={[IN.x + IN.w, IN.y + IN.h / 2]} b={[s.x, s.y + s.h / 2]} at={20 + i * 5} color={T.link} />)}
          {SUB.map((s, i) => <Link key={'b' + i} a={[s.x + s.w, s.y + s.h / 2]} b={[GATE.x, GATE.y + GATE.h / 2]} at={70 + i * 5} color={T.link} />)}
          {OUT.map(([, , c, y], i) => <Link key={'c' + i} a={[GATE.x + GATE.w, GATE.y + GATE.h / 2]} b={[1560, y + 40]} at={130 + i * 8} color={c} />)}
        </svg>
        <Node {...IN} at={8}><div style={{font: `700 26px ${FONT}`, color: '#eef3fb'}}>Invoice</div><div style={{font: `500 18px ${FONT}`, color: '#94a3b8'}}>text or DalloPay link</div></Node>
        {SUB.map((s, i) => (
          <Node key={s.id} x={s.x} y={s.y} w={s.w} h={s.h} at={36 + i * 6}>
            <div style={{display: 'flex', gap: 16, alignItems: 'baseline'}}><b style={{font: `700 20px ${MONO}`, color: T.link}}>{s.sn}</b><b style={{font: `700 24px ${FONT}`, color: '#eef3fb'}}>{s.name}</b></div>
            <div style={{font: `500 17px ${FONT}`, color: '#94a3b8'}}>{s.role}</div>
          </Node>
        ))}
        <Node {...GATE} at={100} tone={[156, 197, 255]}><div style={{font: `700 26px ${FONT}`, color: '#eef3fb'}}>Policy gate</div><div style={{font: `500 18px ${FONT}`, color: '#94a3b8'}}>weights · hard blocks</div></Node>
        {OUT.map(([label, tone, c, y], i) => (
          <Node key={label} x={1560} y={y} w={300} h={80} at={150 + i * 8} tone={tone as unknown as number[]}><div style={{font: `750 22px ${MONO}`, color: c}}>{label}</div></Node>
        ))}
      </div>
      {cards.map((c, i) => {
        const k = spring({frame: f - cardsAt - i * 9, fps, config: {damping: 15, mass: 0.8}});
        return (
          <Glass key={c.k} radius={28} glow={1} style={{left: 90 + i * 590, top: 340, width: 560, height: 300, opacity: Math.min(1, Math.max(0, k)), transform: `translateY(${(1 - Math.min(1, k)) * 120}px)`}} pad={40}>
            <div style={{font: `650 24px ${FONT}`, color: T.link}}>{c.k}</div>
            <div style={{font: `800 58px/1.05 ${FONT}`, letterSpacing: '-.03em', color: '#f5f8ff', marginTop: 22}}>{c.big}</div>
            <div style={{font: `500 23px/1.45 ${FONT}`, color: '#b9c8de', marginTop: 20}}>{c.sub}</div>
          </Glass>
        );
      })}
      <div style={{position: 'absolute', left: 90, top: 700, display: 'flex', gap: 14, alignItems: 'center', opacity: ramp(f, cardsAt + 40, cardsAt + 64)}}>
        <span style={{font: `650 24px ${FONT}`, color: '#c9d6ea', marginRight: 6}}>Priced per check →</span>
        <Pill>DalloPay merchants</Pill><Pill>AI agents on x402</Pill><Pill>Wallets & processors</Pill>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Scene 5: outro ----------

const Outro: React.FC = () => {
  const f = useCurrentFrame(); const {fps} = useVideoConfig();
  const k = spring({frame: f - 6, fps, config: {damping: 13, mass: 1}});
  const ring = ramp(f, 6, 70);
  const fadeOut = ramp(f, sec(8.3), sec(9));
  return (
    <AbsoluteFill style={{opacity: 1 - fadeOut}}>
      <div style={{position: 'absolute', left: 960 - 110, top: 210, width: 220, height: 220, display: 'grid', placeItems: 'center'}}>
        <div style={{position: 'absolute', inset: -40 - 60 * ring, borderRadius: '50%', border: `2px solid rgba(156,197,255,${0.5 * (1 - ring)})`}} />
        <div style={{position: 'absolute', inset: -10, borderRadius: '50%', background: 'radial-gradient(circle, rgba(37,99,235,.45), rgba(37,99,235,0) 70%)', filter: 'blur(10px)', opacity: k}} />
        <Img src={staticFile('brand/dallopay-mark.svg')} style={{width: 200, height: 200, transform: `scale(${k})`, filter: 'drop-shadow(0 16px 40px rgba(37,99,235,.6))'}} />
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 470, textAlign: 'center', opacity: ramp(f, 24, 50), transform: `translateY(${(1 - ramp(f, 24, 50)) * 20}px)`}}>
        <div style={{font: `800 104px/1 ${FONT}`, letterSpacing: '-.04em', color: '#f5f8ff'}}>DalloPay</div>
        <div style={{font: `500 36px ${FONT}`, color: '#c9d6ea', marginTop: 22}}>Safe stablecoin settlement, powered by Bittensor.</div>
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 720, display: 'flex', justifyContent: 'center', opacity: ramp(f, 60, 86)}}>
        <Pill style={{font: `600 28px ${MONO}`, color: T.link, padding: '14px 28px'}}>github.com/Xx1132/dallopay-bittensor-orchestrator</Pill>
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 820, textAlign: 'center', font: `500 22px ${FONT}`, color: '#94a3b8', opacity: ramp(f, 80, 104)}}>
        Bittensor Global Hackathon · Track 3 · SN64 · SN60 · SN50 · SN34 · SN22 · SN6
      </div>
    </AbsoluteFill>
  );
};

// ---------- Captions and sound ----------

const Captions: React.FC = () => {
  const f = useCurrentFrame(); const t = f / FPS;
  const cue = CAPTIONS.find((c) => t >= c.from && t < c.to + 0.15);
  if (!cue) return null;
  const k = ramp(f, sec(cue.from), sec(cue.from) + 8) * (1 - ramp(f, sec(cue.to + 0.15) - 6, sec(cue.to + 0.15)));
  return (
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 30, display: 'flex', justifyContent: 'center', opacity: k}}>
      <div style={{maxWidth: 1760, padding: '11px 26px', borderRadius: 16, background: 'rgba(2,10,26,.66)', border: `1px solid ${T.line}`,
        font: `600 28px/1.3 ${FONT}`, color: '#f3f7ff', textAlign: 'center', backdropFilter: 'blur(10px)'}}>{cue.text}</div>
    </div>
  );
};

const voiceAt = (frame: number) => VOICE.some((v) => frame >= sec(v.at) - 12 && frame <= sec(v.at + v.length) + 12);
const Sfx: React.FC<{at: number; src: string; volume: number}> = ({at, src, volume}) => (
  <Sequence from={Math.max(0, Math.round(at))} durationInFrames={sec(3)} layout="none"><Audio src={staticFile(`audio/${src}`)} volume={volume} /></Sequence>
);

const Sound: React.FC = () => {
  const a = sec(SCENES.approve.from), b = sec(SCENES.block.from);
  return (
    <>
      <Audio src={staticFile('audio/bed.wav')} volume={(f) => (voiceAt(f) ? 0.34 : 0.62)} />
      {VOICE.map((v) => (
        <Sequence key={v.id} from={sec(v.at)} durationInFrames={sec(v.length + 0.5)} layout="none"><Audio src={staticFile(`audio/${v.id}.mp3`)} volume={1} /></Sequence>
      ))}
      <Sfx at={sec(4.85)} src="rise.wav" volume={0.55} />
      {[7.75, 25.75, 41.75, 55.75].map((s) => <Sfx key={s} at={sec(s)} src="whoosh.wav" volume={0.5} />)}
      <Sfx at={a + sec(APPROVE_RUN.at('run'))} src="tick.wav" volume={0.5} />
      {APPROVE_RUN.stages.map((s, i) => <Sfx key={'a' + s.id} at={a + sec(s.at) + i} src="tick.wav" volume={0.38} />)}
      <Sfx at={a + sec(APPROVE_RUN.decisionAt) + 4} src="approve.wav" volume={0.62} />
      <Sfx at={b + sec(BLOCK_RUN.at('run'))} src="tick.wav" volume={0.5} />
      {BLOCK_RUN.stages.map((s, i) => <Sfx key={'b' + s.id} at={b + sec(s.at) + i} src="tick.wav" volume={0.38} />)}
      <Sfx at={b + sec(BLOCK_RUN.decisionAt)} src="block.wav" volume={0.85} />
      <Sfx at={sec(SCENES.outro.from) + 8} src="approve.wav" volume={0.4} />
    </>
  );
};

// ---------- Film ----------

const Scene: React.FC<{s: {from: number; to: number}; children: React.ReactNode; fade?: boolean}> = ({s, children}) => {
  return <Sequence from={sec(s.from)} durationInFrames={sec(s.to - s.from)}><SceneFade len={sec(s.to - s.from)}>{children}</SceneFade></Sequence>;
};
const SceneFade: React.FC<{len: number; children: React.ReactNode}> = ({len, children}) => {
  const f = useCurrentFrame();
  const o = ramp(f, 0, 14) * (1 - ramp(f, len - 14, len));
  return <AbsoluteFill style={{opacity: o}}>{children}</AbsoluteFill>;
};

export const Film: React.FC = () => {
  const f = useCurrentFrame();
  const b = sec(SCENES.block.from);
  const danger = f >= b && f < sec(SCENES.block.to) ? ramp(f, b + sec(BLOCK_RUN.decisionAt) - 4, b + sec(BLOCK_RUN.decisionAt) + 20) * (1 - ramp(f, sec(SCENES.block.to) - 30, sec(SCENES.block.to))) : 0;
  return (
    <AbsoluteFill style={{fontFamily: FONT, fontVariantLigatures: 'none'}}>
      <Field danger={danger} />
      <Scene s={SCENES.hook}><Hook /></Scene>
      <Scene s={SCENES.approve}><ApproveScene /></Scene>
      <Scene s={SCENES.block}><BlockScene /></Scene>
      <Scene s={SCENES.arch}><ArchScene /></Scene>
      <Scene s={SCENES.outro}><Outro /></Scene>
      <Captions />
      <Sound />
    </AbsoluteFill>
  );
};
