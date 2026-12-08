// Offline tests: every subnet answer is a recorded-shape fake, so the suite needs no network or keys.
// The live smoke run against the real endpoints is `npm run scenarios`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { runSettlement } from '../src/pipeline.js';
import { decide, DEFAULT_POLICY } from '../src/policy.js';
import { toAtomic, verifyTicket, signTicket } from '../src/x402.js';
import { keccak256, toChecksumAddress } from '../src/lib/keccak.js';
import { SCENARIOS, ADVERSARIAL, ADDR, makePng } from '../src/scenarios.js';
import { reportDigest, bundleDigest, settleMemo, blockMemo, memoHex, findMemo, HASHED_KEYS } from '../src/memo.js';
import { quotedRate, fxDeviation } from '../src/subnets/sn50-synth.js';
import { amlIndicators } from '../src/subnets/sn22-desearch.js';
import { poisoningCheck } from '../src/subnets/sn60-bitsec.js';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/server.js';
import { matchEntity } from '../src/subnets/sn6-numinous.js';
import { annualisedVol, _resetRealizedCache } from '../src/subnets/sn50-realized.js';
import { findLink, invoiceFromLink, linkFindings } from '../src/dallopay-link.js';

const LINK_ID = 'a'.repeat(32);
const linkView = (over = {}) => ({ request: {
  id: LINK_ID, url: `https://dallopay.com/pay/${LINK_ID}`, kind: 'ONE_TIME', amountMode: 'FIXED', status: 'OPEN',
  asset: { assetId: 'base:usdc', symbol: 'USDC', decimals: 6, networkId: 'base', networkLabel: 'Base', family: 'evm', native: false, chainId: 8453 },
  amountUnits: '4500000', memo: 'Americano x1', expiresAt: null, createdAt: '2026-12-08T00:00:00Z',
  recipient: { name: 'Nimbus Design Studio', publicId: 'nimbus', trust: { x: null, business: { name: 'Nimbus Design Studio', authority: true } } },
  audience: 'ANYONE', viewer: null, settlement: 'DIRECT', address: ADDR.merchant, busy: false, ...over } });
const COMPANIES = [
  { entity_id: 'e1', name: 'Microsoft', relationships: 120, relationships_last_week: 9, latest_at: '2026-12-01T00:00:00Z' },
  { entity_id: 'e2', name: 'Russia', relationships: 300, relationships_last_week: 20, latest_at: '2026-12-01T00:00:00Z' },
  { entity_id: 'e3', name: 'Visa', relationships: 40, relationships_last_week: 2, latest_at: '2026-12-01T00:00:00Z' },
];
// A 24h path at 5-minute steps with a small deterministic wiggle.
const PATH = Array.from({ length: 289 }, (_, i) => 3000 * (1 + 0.002 * Math.sin(i)));

