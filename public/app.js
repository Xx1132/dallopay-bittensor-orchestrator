// DalloPay UI. Talks to the orchestrator API (SSE stream). With no API reachable
// (e.g. a static host), it switches to REPLAY mode and plays back recorded real runs.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STAGES = {
  A: { netuid: 64, name: 'Chutes', role: 'NL request or DalloPay link → invoice JSON' },
  B: { netuid: 60, name: 'Bitsec', role: 'Recipient contract & memo security' },
  C: { netuid: 50, name: 'Synth', role: 'FX / volatility / de-peg risk' },
  D: { netuid: 34, name: 'BitMind', role: 'Receipt forgery / AI-image check' },
  E: { netuid: 22, name: 'Desearch', role: 'Reputation & sanctions intel' },
  F: { netuid: 6, name: 'Numinous', role: 'Knowledge graph → brand-impersonation (BEC)' },
};
let mgWeights = {};
let scenarios = []; let evidence = null; let replay = null; let lastReport = null;

function stageCard(id, r) {
  const s = STAGES[id]; const mode = r?.mode || 'pending';
  const risk = r ? r.risk : 0; const cls = risk >= 0.55 ? 'hi' : risk >= 0.3 ? 'mid' : '';
  return `<article class="stage ${r ? '' : 'idle'}" id="stage-${id}" aria-label="Stage ${id}">
    <div class="hd"><span class="tag">${id} · SN${s.netuid}</span><span class="mode ${esc(mode)}">${esc(mode.toUpperCase())}</span></div>
    <div class="nm">${s.name}</div><div class="role">${s.role}</div>
    ${r ? `<div class="bar" title="risk ${risk.toFixed(2)}"><i class="${cls}" style="width:${Math.max(3, risk * 100)}%"></i></div>
    <div class="kv"><span>risk ${risk.toFixed(2)}</span><span>${r.latencyMs} ms</span></div>
    ${r.hardBlock ? `<div class="flag block">⛔ ${esc(r.hardBlock)}</div>` : ''}${r.review ? `<div class="flag review">⚠ ${esc(r.review)}</div>` : ''}
    <ul>${r.signals.slice(0, 4).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${r.fallbackReason ? `<div class="why">${mode === 'fallback' ? 'fallback' : 'note'}: ${esc(r.fallbackReason)}</div>` : ''}` : '<div class="kv"><span>waiting…</span></div>'}
  </article>`;
}
const renderStages = (res = {}) => { $('#stages').innerHTML = Object.keys(STAGES).map((k) => stageCard(k, res[k])).join(''); };

function synCell(sy) {
  if (!sy) return '<td class="syn muted">—</td>';
  const code = sy.axon?.status_code; const to = code === 408;
  return `<td class="syn" title="dendrite ${esc(sy.dendrite?.hotkey)} · nonce ${esc(sy.dendrite?.nonce)} · body sha3 ${esc(sy.computed_body_hash)}"><span class="${to ? 'to' : 'ok'}">${to ? '⏱' : '✓'} Ed25519</span> · ${esc(code ?? '…')}</td>`;
}
const pctW = (w) => (w == null ? '—' : `${(w * 100).toFixed(1)}%`);
const MGN = { 64: 'Chutes', 60: 'Bitsec', 50: 'Synth', 34: 'BitMind', 22: 'Desearch', 6: 'Numinous' };
function renderMetagraph(mg) {
  const el = $('#mg'); if (!el) return;
  if (!mg || mg.error || !mg.block) { $('#mg-block').textContent = `metagraph unavailable${mg?.error ? `: ${mg.error}` : ''} → consensus falls back to REVIEW`; el.innerHTML = ''; return; }
  mgWeights = mg.weights;
  $('#mg-block').textContent = `Finney #${mg.block}${mg.cached ? ' · cached' : ` · ${mg.latencyMs} ms`}`;
  const order = Object.keys(mg.weights).sort((a, b) => mg.weights[b] - mg.weights[a]);
  const max = Math.max(...Object.values(mg.weights), 0.0001);
  el.innerHTML = order.map((n) => { const s = mg.subnets[n] || {}; const f = s.filteredValidators || {};
    return `<div class="mgc"><div><span class="uid">SN${n}</span> <span class="nm">${esc(MGN[n] || '')}</span></div>
      <div class="w">${pctW(mg.weights[n])}</div><div class="wbar"><i style="width:${(mg.weights[n] / max) * 100}%"></i></div>
      <div class="k">τ stake ${Math.round(s.taoStake || 0).toLocaleString('en-US')}<br>validators ${s.validators ?? '?'} (−${(f.inactive || 0) + (f.noStake || 0) + (f.stale || 0)} filtered)<br>stake-wtd vTrust ${s.stakeWeightedVtrust ?? '—'}<br>miners w/ incentive ${s.minersWithIncentive ?? '—'}</div></div>`; }).join('');
}
function renderConsensus(c) {
  const el = $('#consensus'); if (!el) return;
  if (!c) { el.hidden = true; return; }
  el.hidden = false;
  const seg = (share, color) => `<i style="width:${(share * 100).toFixed(2)}%;background:var(--${color})"></i>`;
  el.innerHTML = `<div class="hd"><span>stake-weighted consensus · ${esc(c.decision)}</span><span>approve ${pctW(c.approveShare)} · review ${pctW(c.reviewShare)} · veto ${pctW(c.vetoShare)} · quorum ⅔${c.block ? ` · Finney #${c.block}` : ''}</span></div>
    <div class="tally" title="white line = ⅔ quorum">${seg(c.approveShare, 'green')}${seg(c.reviewShare, 'amber')}${seg(c.vetoShare, 'red')}<span class="q"></span></div>
    <div class="votes">${c.votes.map((v) => `<span class="vote ${v.vote}" title="${esc(v.mode)} evidence ×${v.evidence}">SN${v.netuid} ${v.vote} · ${pctW(v.stakeWeight)}</span>`).join('')}</div>
    <div class="k muted" style="font:11px var(--mono);margin-top:6px">${esc(c.reason)}</div>`;
}

function addCall(c) {
  const tr = document.createElement('tr');
  tr.innerHTML = `<td>${esc(c.at.slice(11, 23))}</td><td>${esc(c.stage)}</td><td class="tgt" title="${esc(c.endpoint)}">${c.netuid ? `SN${c.netuid} ` : ''}${esc(c.subnet)}</td><td>${esc(c.call)}</td>
    <td class="${c.ok ? 'ok' : 'err'}">${c.ok ? c.status : `ERR ${esc(c.status)} ${esc(String(c.error || '').slice(0, 48))}`}</td>${synCell(c.synapse)}<td class="num">${c.latencyMs} ms</td>`;
  $('#calls').appendChild(tr);
}

function renderDecision(r) {
  const v = r.verdict; const el = $('#decision'); el.className = `decision ${v.decision}`;
  el.innerHTML = `<div class="big">${v.decision}</div>
    ${r.invoice?.dallopay ? `<div class="link">DalloPay link <a href="${esc(r.invoice.dallopay.url)}" target="_blank" rel="noopener">${esc(r.invoice.dallopay.id.slice(0, 8))}…</a> · ${esc(r.invoice.dallopay.status)}${r.invoice.dallopay.verifiedBusiness ? ' · verified business' : ''}</div>` : ''}
    <div class="meta">composite risk ${v.composite} · live subnet stages ${v.liveStages}/${v.totalStages} · ${r.durationMs} ms · settlement ${esc(r.settlement.status)}${r.chainBlock ? ` · Finney #${r.chainBlock}` : ''}</div>
    ${v.reasons.length || v.reviews.length ? `<ul>${v.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}${v.reviews.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<div>All gates passed.</div>'}`;
  $('#invoice').textContent = JSON.stringify(r.invoice, null, 2);
  const st = r.settlement;
  $('#settlement').innerHTML = st.status === 'AUTHORISED'
    ? `<p>Authorised. ${st.x402?.supported ? `Pay with x402: <code>GET /api/pay/${esc(r.runId)}</code> returns <b>HTTP 402</b> with these requirements, and the payer's wallet signs a USDC EIP-3009 authorization.` : esc(st.x402?.reason || '')}</p><pre class="code">${esc(JSON.stringify({ x402: st.x402, ticket: st.ticket }, null, 2))}</pre>`
    : `<p>No payment requirements issued: settlement <b>${esc(st.status)}</b>. <code>GET /api/pay/${esc(r.runId)}</code> returns 403.</p>`;
  $('#narrative').innerHTML = `${esc(r.narrative.text)}<small>source: ${esc(r.narrative.source)} · report sha256 ${esc(r.reportHash)}</small>`;
  const md = new Blob([r.markdown], { type: 'text/markdown' }); const js = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
  for (const [id, b, ext] of [['#dl-md', md, 'md'], ['#dl-json', js, 'json']]) { const a = $(id); a.href = URL.createObjectURL(b); a.download = `dallopay-${r.runId}.${ext}`; a.setAttribute('aria-disabled', 'false'); }
}

function renderRegistry(data) {
  if (!data?.rows) { $('#registry').innerHTML = `<p class="muted">Registry unavailable${data?.error ? `: ${esc(data.error)}` : ''}</p>`; return; }
  $('#block').textContent = data.block ? `block #${data.block}${data.latencyMs ? ` · ${data.latencyMs} ms` : ''}` : '';
  $('#registry').innerHTML = data.rows.map((r) => `<div class="reg"><span class="uid">SN${r.netuid}</span>
    <div><div class="nm">${esc(r.onchainName || '—')} <span class="muted">(stage ${r.stage})</span></div><div class="rl">${esc(STAGES[r.stage].role)} · ${r.neurons ?? '?'} neurons</div></div>
    <span class="${r.registered && r.match ? 'ok' : 'bad'}">${r.registered ? (r.match ? '✓ on-chain' : '≠ drift') : '✗'}</span></div>`).join('');
}

// Header pills: before a run they only say whether a key is set; after a run they show each stage's real mode.
function renderHealth(h, stages) {
  const label = { live: 'LIVE', partial: 'PARTIAL', fallback: 'FALLBACK', key: 'KEY SET', keyless: 'KEYLESS', na: 'N/A' };
  const pill = (sn, state) => `<span class="pill ${state === 'key' || state === 'keyless' || state === 'na' ? 'partial' : state}">${sn} ${label[state]}</span>`;
  if (replay) { $('#health').innerHTML = '<span class="pill partial">REPLAY · recorded real runs</span>'; return; }
  if (stages) {
    const m = { live: 'live', 'partial-live': 'partial', fallback: 'fallback', 'not-applicable': 'na' };
    $('#health').innerHTML = stages.map((x) => pill(`SN${x.netuid}`, m[x.mode] || 'fallback')).join('');
    return;
  }
  $('#health').innerHTML = [pill('SN64', h.keys.chutes ? 'key' : 'fallback'), pill('SN60', 'keyless'), pill('SN50', 'keyless'),
    pill('SN34', h.keys.bitmind ? 'key' : 'fallback'), pill('SN22', h.keys.desearch ? 'key' : 'fallback'), pill('SN6', 'keyless')].join('');
}

async function run() {
  const text = $('#text').value.trim(); if (!text) return $('#text').focus();
  const btn = $('#run'); btn.disabled = true; btn.textContent = 'Orchestrating 6 subnets…';
  $('#calls').innerHTML = ''; $('#decision').className = 'decision idle'; $('#decision').innerHTML = '<span>Running…</span>';
  const results = {}; renderStages(results);
  const onEvent = (ev) => {
    if (ev.type === 'stage:start') document.getElementById(`stage-${ev.stage}`)?.classList.add('running');
    if (ev.type === 'stage:done') { results[ev.stage] = ev.result; renderStages(results); }
    if (ev.type === 'call') addCall(ev.entry);
    if (ev.type === 'link:start') $('#decision').innerHTML = '<span>Reading the DalloPay payment link…</span>';
    if (ev.type === 'chain') renderRegistry(ev.chain);
    if (ev.type === 'metagraph') renderMetagraph(ev.metagraph);
    if (ev.type === 'consensus') renderConsensus(ev.consensus);
    if (ev.type === 'run:done') { lastReport = window.dalloLastReport = ev.report; renderDecision(ev.report); renderConsensus(ev.report.consensus); renderHealth(null, ev.report.stages); }
    if (ev.type === 'error') { $('#decision').innerHTML = `<span>Error: ${esc(ev.message)}</span>`; }
  };
  try {
    if (replay) await playReplay(text, onEvent);
    else await streamRun({ text, evidenceImage: evidence, settlementHorizonHours: Number($('#horizon').value) }, onEvent);
  } catch (e) { onEvent({ type: 'error', message: e.message }); }
  btn.disabled = false; btn.textContent = 'Run risk orchestration';
}

async function streamRun(body, onEvent) {
  const res = await fetch('/api/settle/stream', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = block.split('\n').find((l) => l.startsWith('data: '));
      if (data) onEvent(JSON.parse(data.slice(6)));
    }
  }
}

async function playReplay(text, onEvent) {
  const rec = replay.runs.find((r) => r.request.text === text) || replay.runs[0];
  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 700)));
  for (const c of rec.calls) { onEvent({ type: 'call', entry: c }); await sleep(60); }
  onEvent({ type: 'chain', chain: { rows: rec.subnets, block: rec.chainBlock } });
  for (const s of rec.stages) { onEvent({ type: 'stage:start', stage: s.stage }); await sleep(s.latencyMs / 3); onEvent({ type: 'stage:done', stage: s.stage, result: s }); }
  onEvent({ type: 'run:done', report: rec });
}

