// DalloPay × 6 Bittensor subnets: a 79 s, 1920×1080, 60 fps film. Live Finney metagraph → stake-weighted consensus →
// Fail-Closed Adversarial Replay → hashed memos for Base Sepolia, checked by verify.mjs.
// The look is dallopay.com's own: the field texture (haze, rules, grain, floor), glass blocks, Pretendard,
// the action blue and the status colours (src/tokens.json, copied from the site's design tokens).
// The two app shots are real runs of the orchestrator (public/footage), framed by a camera that moves in the film.
import React from 'react';
import {AbsoluteFill, Audio, Easing, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont} from '@remotion/fonts';
import T from './tokens.json';
import {APPROVE_RUN, ATTACK_RUN, CAPTIONS, FPS, METAGRAPH, PROOFS, SCENES, VOICE, sec, type Consensus} from './timeline';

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
          <div style={{marginTop: 40, font: `500 30px/1.4 ${FONT}`, color: '#b9c8de'}}>Six subnets vote on every stablecoin payment, weighted by their live stake on Finney.</div>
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

const NAME: Record<string, string> = {64: 'Chutes', 60: 'Bitsec', 50: 'Synth', 34: 'BitMind', 22: 'Desearch', 6: 'Numinous'};
const VOTE_COLOR: Record<string, string> = {APPROVE: T.ok, REVIEW: T.warn, VETO: T.bad, ABSTAIN: '#94a3b8'};
const pct = (w: number) => `${(w * 100).toFixed(1)}%`;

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

// ---------- Scene 2: the live Finney metagraph → vote weights ----------

const MetagraphScene: React.FC = () => {
  const f = useCurrentFrame();
  const mg = METAGRAPH;
  const order = Object.keys(mg.weights).sort((a, b) => mg.weights[b] - mg.weights[a]);
  const maxW = Math.max(...Object.values(mg.weights));
  const head = ramp(f, 0, 26);
  const formula = ramp(f, sec(9.2), sec(9.9));
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 90, top: 60, opacity: head, transform: `translateY(${(1 - head) * 24}px)`}}>
        <Pill dot={T.ok}>LIVE · Bittensor Finney · finalized block #{mg.block.toLocaleString('en-US')}</Pill>
        <div style={{font: `760 56px/1.1 ${FONT}`, letterSpacing: '-.03em', color: '#f3f7ff', marginTop: 22}}>Stake decides <span style={{color: T.link}}>how much each subnet's vote counts.</span></div>
      </div>
      <Glass radius={28} style={{left: 90, top: 260, width: 1740, height: 560, opacity: ramp(f, 10, 36)}} pad={30}>
        <div style={{display: 'grid', gridTemplateColumns: '210px 230px 260px 200px 1fr', gap: 0, font: `600 17px ${MONO}`, color: '#7f8ea5', padding: '0 12px 12px', borderBottom: `1px solid ${T.line}`}}>
          <span>subnet</span><span>TAO staked</span><span>validators kept</span><span>stake-wtd vTrust</span><span>vote weight</span>
        </div>
        {order.map((n, i) => {
          const s = mg.subnets[n]; const w = mg.weights[n];
          const at = 30 + i * 14;
          const k = ramp(f, at, at + 26);
          const grow = ramp(f, at + 12, at + 70, INOUT);
          const filtered = s.filteredValidators.inactive + s.filteredValidators.noStake + s.filteredValidators.stale;
          const filt = ramp(f, sec(6.5) + i * 6, sec(6.5) + i * 6 + 20);
          return (
            <div key={n} style={{display: 'grid', gridTemplateColumns: '210px 230px 260px 200px 1fr', alignItems: 'center', padding: '25px 12px', borderBottom: `1px solid rgba(214,228,255,.06)`,
              opacity: k, transform: `translateX(${(1 - k) * 40}px)`}}>
              <span><b style={{font: `700 22px ${MONO}`, color: T.link}}>SN{n}</b> <b style={{font: `700 24px ${FONT}`, color: '#eef3fb', marginLeft: 8}}>{NAME[n]}</b></span>
              <span style={{font: `600 24px ${MONO}`, color: '#dfe8f6'}}>{Math.round(s.taoStake * grow).toLocaleString('en-US')} τ</span>
              <span style={{font: `600 22px ${MONO}`, color: '#dfe8f6'}}>{s.validators}
                <span style={{color: T.warn, opacity: filt, marginLeft: 12, fontSize: 18}}>−{filtered} stale / inactive</span></span>
              <span style={{font: `600 22px ${MONO}`, color: '#dfe8f6'}}>{(s.stakeWeightedVtrust * grow).toFixed(4)}</span>
              <span style={{display: 'flex', alignItems: 'center', gap: 16}}>
                <span style={{flex: 1, height: 16, borderRadius: 8, background: 'rgba(214,228,255,.07)', overflow: 'hidden'}}>
                  <span style={{display: 'block', height: '100%', width: `${(w / maxW) * 100 * grow}%`, borderRadius: 8, background: `linear-gradient(90deg, ${T.link}, #6f9dff)`, boxShadow: `0 0 18px ${T.link}88`}} />
                </span>
                <b style={{font: `800 26px ${MONO}`, color: '#f5f8ff', width: 100, textAlign: 'right'}}>{pct(w * grow)}</b>
              </span>
            </div>
          );
        })}
      </Glass>
      <div style={{position: 'absolute', left: 90, top: 850, display: 'flex', gap: 14, alignItems: 'center', opacity: formula, transform: `translateY(${(1 - formula) * 16}px)`}}>
        <Pill style={{font: `600 22px ${MONO}`, color: T.link}}>vote weight = TAO stake × stake-weighted validator trust</Pill>
        <Pill>read from SubtensorModule storage · no SDK · no key</Pill>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Live footage on a moving camera ----------