const KEYS = { chutes: 'k', bitmind: 'k', desearch: 'k', bitsec: '', synth: '' };
const cfgWith = (keys = KEYS) => ({
  ...config,
  stageTimeoutMs: 2000,
  signingSecret: 'test-secret',
  chutes: { ...config.chutes, key: keys.chutes },
  bitsec: { ...config.bitsec, key: keys.bitsec },
  synth: { ...config.synth, key: keys.synth },
  bitmind: { ...config.bitmind, key: keys.bitmind },
  desearch: { ...config.desearch, key: keys.desearch },
});

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Fake fetch routed by host. `over` replaces one route's answer. */
function fakeFetch(over = {}) {
  const seen = [];
  const f = async (url, init = {}) => {
    const u = new URL(url); const body = init.body ? JSON.parse(init.body) : null;
    seen.push({ host: u.host, path: u.pathname, headers: init.headers || {}, body });
    if (over[u.host]) return over[u.host](u, body, init);
    switch (u.host) {
      case 'entrypoint-finney.opentensor.ai:443':
      case 'entrypoint-finney.opentensor.ai': return json({ jsonrpc: '2.0', id: 1, error: { message: 'offline test: chain not faked' } });
      case 'llm.chutes.ai': {
        const isInvoice = !!body.response_format;
        const content = isInvoice
          ? JSON.stringify(over.invoice || { invoice_id: 'INV-2026-1207', payee_name: 'Nimbus Design Studio', payee_address: ADDR.merchant, amount: 1250, invoice_currency: 'USD', settlement_token: 'USDC', chain: 'base', memo: 'INV-2026-1207 brand refresh', line_items: [] })
          : 'Approved: all five subnet stages returned low risk.';
        return json({ model: 'fake-model', choices: [{ message: { content } }] });
      }
      case 'bitsec.ai': return json([{ name: 'Superposition', platform: 'code4rena', project_key: 'c4_superposition' }]);
      case 'mainnet.base.org': return json({ jsonrpc: '2.0', id: 1, result: body.method === 'eth_getCode' ? '0x' : '0x0' });
      case 'api.coingecko.com': return json({ 'usd-coin': { usd: 0.9999, eur: 0.92, krw: 1380 }, ethereum: { usd: 3000 } });
      case 'api.synthdata.co':
        if (u.pathname === '/validation/prompts') return json({ start_times: ['2026-11-23T00:00:00Z', '2026-11-24T00:00:00Z'] });
        if (u.pathname === '/validation/realized-path') return json({ real_prices: PATH });
        return json([{ neuron_uid: 255, rewards: 0.1, updated_at: new Date().toISOString() }]);
      case 'api.numinouslabs.io':
        if (u.pathname.endsWith('/graph/companies')) return json({ companies: COMPANIES });
        if (u.pathname.endsWith('/dkg/rounds')) return json({ rounds: [{ id: 'r9', status: 'scored' }] });
        if (u.pathname.includes('/forecasts')) return json({ forecasts: [{ question: { entity: 'Microsoft' }, statements: [{ statement: { head: 'Microsoft', relation: 'partners_with', tail: 'OpenAI' }, status: 'resolved' }] }] });
        return json({ ok: true });
      case 'dallopay.com':
        if (u.pathname === '/api/v1/assets') return json({ apiVersion: '1', data: { operation: 'payment', assets: over.rail || [{ assetId: 'base:usdc', available: true }, { assetId: 'ethereum:usdc', available: false }] } });
        return over.link ? over.link(u) : json(linkView());
      case 'api.bitmind.ai': return json({ isAI: false, confidence: 0.97, similarity: 0.02 });
      case 'api.desearch.ai': return json({ results: [{ title: 'Nimbus Design Studio portfolio', url: 'https://example.com/nimbus', highlights: ['brand identity work'] }], cost_usd: 0.003 });
      default: return json({ error: `unrouted ${u.host}` }, 404);
    }
  };
  f.seen = seen;
  return f;
}

const clean = { ...SCENARIOS.find((s) => s.id === 'clean') };
const forged = SCENARIOS.find((s) => s.id === 'forged');
// Any image works here: the fake SN34 answers "authentic" unless a test overrides it.
clean.evidenceImage = `data:image/png;base64,${Buffer.from(makePng()).toString('base64')}`;