function loadScenario(s) {
  $('#text').value = s.text; $('#horizon').value = String(s.settlementHorizonHours || 24);
  evidence = s.evidenceImage || null; $('#evidence').value = '';
  $('#evidence-state').textContent = evidence ? 'scenario image attached' : 'none attached';
}

$('#evidence').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 6 * 1024 * 1024) { $('#evidence-state').textContent = 'too large (max 6 MB)'; return; }
  const rd = new FileReader(); rd.onload = () => { evidence = rd.result; $('#evidence-state').textContent = `${f.name} · ${(f.size / 1024).toFixed(0)} KB`; }; rd.readAsDataURL(f);
});
$('#run').addEventListener('click', run);
$('#text').addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') run(); });
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('.tabpanel').forEach((p) => { p.hidden = p.id !== `tab-${b.dataset.tab}`; });
}));

(async function init() {
  renderStages();
  let health = null;
  try { const r = await fetch('/api/health'); if (r.ok) health = await r.json(); } catch { /* static host */ }
  if (!health) {
    try { replay = window.DALLOPAY_REPLAY || (await (await fetch('replay.json')).json()); } catch { replay = { runs: [] }; }
    scenarios = replay.runs.map((r) => ({ id: r.scenario, title: r.title, expect: r.expect, text: r.request.text, evidenceImage: null }));
    renderHealth(null);
    if (replay.runs[0]) renderRegistry({ rows: replay.runs[0].subnets, block: replay.runs[0].chainBlock });
  } else {
    renderHealth(health);
    scenarios = await (await fetch('/api/scenarios')).json();
    fetch('/api/subnets').then((r) => r.json()).then(renderRegistry).catch(() => renderRegistry(null));
    fetch('/api/metagraph').then((r) => r.json()).then(renderMetagraph).catch(() => renderMetagraph(null));
  }
  $('#scenarios').innerHTML = scenarios.map((s, i) => `<button class="chip" data-i="${i}">${esc(s.title)}<span class="exp">${esc(s.expect)}</span></button>`).join('');
  $('#scenarios').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) loadScenario(scenarios[b.dataset.i]); });
  if (scenarios[0]) loadScenario(scenarios[0]);
  dallopayBadge(); proofLine();
})();