type Cam = {t: number; x: number; y: number; w: number};
const WIN = {x: 64, y: 112, w: 1376, h: 796};
const camAt = (t: number, keys: Cam[]) => {
  if (t <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) { const k = INOUT((t - a.t) / (b.t - a.t)); return {t, x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k)}; }
  }
  return keys[keys.length - 1];
};

/** A real clip as a frame sequence. offset: seconds of the clip skipped at the start. */
const Footage: React.FC<{src: string; frames: number; keys: Cam[]; tone: number[]; glow: number; shake?: number; offset?: number}> = ({src, frames, keys, tone, glow, shake = 0, offset = 0}) => {
  const f = useCurrentFrame(); const t = f / FPS + offset;
  const cam = camAt(t, keys);
  const inner = {w: WIN.w - 3, h: WIN.h - 3};
  const scale = inner.w / cam.w;
  const enter = ramp(f, 0, 30);
  const rotY = -6 + 4 * ramp(f, 0, sec(12), INOUT) + Math.sin(f / 90) * 0.8;
  const rotX = 3 - 1.5 * ramp(f, 0, sec(12), INOUT);
  const sx = shake ? Math.sin(f * 2.3) * 9 * shake : 0;
  const n = String(Math.min(f + sec(offset), frames - 1) + 1).padStart(4, '0');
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

/** Stake-weighted tally: each subnet's vote lights at `at`, the bar fills to the shares, the ⅔ quorum line. */
const Tally: React.FC<{c: Consensus; at: number; title: string; x?: number}> = ({c, at, title, x = 1476}) => {
  const f = useCurrentFrame();
  const fill = ramp(f, at + 20, at + 70, INOUT);
  return (
    <Glass radius={26} style={{left: x, top: WIN.y, width: 380, height: WIN.h, opacity: ramp(f, 10, 40)}} pad={24}>
      <div style={{font: `700 21px ${FONT}`, color: '#c9d6ea'}}>{title}</div>
      <div style={{display: 'grid', gap: 10, marginTop: 18}}>
        {[...c.votes].sort((a, b) => b.stakeWeight - a.stakeWeight).map((v, i) => {
          const on = ramp(f, at + i * 5, at + i * 5 + 14);
          const color = VOTE_COLOR[v.vote];
          return (
            <div key={v.netuid} style={{display: 'grid', gridTemplateColumns: '70px 1fr auto', alignItems: 'center', gap: 8, padding: '11px 14px', borderRadius: 14,
              background: `rgba(214,228,255,${0.04 + 0.06 * on})`, border: `1px solid ${on && v.vote === 'VETO' ? T.bad : 'rgba(214,228,255,.10)'}`, boxShadow: on && v.vote === 'VETO' ? `0 0 26px ${T.bad}66` : 'none'}}>
              <span style={{font: `700 18px ${MONO}`, color: T.link}}>SN{v.netuid}</span>
              <span><b style={{font: `700 19px ${FONT}`, color: '#eef3fb'}}>{v.subnet}</b> <span style={{font: `500 15px ${MONO}`, color: '#94a3b8'}}>{pct(v.stakeWeight)}</span></span>
              <span style={{font: `800 15px ${MONO}`, color, opacity: on}}>{v.vote}</span>
            </div>
          );
        })}
      </div>
      <div style={{marginTop: 22, font: `600 16px ${MONO}`, color: '#94a3b8'}}>stake-weighted vote</div>
      <div style={{position: 'relative', height: 22, borderRadius: 6, background: 'rgba(214,228,255,.07)', marginTop: 8, display: 'flex', overflow: 'hidden'}}>
        <i style={{width: `${c.approveShare * 100 * fill}%`, background: T.ok}} />
        <i style={{width: `${c.reviewShare * 100 * fill}%`, background: T.warn}} />
        <i style={{width: `${c.vetoShare * 100 * fill}%`, background: T.bad}} />
        <span style={{position: 'absolute', left: `${c.quorum * 100}%`, top: -2, bottom: -2, width: 3, background: '#fff'}} />
      </div>
      <div style={{display: 'flex', justifyContent: 'space-between', font: `600 15px ${MONO}`, color: '#b9c8de', marginTop: 8}}>
        <span style={{color: T.ok}}>approve {pct(c.approveShare * fill)}</span><span>quorum ⅔</span>{c.vetoShare ? <span style={{color: T.bad}}>veto {pct(c.vetoShare * fill)}</span> : null}
      </div>
      <div style={{marginTop: 14, font: `800 34px ${FONT}`, color: VOTE_COLOR[c.decision === 'BLOCK' ? 'VETO' : c.decision] ?? '#fff', opacity: ramp(f, at + 60, at + 80)}}>→ {c.decision}</div>
    </Glass>
  );
};

// ---------- Scene 3: a real invoice → stake-weighted APPROVE ----------

const APPROVE_OFFSET = 2.6;
const ApproveScene: React.FC = () => {
  const r = APPROVE_RUN; const rep = r.data.report!;
  const o = APPROVE_OFFSET; const run = r.at('run'), dec = r.at('result');
  const keys: Cam[] = [
    {t: o, x: 0, y: 0, w: 1600},
    {t: run - 0.9, x: 0, y: 290, w: 1600},
    {t: run + 0.6, x: 470, y: 330, w: 1110},
    {t: dec, x: 470, y: 330, w: 1110},
    {t: dec + 0.8, x: 470, y: 345, w: 1100},
    {t: dec + 5.2, x: 470, y: 345, w: 1100},
    {t: dec + 6.4, x: 470, y: 1170, w: 1110},
    {t: dec + 10.5, x: 470, y: 1170, w: 1110},
    {t: dec + 11.6, x: 0, y: 290, w: 1600},
  ];
  const decAt = sec(dec - o);
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: WIN.x, top: 36}}><Pill dot={T.ok}>LIVE · six subnets · Ed25519-signed dendrite synapses</Pill></div>
      <Footage src="approve" frames={r.frames} keys={keys} tone={[37, 99, 235]} glow={1} offset={o} />
      <Tally c={rep.consensus} at={decAt} title={`Finney #${rep.consensus.block} · stake-weighted`} />
      <Callout at={sec(dec + 6.6 - o)} x={160} y={170} w={760} tone={[37, 99, 235]} until={sec(dec + 10.4 - o)}>
        <div style={{font: `700 25px ${FONT}`, color: '#eef3fb'}}>Every subnet call is a signed synapse</div>
        <div style={{font: `500 18px/1.55 ${MONO}`, color: T.link, marginTop: 10}}>sign(nonce.hotkey.axon.uuid.sha3(body))<br />Ed25519 · {rep.synapses} synapses · hotkey {rep.hotkey.slice(0, 10)}…</div>
        <div style={{font: `500 17px ${FONT}`, color: '#94a3b8', marginTop: 8}}>timeouts → 408, stale and outlier answers are filtered out</div>
      </Callout>
    </AbsoluteFill>
  );
};

