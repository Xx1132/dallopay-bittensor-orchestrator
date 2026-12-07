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

function addCall(c) {
  const tr = document.createElement('tr');
  tr.innerHTML = `<td>${esc(c.at.slice(11, 23))}</td><td>${esc(c.stage)}</td><td class="tgt" title="${esc(c.endpoint)}">${c.netuid ? `SN${c.netuid} ` : ''}${esc(c.subnet)}</td><td>${esc(c.call)}</td>
    <td class="${c.ok ? 'ok' : 'err'}">${c.ok ? c.status : `ERR ${esc(c.status)} ${esc(String(c.error || '').slice(0, 48))}`}</td><td class="num">${c.latencyMs} ms</td>`;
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
    if (ev.type === 'run:done') { lastReport = ev.report; renderDecision(ev.report); renderHealth(null, ev.report.stages); }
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
  }
  $('#scenarios').innerHTML = scenarios.map((s, i) => `<button class="chip" data-i="${i}">${esc(s.title)}<span class="exp">${esc(s.expect)}</span></button>`).join('');
  $('#scenarios').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) loadScenario(scenarios[b.dataset.i]); });
  if (scenarios[0]) loadScenario(scenarios[0]);
})();