// ── DalloPay live badge: dallopay.com/api/v1 read through the orchestrator ──
async function dallopayBadge() {
  const el = $('#dp-badge'); const b = el.querySelector('b');
  if (replay) { b.textContent = 'recorded runs'; return; }
  try {
    const r = await (await fetch('/api/dallopay')).json();
    if (!r.ok) throw new Error(r.error || `HTTP ${r.status}`);
    el.className = 'dp-badge live';
    b.textContent = `LIVE · ${r.assetCount} assets · ${r.available ? 'base:usdc rail open' : 'base:usdc rail closed'} · ${r.latencyMs} ms`;
    el.title = `GET ${r.endpoint} → HTTP ${r.status}, apiVersion ${r.apiVersion}. Open payment rails: ${r.openRails.join(', ') || 'none'}`;
  } catch (e) { el.className = 'dp-badge down'; b.textContent = `unreachable (${String(e.message).slice(0, 40)})`; }
}

// ── Fail-Closed Adversarial Replay ──
const LANE = { A: 'A·SN64 Chutes', B: 'B·SN60 Bitsec', C: 'C·SN50 Synth', D: 'D·SN34 BitMind', E: 'E·SN22 Desearch', F: 'F·SN6 Numinous' };
function attackCard(a, st) {
  const span = Math.max(500, st.end || 0, ...Object.values(st.lanes).map((l) => l.done ?? l.start ?? 0));
  const pct = (ms) => `${Math.min(100, (ms / span) * 100).toFixed(2)}%`;
  const lanes = Object.keys(LANE).map((k) => {
    const l = st.lanes[k];
    const bar = l ? `<i class="${l.verdict || ''}${st.freeze && l.done > st.freeze.atMs && l.verdict !== 'VETO' ? ' after' : ''}" style="left:${pct(l.start)};width:${l.done != null ? `max(3px, ${pct(l.done - l.start)})` : '3px'}"></i>` : '';
    const cut = st.freeze ? `<span class="cut" style="left:${pct(st.freeze.atMs)}"></span>` : '';
    const w = mgWeights[STAGES[k].netuid];
    return `<div class="lane"><span class="nm" title="${LANE[k]}">${k}·SN${STAGES[k].netuid}${w != null ? ` ${pctW(w)}` : ''}</span><div class="track">${bar}${cut}</div><span class="t">${l?.done != null ? `${l.verdict === 'VETO' ? '⛔ ' : ''}${l.done} ms` : l ? '…' : ''}</span></div>`;
  }).join('');
  const status = st.freeze ? `FROZEN at ${st.freeze.atMs} ms by SN${st.freeze.netuid} ${esc(st.freeze.subnet)} · ${pctW(st.freeze.stakeWeight)} of stake` : st.report ? esc(st.report.verdict.decision) : 'running…';
  return `<article class="atk ${st.freeze ? 'frozen' : ''}"><h3>${esc(a.title)}</h3><div class="st">${status}</div>${lanes}
    ${st.freeze ? `<div class="why">⛔ ${esc(st.freeze.reason)}</div>` : ''}
    ${st.report?.consensus ? `<div class="hash">stake-weighted: approve ${pctW(st.report.consensus.approveShare)} · veto ${pctW(st.report.consensus.vetoShare)} → ${esc(st.report.consensus.decision)}</div>` : ''}
    ${st.report ? `<div class="hash">decision ${esc(st.report.verdict.decision)} · settlement ${esc(st.report.settlement.status)} · report sha256 ${esc(st.report.reportHash)}</div>` : ''}</article>`;
}