// ---------- Scene 4: Fail-Closed Adversarial Replay ----------

const ATTACKS = ['Poisoned look-alike address', 'Mixer + split into fresh wallets', 'Manipulated FX rate'];
const AttackScene: React.FC = () => {
  const f = useCurrentFrame(); const r = ATTACK_RUN; const runAt = r.at('run');
  const hit = sec(r.at('freeze1'));
  const red = ramp(f, hit - 4, hit + 10);
  const pulse = f > hit ? Math.exp(-(f - hit) / 40) : 0;
  const blue = [37, 99, 235], warm = [248, 113, 113];
  const tone = blue.map((c, i) => Math.round(mix(c, warm[i], red)));
  const d = r.at('done');
  const keys: Cam[] = [
    {t: 0, x: 0, y: 0, w: 1600},
    {t: runAt - 0.4, x: 0, y: 120, w: 1600},
    {t: runAt + 0.6, x: 30, y: 210, w: 1540},
    {t: d + 1.2, x: 30, y: 210, w: 1540},
    {t: d + 2.4, x: 36, y: 320, w: 520},
    {t: d + 4.6, x: 36, y: 320, w: 520},
    {t: d + 5.8, x: 540, y: 320, w: 520},
    {t: d + 8.0, x: 540, y: 320, w: 520},
    {t: d + 9.2, x: 1040, y: 320, w: 530},
    {t: d + 11.4, x: 1040, y: 320, w: 530},
    {t: d + 12.6, x: 30, y: 210, w: 1540},
  ];
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: WIN.x, top: 36}}><Pill dot={red > 0.5 ? T.bad : T.warn}>FAIL-CLOSED ADVERSARIAL REPLAY · 3 attacks × 6 subnets</Pill></div>
      <AbsoluteFill style={{boxShadow: `inset 0 0 ${120 + 120 * pulse}px rgba(248,113,113,${0.4 * red + 0.35 * pulse})`}} />
      <Footage src="attack" frames={r.frames} keys={keys} tone={tone} glow={1 + 0.8 * red} shake={pulse} />
      <Glass radius={26} tone={warm} glow={0.6 + 0.6 * red} style={{left: 1476, top: WIN.y, width: 380, height: WIN.h, opacity: ramp(f, 10, 40)}} pad={24}>
        <div style={{font: `700 21px ${FONT}`, color: '#c9d6ea'}}>First veto freezes the settlement</div>
        <div style={{display: 'grid', gap: 14, marginTop: 18}}>
          {r.data.replay.map((a, i) => {
            const at = sec(runAt + a.freeze.atMs / 1000);
            const on = ramp(f, at, at + 14);
            return (
              <div key={i} style={{padding: '14px 16px', borderRadius: 16, background: `rgba(248,113,113,${0.04 + 0.1 * on})`, border: `1px solid rgba(248,113,113,${0.15 + 0.5 * on})`,
                boxShadow: on ? `0 0 ${26 * on}px rgba(248,113,113,.35)` : 'none'}}>
                <div style={{font: `700 19px ${FONT}`, color: '#eef3fb'}}>{ATTACKS[i]}</div>
                <div style={{font: `800 22px ${MONO}`, color: on ? T.bad : '#6b7a90', marginTop: 8}}>{on > 0.05 ? `FROZEN · SN${a.freeze.netuid} ${a.freeze.subnet}` : 'running…'}</div>
                <div style={{font: `500 15px ${MONO}`, color: '#d7c3c8', marginTop: 6, opacity: on}}>at {a.freeze.atMs} ms · {pct(a.freeze.stakeWeight)} of stake · veto {pct(a.consensus.vetoShare)}</div>
              </div>
            );
          })}
        </div>
        <div style={{marginTop: 22, font: `600 17px/1.5 ${FONT}`, color: '#b9c8de', opacity: ramp(f, sec(d), sec(d) + 20)}}>
          Approval needs ⅔ of stake; a veto from <i>any</i> subnet freezes. Stake cannot outvote a veto.
        </div>
        <div style={{marginTop: 14, font: `800 30px ${FONT}`, color: T.bad, opacity: ramp(f, sec(d), sec(d) + 20)}}>3 / 3 frozen · no x402</div>
      </Glass>
    </AbsoluteFill>
  );
};