test('keccak256 and EIP-55 match known vectors', () => {
  assert.equal(keccak256(''), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
  assert.equal(keccak256('abc'), '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
  assert.equal(toChecksumAddress('0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'), '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913');
});

test('six distinct subnets each run their own stage, live, with logged latency', async () => {
  _resetRealizedCache();
  const fetch = fakeFetch();
  const r = await runSettlement({ text: clean.text, evidenceImage: clean.evidenceImage }, { cfg: cfgWith(), fetch });
  assert.deepEqual(r.stages.map((s) => s.netuid), [64, 60, 50, 34, 22, 6]);
  assert.equal(new Set(r.stages.map((s) => s.netuid)).size, 6);
  for (const s of r.stages) assert.ok(['live', 'partial-live'].includes(s.mode), `${s.stage} ran ${s.mode}: ${s.fallbackReason}`);
  for (const host of ['llm.chutes.ai', 'bitsec.ai', 'api.synthdata.co', 'api.bitmind.ai', 'api.desearch.ai', 'api.numinouslabs.io']) {
    assert.ok(fetch.seen.some((c) => c.host === host), `no call to ${host}`);
  }
  for (const c of r.calls) assert.ok(Number.isInteger(c.latencyMs) && c.latencyMs >= 0);
  assert.equal(r.verdict.decision, 'APPROVE');
  assert.equal(r.settlement.status, 'AUTHORISED');
  assert.equal(r.settlement.x402.accepts[0].maxAmountRequired, '1250000000');
  assert.equal(r.settlement.x402.accepts[0].payTo, ADDR.merchant);
  assert.ok(verifyTicket(r.settlement.ticket, 'test-secret'));
  assert.equal(r.narrative.source, 'SN64 Chutes · fake-model');
  assert.match(r.markdown, /\| E \| 22 \|/);
  assert.match(r.markdown, /\| F \| 6 \|/);
  // SN50 realized path was used for the market regime (keyless validator data).
  assert.ok(fetch.seen.some((c) => c.path === '/validation/realized-path'));
  assert.equal(r.stages.find((s) => s.stage === 'C').output.regime, 'normal');
});

test('subnet auth headers follow each API: Bearer for Chutes/BitMind, raw key + User-Agent for Desearch', async () => {
  const fetch = fakeFetch();
  await runSettlement({ text: clean.text, evidenceImage: clean.evidenceImage }, { cfg: cfgWith(), fetch });
  const h = (host) => fetch.seen.find((c) => c.host === host).headers;
  assert.equal(h('llm.chutes.ai').authorization, 'Bearer k');
  assert.equal(h('api.bitmind.ai').authorization, 'Bearer k');
  assert.equal(h('api.desearch.ai').authorization, 'k');
  assert.ok(h('api.desearch.ai')['user-agent']);
  const d = fetch.seen.find((c) => c.host === 'api.desearch.ai').body;
  assert.equal(typeof d.query, 'string');
  assert.equal(d.count, 10);
});

test('SN34 AI-generated verdict blocks settlement and issues no x402 requirements', async () => {
  const fetch = fakeFetch({
    'api.bitmind.ai': () => json({ isAI: true, confidence: 0.93 }),
    invoice: { invoice_id: 'INV-5531', payee_name: 'Brightline Catering', payee_address: ADDR.forged, amount: 3400, invoice_currency: 'USD', settlement_token: 'USDC', chain: 'base', memo: 'INV-5531 catering' },
  });
  const r = await runSettlement({ text: forged.text, evidenceImage: forged.evidenceImage }, { cfg: cfgWith(), fetch });
  assert.equal(r.verdict.decision, 'BLOCK');
  assert.ok(r.verdict.reasons.some((x) => x.includes('SN34')));
  assert.equal(r.settlement.status, 'BLOCKED');
  assert.equal(r.settlement.x402, null);
});

test('SN22 sanctions media about the payee holds the payment for review', async () => {
  const fetch = fakeFetch({
    'api.desearch.ai': () => json({ results: [{ title: 'Nimbus Design Studio added to OFAC SDN list', url: 'https://example.com/ofac', highlights: ['Treasury sanctioned Nimbus'] }] }),
  });
  const r = await runSettlement({ text: clean.text, evidenceImage: clean.evidenceImage }, { cfg: cfgWith(), fetch });
  assert.equal(r.verdict.decision, 'REVIEW');
  assert.ok(r.verdict.reviews.some((x) => x.includes('SN22')));
  assert.equal(r.settlement.status, 'HELD_FOR_REVIEW');
});

test('an address the SN64 model invents is dropped, so the request is blocked', async () => {
  const fetch = fakeFetch({ invoice: { payee_name: 'Nimbus Design Studio', payee_address: '0x1111111111111111111111111111111111111111', amount: 50, invoice_currency: 'USD', settlement_token: 'USDC', chain: 'base' } });
  const r = await runSettlement({ text: 'Pay Nimbus Design Studio 50 USDC on base for invoice INV-1' }, { cfg: cfgWith(), fetch });
  assert.equal(r.invoice.payee_address, null);
  assert.equal(r.verdict.decision, 'BLOCK');
});

test('with the network down every stage says fallback, never live, and the run still decides', async () => {
  const down = async () => { throw new TypeError('fetch failed'); };
  const r = await runSettlement({ text: clean.text, evidenceImage: clean.evidenceImage }, { cfg: cfgWith(), fetch: down });
  for (const s of r.stages) assert.equal(s.mode, 'fallback', `${s.stage} said ${s.mode}`);
  for (const s of r.stages) assert.ok(s.fallbackReason);
  assert.equal(r.verdict.liveStages, 0);
  assert.ok(['APPROVE', 'REVIEW', 'BLOCK'].includes(r.verdict.decision));
  assert.ok(r.calls.every((c) => c.ok === false));
  assert.match(r.narrative.source, /^template/);
});

test('STRICT_LIVE turns any fallback stage into a review', async () => {
  const r = await runSettlement({ text: clean.text, evidenceImage: clean.evidenceImage }, { cfg: { ...cfgWith({ ...KEYS, desearch: '' }), strictLive: true }, fetch: fakeFetch() });
  assert.equal(r.verdict.decision, 'REVIEW');
  assert.ok(r.verdict.reviews.some((x) => x.startsWith('STRICT_LIVE') && x.includes('SN22')));
});

test('SN60 memo check: a plain memo is clean; hidden/bidi characters and approve() calldata are flagged', async () => {
  const { analyseMemo } = await import('../src/subnets/sn60-bitsec.js');
  assert.equal(analyseMemo('INV-2026-1207 brand refresh', { invoice_id: 'INV-2026-1207' }).findings.length, 0);
  const rlo = String.fromCharCode(0x202e); const zwsp = String.fromCharCode(0x200b);
  assert.ok(analyseMemo(`INV-1 ${rlo}evil`, {}).findings.some((f) => f.sev === 'high'));
  assert.ok(analyseMemo(`INV-1${zwsp}`, {}).findings.some((f) => f.sev === 'high'));
  const inj = SCENARIOS.find((s) => s.id === 'memo-injection').text.split('memo: ')[1];
  assert.ok(analyseMemo(inj, {}).hardBlock);
});

test('policy: hard block wins, thresholds and auto-approve cap apply', () => {
  const st = (stage, risk, extra = {}) => ({ stage, netuid: 1, subnet: 'x', mode: 'live', risk, ...extra });
  assert.equal(decide([st('A', 0), st('B', 0, { hardBlock: 'bad' })]).decision, 'BLOCK');
  assert.equal(decide([st('B', 1), st('E', 1), st('C', 1)]).decision, 'BLOCK');
  assert.equal(decide([st('B', 0.8), st('E', 0.8)]).decision, 'REVIEW');
  assert.equal(decide([st('B', 0)], { amountUsd: DEFAULT_POLICY.maxAutoApproveUsd + 1 }).decision, 'REVIEW');
  assert.equal(decide([st('B', 0)]).decision, 'APPROVE');
});

test('x402: atomic units without float error; a tampered or expired ticket fails', () => {
  assert.equal(toAtomic('0.1', 6), '100000');
  assert.equal(toAtomic(1250, 6), '1250000000');
  assert.equal(toAtomic('19.999999', 6), '19999999');
  const exp = new Date(Date.now() + 60000).toISOString();
  const t = signTicket({ runId: 'r', payTo: ADDR.merchant, amount: '1', expiresAt: exp }, 's');
  assert.ok(verifyTicket(t, 's'));
  assert.equal(verifyTicket({ ...t, payload: { ...t.payload, payTo: ADDR.sanctioned } }, 's'), false);
  assert.equal(verifyTicket(t, 'other'), false);
  assert.equal(verifyTicket(signTicket({ expiresAt: new Date(Date.now() - 1).toISOString() }, 's'), 's'), false);
});

test('server: health, input validation, unknown runs, static UI', async () => {
  const srv = createApp().listen(0);
  await new Promise((r) => srv.once('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const h = await (await fetch(`${base}/api/health`)).json();
    assert.equal(h.ok, true);
    assert.deepEqual(Object.keys(h.keys).sort(), ['bitmind', 'bitsec', 'chutes', 'desearch', 'numinous', 'synth']);
    const bad = await fetch(`${base}/api/settle`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"text":"x"}' });
    assert.equal(bad.status, 400);
    const img = await fetch(`${base}/api/settle`, { method: 'POST', body: JSON.stringify({ text: 'Pay someone 10 USDC please', evidenceImage: 'file:///etc/passwd' }) });
    assert.equal(img.status, 400);
    assert.equal((await fetch(`${base}/api/pay/nope`)).status, 404);
    assert.equal((await fetch(`${base}/api/report/nope`)).status, 404);
    const ui = await fetch(`${base}/`);
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /DalloPay/);
    assert.equal((await fetch(`${base}/..%2Fsrc%2Fconfig.js`)).status === 200, false);
    assert.equal((await fetch(`${base}/api/scenarios`)).status, 200);
  } finally { srv.close(); }
});

test('SN50: annualised volatility from a 5-minute path', () => {
  assert.equal(annualisedVol([1, 2]), null);
  assert.equal(annualisedVol(Array(50).fill(100)), 0);
  const v = annualisedVol(PATH);
  assert.ok(v > 0.1 && v < 2, `vol ${v}`);
});

test('SN6: payee names are matched to graph entities as whole words', () => {
  assert.equal(matchEntity('Microsoft Azure Billing Ltd', COMPANIES).name, 'Microsoft');
  assert.equal(matchEntity('Visage Studio', COMPANIES), null);
  assert.equal(matchEntity('Nimbus Design Studio', COMPANIES), null);
  assert.equal(matchEntity('Russia Trade House', COMPANIES).name, 'Russia');
});

test('SN6: an invoice that claims to be a tracked enterprise is held for review (BEC pattern)', async () => {
  const fetch = fakeFetch({ invoice: { invoice_id: 'INV-77', payee_name: 'Microsoft Azure Billing', payee_address: ADDR.merchant, amount: 1800, invoice_currency: 'USD', settlement_token: 'USDC', chain: 'base', memo: 'INV-77', line_items: [] } });
  const text = `Pay Microsoft Azure Billing 1,800 USDC on base to ${ADDR.merchant} for INV-77, memo: INV-77`;
  const r = await runSettlement({ text }, { cfg: cfgWith(), fetch });
  const F6 = r.stages.find((s) => s.stage === 'F');
  assert.equal(F6.mode, 'live');
  assert.match(F6.review, /Microsoft/);
  assert.ok(F6.signals.some((s) => /partners_with/.test(s)));
  assert.equal(r.verdict.decision, 'REVIEW');
  assert.equal(r.settlement.x402, null);
});

test('DalloPay link: the public view becomes the invoice, no LLM call, gates apply', async () => {
  assert.equal(findLink(`pay this https://dallopay.com/pay/${LINK_ID} today`), LINK_ID);
  assert.equal(findLink('https://evil.example/pay/' + LINK_ID), null);
  const inv = invoiceFromLink(linkView().request);
  assert.equal(inv.amount, 4.5);
  assert.equal(inv.invoice_currency, 'USD');
  assert.equal(inv.payee_address, ADDR.merchant);
  assert.deepEqual(linkFindings(inv).map((f) => f.sev), ['info']);
  assert.equal(invoiceFromLink(linkView({ amountMode: 'OPEN', amountUnits: null }).request, 'send 25 USDC').amount, 25);
  assert.ok(linkFindings(invoiceFromLink(linkView({ status: 'PAID' }).request)).some((f) => f.sev === 'critical'));

  const fetch = fakeFetch();
  const r = await runSettlement({ text: `Please settle https://dallopay.com/pay/${LINK_ID}`, evidenceImage: clean.evidenceImage }, { cfg: cfgWith(), fetch });
  const A = r.stages.find((s) => s.stage === 'A');
  assert.equal(A.mode, 'not-applicable');
  assert.ok(fetch.seen.some((c) => c.host === 'dallopay.com' && c.path === `/api/pay/${LINK_ID}`));
  assert.ok(!fetch.seen.some((c) => c.host === 'llm.chutes.ai' && c.body?.response_format), 'invoice was not sent to an LLM');
  assert.equal(r.invoice.dallopay.id, LINK_ID);
  assert.equal(r.request.dallopayLink, LINK_ID);
  assert.equal(r.verdict.decision, 'APPROVE');
  assert.equal(r.settlement.x402.accepts[0].maxAmountRequired, '4500000');

  const paid = await runSettlement({ text: `settle https://dallopay.com/pay/${LINK_ID}` }, { cfg: cfgWith(), fetch: fakeFetch({ link: () => json(linkView({ status: 'PAID' })) }) });
  assert.equal(paid.verdict.decision, 'BLOCK');
  assert.ok(paid.verdict.reasons.some((x) => /PAID/.test(x)));

  const gone = await runSettlement({ text: `settle https://dallopay.com/pay/${LINK_ID}` }, { cfg: cfgWith(), fetch: fakeFetch({ link: () => json({ error: 'not found' }, 404) }) });
  assert.ok(gone.stages[0].signals.some((s) => /could not be read/.test(s)));
});

test('SN50: with the spot feed down an ETH invoice is valued from the SN50 path, and an unknown value is held', async () => {
  const fx = SCENARIOS.find((s) => s.id === 'fx-volatile');
  const down = { 'api.coingecko.com': () => json({ status: { error_code: 429 } }, 429) };
  _resetRealizedCache();
  const r = await runSettlement({ text: fx.text, settlementHorizonHours: 72 }, { cfg: cfgWith({ ...KEYS, chutes: '' }), fetch: fakeFetch(down) });
  const C = r.stages.find((s) => s.stage === 'C');
  assert.ok(Math.abs(C.output.amountUsd - 4.2 * PATH[PATH.length - 1]) < 1, `amountUsd ${C.output.amountUsd}`);
  assert.ok(C.signals.some((s) => /SN50 realized path's last ETH price/.test(s)));
  assert.notEqual(r.verdict.decision, 'APPROVE');

  _resetRealizedCache();
  const noSynth = { ...down, 'api.synthdata.co': () => json({ message: 'down' }, 503) };
  const u = await runSettlement({ text: fx.text, settlementHorizonHours: 72 }, { cfg: cfgWith({ ...KEYS, chutes: '' }), fetch: fakeFetch(noSynth) });
  assert.equal(u.verdict.decision, 'REVIEW');
  assert.ok(u.verdict.reviews.some((x) => /USD value of 4.2 ETH unknown/.test(x)));
});

test('call log masks account identifiers in error bodies', async () => {
  const deposit = '5' + 'Fakeaccount'.padEnd(47, 'Z');
  const fetch = fakeFetch({ 'llm.chutes.ai': () => json({ detail: { message: `Quota exceeded, send tao to ${deposit}` } }, 402) });
  const r = await runSettlement({ text: clean.text }, { cfg: cfgWith(), fetch });
  assert.ok(!JSON.stringify(r).includes(deposit));
  assert.ok(!r.markdown.includes(deposit));
});

test('DalloPay link: a lower-cased address from the API gets its EIP-55 form', () => {
  const inv = invoiceFromLink(linkView({ address: ADDR.merchant.toLowerCase() }).request);
  assert.equal(inv.payee_address, ADDR.merchant);
});

// ── Fail-Closed Adversarial Replay ──
const noLlm = () => cfgWith({ ...KEYS, chutes: '' }); // the regex parser reads the attack text as written

test('Adversarial Replay: each attack is frozen by the subnet that catches it, before the run ends', async () => {
  _resetRealizedCache();
  const runs = await Promise.all(ADVERSARIAL.map(async (a) => {
    const events = [];
    const r = await runSettlement({ text: a.text }, { cfg: noLlm(), fetch: fakeFetch(), emit: (e) => events.push(e) });
    return { a, r, events };
  }));
  for (const { a, r, events } of runs) {
    assert.equal(r.verdict.decision, 'BLOCK', a.id);
    assert.equal(r.freeze?.stage, a.catches, `${a.id} frozen by ${r.freeze?.stage}: ${r.freeze?.reason}`);
    assert.equal(r.settlement.status, 'BLOCKED'); assert.equal(r.settlement.x402, null); assert.equal(r.settlement.ticket, null);
    assert.equal(new Set(r.stages.map((s) => s.netuid)).size, 6, 'all six subnets still ran for the audit');
    const vetoes = r.timeline.filter((t) => t.verdict === 'VETO');
    assert.equal(vetoes.length, 1, `${a.id}: exactly one subnet refuses`);
    assert.equal(r.freeze.atMs, vetoes[0].doneMs);
    const types = events.map((e) => e.type);
    assert.ok(types.indexOf('freeze') < types.indexOf('run:done'), 'freeze is announced before the run ends');
    assert.equal(events.filter((e) => e.type === 'freeze').length, 1);
  }
});

test('attack detectors: poisoned look-alike address, AML layering language, a manipulated FX rate', () => {
  assert.equal(poisoningCheck({ payee_name: 'Nimbus Design Studio', payee_address: ADDR.poisoned }).sev, 'critical');
  assert.equal(poisoningCheck({ payee_name: 'Nimbus Design Studio', payee_address: ADDR.merchant }), null);
  assert.equal(poisoningCheck({ payee_name: 'Nimbus Design Studio', payee_address: ADDR.fx }).sev, 'high', 'a known payee on a brand-new address is flagged, not blocked');
  assert.equal(poisoningCheck({ payee_name: 'Someone Else', payee_address: ADDR.fx }), null);
  assert.deepEqual(amlIndicators('Pay Nimbus 1,250 USDC for a brand refresh'), []);
  assert.ok(amlIndicators(ADVERSARIAL.find((a) => a.attack === 'laundering').text).length >= 2);
  assert.deepEqual(quotedRate('at the agreed rate 1 ETH = 4,850 USDC'), { asset: 'ETH', price: 4850, quote: 'USDC', text: '1 ETH = 4,850 USDC' });
  assert.equal(quotedRate('rate 3,010 USDC/ETH').price, 3010);
  assert.equal(quotedRate('Pay 1,250 USDC to Nimbus'), null);
  assert.equal(fxDeviation({ text: 'x', price: 4850 }, 3000).severity, 'block');
  assert.equal(fxDeviation({ text: 'x', price: 3200 }, 3000).severity, 'review');
  assert.equal(fxDeviation({ text: 'x', price: 3030 }, 3000).severity, 'ok');
});

test('report hash: recomputable from the returned report; the SN64 narrative call is kept outside it', async () => {
  _resetRealizedCache();
  const r = await runSettlement({ text: clean.text }, { cfg: cfgWith(), fetch: fakeFetch() });
  const wire = JSON.parse(JSON.stringify(r));
  assert.equal(reportDigest(wire), r.reportHash);
  assert.equal(r.narrativeCalls.length, 1, 'the narrative call is listed apart');
  assert.deepEqual(Object.keys(Object.fromEntries(HASHED_KEYS.map((k) => [k, 1]))), HASHED_KEYS);
  assert.notEqual(reportDigest({ ...wire, verdict: { ...wire.verdict, decision: 'APPROVE', composite: 0 } }), r.reportHash, 'editing the verdict changes the hash');
});

test('DalloPay api/v1: an open base:usdc rail lets a clean invoice settle; a closed rail holds it', async () => {
  _resetRealizedCache();
  const open = await runSettlement({ text: clean.text }, { cfg: cfgWith(), fetch: fakeFetch() });
  assert.equal(open.dallopayRail.ok, true); assert.equal(open.dallopayRail.available, true); assert.equal(open.verdict.decision, 'APPROVE');
  const closed = await runSettlement({ text: clean.text }, { cfg: cfgWith(), fetch: fakeFetch({ rail: [{ assetId: 'base:usdc', available: false }] }) });
  assert.equal(closed.verdict.decision, 'REVIEW');
  assert.ok(closed.verdict.reviews.some((x) => x.includes('base:usdc')));
  const down = await runSettlement({ text: clean.text }, { cfg: cfgWith(), fetch: fakeFetch({ 'dallopay.com': () => json({ error: 'down' }, 503) }) });
  assert.equal(down.dallopayRail.ok, false); assert.equal(down.verdict.decision, 'APPROVE', 'DalloPay being unreachable alone does not hold a payment the subnets approved');
});

test('on-chain memos: found even when nested in a smart-account call; bundle digest is order-bound', () => {
  const m = settleMemo('run-1', 'ab'.repeat(32));
  const nested = '0xb61d27f6' + '00'.repeat(64) + memoHex(m).slice(2) + '00'.repeat(20);
  assert.equal(findMemo(nested), m);
  assert.equal(findMemo('0xa9059cbb' + '00'.repeat(64)), null);
  const b = blockMemo(bundleDigest(['a', 'b', 'c']), ['SN60', 'SN22', 'SN50']);
  assert.match(b, /^DPO1\|BLOCK\|adversarial-replay\|[0-9a-f]{64}\|SN60,SN22,SN50$/);
  assert.notEqual(bundleDigest(['a', 'b', 'c']), bundleDigest(['c', 'b', 'a']));
});

test('verify.mjs hashes the same bytes as the server (its copy of the hashed keys matches)', () => {
  const src = readFileSync(new URL('../scripts/verify.mjs', import.meta.url), 'utf8');
  const keys = JSON.parse(src.match(/const HASHED_KEYS = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  assert.deepEqual(keys, HASHED_KEYS);
  assert.ok(!/\brequire\(|^import /m.test(src), 'no imports: it must run both as a file and piped into node');
});

test('SN50 FX check: with CoinGecko refusing (as it does a Worker), the Coinbase spot still blocks a manipulated rate', async () => {
  _resetRealizedCache();
  const fx = ADVERSARIAL.find((a) => a.attack === 'fx-manipulation');
  const fetch = fakeFetch({
    'api.coingecko.com': () => json({ status: { error_code: 429 } }, 429),
    'api.coinbase.com': (u) => json({ data: { amount: u.pathname.includes('ETH-USD') ? '1440.10' : '1.0001' } }),
  });
  const r = await runSettlement({ text: fx.text }, { cfg: noLlm(), fetch });
  assert.equal(r.verdict.decision, 'BLOCK');
  assert.equal(r.freeze.stage, 'C');
  assert.match(r.freeze.reason, /vs spot \$1440\.10/);
});