async function adversarialReplay() {
  const btn = $('#attack'); btn.disabled = true; btn.textContent = 'Throwing 3 attacks at 6 subnets…';
  let attacks;
  try { attacks = replay ? null : await (await fetch('/api/adversarial')).json(); } catch { attacks = null; }
  const fz = $('#freeze');
  if (!attacks) { fz.hidden = false; fz.innerHTML = '<span class="meta">The replay needs the live API (npm start or the deployed Worker).</span>'; btn.disabled = false; btn.textContent = '▶ Adversarial Attack Replay'; return; }
  const states = window.dalloReplay = attacks.map(() => ({ lanes: {}, freeze: null, report: null, end: 0 }));
  const t0 = performance.now(); let first = null;
  const draw = () => {
    $('#attack-lanes').innerHTML = attacks.map((a, i) => attackCard(a, states[i])).join('');
    const frozen = states.filter((s) => s.freeze).length;
    fz.hidden = false;
    fz.innerHTML = first
      ? `<div class="big">SETTLEMENT FROZEN · ${frozen}/${attacks.length} attacks stopped</div><div class="meta">first refusal: SN${first.netuid} ${esc(first.subnet)} (${pctW(first.stakeWeight)} of stake) at ${first.atMs} ms (${Math.round(first.wall)} ms after launch) · no x402 payment requirements issued · every other stage still finishes for the audit</div>`
      : `<div class="meta">Running ${attacks.length} attacks × 6 subnets in parallel…</div>`;
  };
  draw();
  await Promise.all(attacks.map((a, i) => streamRun({ text: a.text }, (ev) => {
    const s = states[i];
    if (ev.type === 'stage:start') s.lanes[ev.stage] = { start: ev.atMs ?? 0 };
    if (ev.type === 'stage:done') { const l = s.lanes[ev.stage] || (s.lanes[ev.stage] = { start: 0 }); l.done = ev.atMs ?? 0; l.verdict = ev.result.hardBlock ? 'VETO' : ev.result.review ? 'REVIEW' : 'PASS'; s.end = Math.max(s.end, l.done); }
    if (ev.type === 'metagraph' && ev.metagraph?.weights) mgWeights = ev.metagraph.weights;
    if (ev.type === 'freeze') { s.freeze = ev; if (!first) first = { ...ev, wall: performance.now() - t0 }; }
    if (ev.type === 'run:done') { s.report = ev.report; s.end = Math.max(s.end, ...(ev.report.timeline || []).map((t) => t.doneMs || 0)); }
    if (ev.type === 'error') s.report = { verdict: { decision: 'ERROR' }, settlement: { status: ev.message }, reportHash: '—' };
    draw();
  }).catch((e) => { states[i].report = { verdict: { decision: 'ERROR' }, settlement: { status: e.message }, reportHash: '—' }; draw(); })));
  fz.insertAdjacentHTML('beforeend', '<div class="legend2"><span><i style="background:var(--green)"></i>pass</span><span><i style="background:var(--amber)"></i>review</span><span><i style="background:var(--red)"></i>veto → freeze</span><span><i style="background:var(--green);background-image:repeating-linear-gradient(45deg,rgba(0,0,0,.35) 0 4px,transparent 4px 8px)"></i>finished after the freeze (audit only)</span><span>times are server ms from the run start; on Cloudflare Workers the clock only moves across network calls, so a stage that needed none shows 0 ms</span></div>');
  btn.disabled = false; btn.textContent = '▶ Run the replay again';
}

async function proofLine() {
  try {
    const p = await (await fetch('/api/proofs')).json();
    const link = (x, label) => (x?.txHash ? `<a href="https://sepolia.basescan.org/tx/${esc(x.txHash)}" target="_blank" rel="noopener">${label}</a>` : `${label} (not on-chain yet, <a href="/anchor">anchor</a>)`);
    $('#attack-proof').innerHTML = `On-chain record of a recorded replay: ${link(p.block, 'Base Sepolia block audit log')} (memo ${esc(p.block?.memo || '—')}) · ${link(p.settle, 'Base Sepolia settlement')} · check both from a terminal: <code>curl -sL https://raw.githubusercontent.com/Xx1132/dallopay-bittensor-orchestrator/main/scripts/verify.mjs | node</code>`;
  } catch { /* static host */ }
}
$('#attack').addEventListener('click', adversarialReplay);