// ---------- Scene 5: hashed reports → Base Sepolia memos, checked by one command ----------

const VERIFY_LINES = [
  '✓ Finney metagraph read at the finalized head',
  '✓   SubnetTAO re-read from Finney here matches',
  '✓   phishing: report hash recomputed here',
  "✓   phishing: stake-weighted consensus BLOCK, freeze carries the vetoing subnet's stake",
  '✓   phishing: Ed25519 dendrite signatures verify',
  '✓   laundering: settlement frozen by a subnet veto',
  '✓   fx-manipulation: settlement frozen by a subnet veto',
  '✓ Clean invoice approved with x402 requirements',
  '✓ dallopay.com/api/v1 answers live',
];

const AnchorScene: React.FC = () => {
  const f = useCurrentFrame();
  const b = PROOFS.block, s = PROOFS.settle;
  const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;
  const memoIn = ramp(f, sec(2.2), sec(2.8));
  const chainIn = ramp(f, sec(3.6), sec(4.2));
  const term = (i: number) => ramp(f, sec(5.2) + i * 14, sec(5.2) + i * 14 + 10);
  const status = (p: typeof b) => (p.txHash ? `tx ${short(p.txHash)}` : 'one wallet-signed tx · /anchor');
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 90, top: 60, font: `760 54px/1.08 ${FONT}`, letterSpacing: '-.03em', color: '#f3f7ff', opacity: ramp(f, 0, 24)}}>
        Hashed, anchored, <span style={{color: T.link}}>and checkable by anyone.</span>
      </div>
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        {b.attacks.map((_, i) => <Link key={i} a={[560, 232 + i * 74]} b={[660, 300]} at={sec(1.2) + i * 6} color={T.bad} />)}
        <Link a={[1130, 300]} b={[1260, 380]} at={sec(3.4)} color={T.link} />
        <Link a={[1130, 470]} b={[1260, 420]} at={sec(3.5)} color={T.ok} />
      </svg>
      {b.attacks.map((h, i) => (
        <Glass key={h} radius={16} tone={[248, 113, 113]} glow={0.6} style={{left: 90, top: 200 + i * 74, width: 470, height: 62, opacity: ramp(f, 20 + i * 8, 40 + i * 8)}} pad={0}>
          <div style={{height: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '0 18px', font: `600 18px ${MONO}`, color: '#ffd6d6'}}>
            <span style={{color: T.bad}}>BLOCK</span><span style={{color: '#94a3b8'}}>report</span>{short(h)}
          </div>
        </Glass>
      ))}
      <Glass radius={20} tone={[248, 113, 113]} glow={0.8} style={{left: 660, top: 240, width: 470, height: 120, opacity: memoIn}} pad={20}>
        <div style={{font: `700 19px ${FONT}`, color: '#eef3fb'}}>block audit memo</div>
        <div style={{font: `500 15px/1.5 ${MONO}`, color: '#ffc2c2', marginTop: 6, wordBreak: 'break-all'}}>DPO1|BLOCK|…|{short(b.bundleHash || '')}|{(b.vetoes || []).join(',')}</div>
      </Glass>
      <Glass radius={20} tone={[52, 211, 153]} glow={0.8} style={{left: 660, top: 410, width: 470, height: 120, opacity: memoIn}} pad={20}>
        <div style={{font: `700 19px ${FONT}`, color: '#eef3fb'}}>settlement memo</div>
        <div style={{font: `500 15px/1.5 ${MONO}`, color: '#b8f0d6', marginTop: 6, wordBreak: 'break-all'}}>DPO1|SETTLE|…|{short(s.reportHash || '')}</div>
      </Glass>
      <Glass radius={24} tone={[37, 99, 235]} glow={1.1} style={{left: 1260, top: 280, width: 560, height: 230, opacity: chainIn, transform: `scale(${0.9 + 0.1 * chainIn})`}} pad={26}>
        <div style={{display: 'flex', alignItems: 'center', gap: 14}}>
          <span style={{width: 44, height: 44, borderRadius: 10, background: '#0052ff', display: 'inline-block'}} />
          <div style={{font: `750 30px ${FONT}`, color: '#f5f8ff'}}>Base Sepolia</div>
        </div>
        <div style={{font: `500 17px/1.6 ${MONO}`, color: '#b9c8de', marginTop: 14}}>chain 84532 · memo as calldata<br />block: {status(b)}<br />settle: {status(s)}</div>
      </Glass>
      <Glass radius={22} style={{left: 90, top: 570, width: 1730, height: 350, opacity: ramp(f, sec(4.8), sec(5.2))}} pad={24}>
        <div style={{font: `600 19px ${MONO}`, color: '#eef3fb'}}><span style={{color: T.ok}}>$</span> curl -sL …/scripts/verify.mjs | node <span style={{color: '#7f8ea5'}}>  # no install, no keys · excerpt</span></div>
        <div style={{marginTop: 10, display: 'grid', gap: 2}}>
          {VERIFY_LINES.map((l, i) => <div key={l} style={{font: `500 18px/1.45 ${MONO}`, color: '#cfdaea', opacity: term(i)}}><span style={{color: T.ok}}>{l.slice(0, 1)}</span>{l.slice(1)}</div>)}
        </div>
      </Glass>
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
  const m = sec(SCENES.metagraph.from), a = sec(SCENES.approve.from), k = sec(SCENES.attack.from), n = sec(SCENES.anchor.from);
  const runA = APPROVE_RUN.at('run') - APPROVE_OFFSET, decA = APPROVE_RUN.at('result') - APPROVE_OFFSET;
  return (
    <>
      <Audio src={staticFile('audio/bed.wav')} volume={(f) => (voiceAt(f) ? 0.3 : 0.58)} />
      {VOICE.map((v) => (
        <Sequence key={v.id} from={sec(v.at)} durationInFrames={sec(v.length + 0.5)} layout="none"><Audio src={staticFile(`audio/${v.id}.mp3`)} volume={1} /></Sequence>
      ))}
      <Sfx at={sec(4.85)} src="rise.wav" volume={0.55} />
      {[7.75, 22.75, 40.75, 59.75, 70.75].map((s) => <Sfx key={s} at={sec(s)} src="whoosh.wav" volume={0.5} />)}
      {Object.keys(METAGRAPH.weights).map((_, i) => <Sfx key={'m' + i} at={m + 30 + i * 14} src="tick.wav" volume={0.32} />)}
      <Sfx at={a + sec(runA)} src="tick.wav" volume={0.5} />
      <Sfx at={a + sec(decA) + 4} src="approve.wav" volume={0.62} />
      <Sfx at={k + sec(ATTACK_RUN.at('run'))} src="tick.wav" volume={0.5} />
      {ATTACK_RUN.data.replay.map((r, i) => <Sfx key={'k' + i} at={k + sec(ATTACK_RUN.at('run') + r.freeze.atMs / 1000)} src="block.wav" volume={i ? 0.5 : 0.85} />)}
      {[0, 1, 2].map((i) => <Sfx key={'n' + i} at={n + sec(1.2) + i * 6} src="tick.wav" volume={0.35} />)}
      <Sfx at={sec(SCENES.outro.from) + 8} src="approve.wav" volume={0.4} />
    </>
  );
};

// ---------- Film ----------

const Scene: React.FC<{s: {from: number; to: number}; children: React.ReactNode}> = ({s, children}) => (
  <Sequence from={sec(s.from)} durationInFrames={sec(s.to - s.from)}><SceneFade len={sec(s.to - s.from)}>{children}</SceneFade></Sequence>
);
const SceneFade: React.FC<{len: number; children: React.ReactNode}> = ({len, children}) => {
  const f = useCurrentFrame();
  const o = ramp(f, 0, 14) * (1 - ramp(f, len - 14, len));
  return <AbsoluteFill style={{opacity: o}}>{children}</AbsoluteFill>;
};

export const Film: React.FC = () => {
  const f = useCurrentFrame();
  const k = sec(SCENES.attack.from), hit = k + sec(ATTACK_RUN.at('freeze1'));
  const danger = f >= k && f < sec(SCENES.attack.to) ? ramp(f, hit - 4, hit + 20) * (1 - ramp(f, sec(SCENES.attack.to) - 30, sec(SCENES.attack.to))) : 0;
  return (
    <AbsoluteFill style={{fontFamily: FONT, fontVariantLigatures: 'none'}}>
      <Field danger={danger} />
      <Scene s={SCENES.hook}><Hook /></Scene>
      <Scene s={SCENES.metagraph}><MetagraphScene /></Scene>
      <Scene s={SCENES.approve}><ApproveScene /></Scene>
      <Scene s={SCENES.attack}><AttackScene /></Scene>
      <Scene s={SCENES.anchor}><AnchorScene /></Scene>
      <Scene s={SCENES.outro}><Outro /></Scene>
      <Captions />
      <Sound />
    </AbsoluteFill>
  );
};
