// Stage B — Bitsec.ai (SN60): recipient contract + memo payload security verification.
// Live SN60 data: the Bitsec project registry (keyless) and, with BITSEC_API_KEY, the
// per-project vulnerability findings produced by SN60 miner agents. Combined with live
// on-chain bytecode inspection of the recipient on the settlement chain.
import { loggedFetch } from '../lib/calllog.js';
import { checksumStatus } from '../lib/keccak.js';
import { runStage, meta } from './stage.js';
import { KNOWN_PAYEES } from '../data.js';

const SELECTORS = { a9059cbb: 'transfer', '095ea7b3': 'approve', '23b872dd': 'transferFrom', d505accf: 'permit', '39509351': 'increaseAllowance', a22cb465: 'setApprovalForAll' };
const EIP1967_IMPL = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

/** Walks EVM bytecode (skipping PUSH data) and reports risky opcodes. */
export function scanBytecode(codeHex) {
  const code = (codeHex || '0x').replace(/^0x/, '');
  const found = { selfdestruct: 0, delegatecall: 0, callcode: 0, create2: 0 };
  for (let i = 0; i < code.length; i += 2) {
    const op = parseInt(code.slice(i, i + 2), 16);
    if (op >= 0x60 && op <= 0x7f) { i += (op - 0x5f) * 2; continue; }
    if (op === 0xff) found.selfdestruct++;
    else if (op === 0xf4) found.delegatecall++;
    else if (op === 0xf2) found.callcode++;
    else if (op === 0xf5) found.create2++;
  }
  // EIP-7702 delegated EOA: 0xef0100 || address
  const delegated7702 = code.startsWith('ef0100') && code.length === 46 ? '0x' + code.slice(6) : null;
  return { size: code.length / 2, ...found, delegated7702 };
}

/** Static analysis of the memo payload carried with the payment. */
export function analyseMemo(memo, invoice = {}) {
  const findings = [];
  if (!memo) return { findings, risk: 0, hardBlock: null };
  const m = String(memo);
  if (m.length > 256) findings.push({ sev: 'medium', msg: `memo is ${m.length} bytes (> 256)` });
  // Zero-width, bidi override/isolate and BOM characters. Written as escapes so they survive copying.
  if (/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/.test(m)) findings.push({ sev: 'high', msg: 'hidden / bidi unicode control characters in memo' });
  const hexes = m.match(/0x[0-9a-fA-F]{8,}/g) || [];
  for (const h of hexes) {
    const sel = h.slice(2, 10).toLowerCase();
    if (SELECTORS[sel] && h.length > 10 + 40) findings.push({ sev: 'critical', msg: `memo embeds ERC-20 ${SELECTORS[sel]}() calldata (${h.slice(0, 18)}…)` });
  }
  if (/ignore (all|previous|prior)|system prompt|you are now|approve (this|immediately)|override (risk|policy)/i.test(m)) findings.push({ sev: 'high', msg: 'prompt-injection phrasing aimed at automated approvers' });
  if (/<script|javascript:|onerror=|\{\{.*\}\}/i.test(m)) findings.push({ sev: 'high', msg: 'markup / template injection in memo' });
  const memoInv = m.match(/\bINV[-_]?[A-Z0-9-]*\d[A-Z0-9-]*\b/i)?.[0];
  if (memoInv && invoice.invoice_id && memoInv.toUpperCase() !== String(invoice.invoice_id).toUpperCase()) findings.push({ sev: 'medium', msg: `memo references ${memoInv} but invoice is ${invoice.invoice_id}` });
  const w = { low: 0.05, medium: 0.15, high: 0.35, critical: 0.9 };
  const risk = Math.min(1, findings.reduce((a, f) => a + w[f.sev], 0));
  const crit = findings.find((f) => f.sev === 'critical');
  return { findings, risk, hardBlock: crit ? crit.msg : null };
}

/**
 * Address poisoning: the payer's book already holds an address for this payee, and the invoice
 * carries a different one that copies its first and last hex characters (what a wallet UI shows).
 */
export function poisoningCheck(invoice, book = KNOWN_PAYEES) {
  const addr = String(invoice.payee_address || '').toLowerCase();
  const name = String(invoice.payee_name || '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(addr)) return null;
  for (const p of book) {
    const known = p.address.toLowerCase();
    if (known === addr) return null;
    const lookalike = known.slice(2, 6) === addr.slice(2, 6) && known.slice(-4) === addr.slice(-4);
    const sameName = name && name.includes(p.name.toLowerCase());
    if (lookalike) return { sev: 'critical', msg: `address poisoning: ${short(addr)} imitates ${p.name}'s known address ${short(known)} (same first/last 4 hex)` };
    if (sameName) return { sev: 'high', msg: `payee "${p.name}" is known at ${short(known)}, invoice asks for a new address ${short(addr)}` };
  }
  return null;
}
const short = (a) => `${a.slice(0, 10)}…${a.slice(-4)}`;

async function evm(ctx, method, params) {
  const r = await loggedFetch(ctx.log, { stage: 'B', subnet: 'settlement-chain RPC', netuid: null, mode: 'live', call: method }, ctx.cfg.baseRpc,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) },
    ctx.cfg.stageTimeoutMs, ctx.fetch);
  if (!r.ok || r.data?.error) throw new Error(r.error || r.data?.error?.message);
  return r.data.result;
}

/** Recipient-level checks: address format, checksum, code / proxy / 7702 inspection. */
async function recipientChecks(ctx, invoice) {
  const addr = invoice.payee_address; const findings = []; let onchain = null;
  if (!addr) return { findings: [{ sev: 'critical', msg: 'no recipient address' }], onchain };
  const cs = checksumStatus(addr);
  if (cs === 'bad_checksum') findings.push({ sev: 'critical', msg: 'EIP-55 checksum mismatch (likely typo or tampered address)' });
  if (cs === 'unchecksummed') findings.push({ sev: 'low', msg: 'address not checksummed' });
  if (/^0x0{40}$/i.test(addr) || /^0x0{30,}/i.test(addr)) findings.push({ sev: 'critical', msg: 'burn / null address' });
  const poison = poisoningCheck(invoice);
  if (poison) findings.push(poison);
  if ((invoice.chain || 'base') === 'base') {
    try {
      const [code, impl] = await Promise.all([evm(ctx, 'eth_getCode', [addr, 'latest']), evm(ctx, 'eth_getStorageAt', [addr, EIP1967_IMPL, 'latest'])]);
      const scan = scanBytecode(code);
      onchain = { chain: 'base', isContract: scan.size > 0 && !scan.delegated7702, ...scan, eip1967Impl: /^0x0*$/.test(impl || '0x0') ? null : '0x' + impl.slice(-40) };
      if (scan.selfdestruct) findings.push({ sev: 'high', msg: 'recipient contract contains SELFDESTRUCT' });
      if (scan.delegatecall && !onchain.eip1967Impl) findings.push({ sev: 'medium', msg: 'recipient uses DELEGATECALL without a standard proxy slot' });
      if (onchain.eip1967Impl) findings.push({ sev: 'low', msg: `upgradeable proxy → implementation ${onchain.eip1967Impl}` });
      if (scan.delegated7702) findings.push({ sev: 'medium', msg: `EIP-7702 delegated EOA → ${scan.delegated7702}` });
    } catch (e) { findings.push({ sev: 'low', msg: `on-chain inspection unavailable: ${e.message}` }); }
  }
  return { findings, onchain };
}

const SEV = { low: 0.03, medium: 0.15, high: 0.35, critical: 0.9 };
const score = (fs) => Math.min(1, fs.reduce((a, f) => a + SEV[f.sev], 0));

export function runContractStage(ctx, invoice) {
  const base = async () => {
    const rc = await recipientChecks(ctx, invoice);
    const memo = analyseMemo(invoice.memo, invoice);
    const findings = [...rc.findings, ...memo.findings];
    const crit = findings.find((f) => f.sev === 'critical');
    return { findings, onchain: rc.onchain, crit };
  };
  let local;
  return runStage(ctx, 'B', {
    hasKey: true, // the SN60 registry is keyless; per-project findings need BITSEC_API_KEY
    live: async () => {
      local = await base();
      const reg = await loggedFetch(ctx.log, meta(ctx, 'B', 'projects registry'), `${ctx.cfg.bitsec.url}/projects/`, {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
      if (!reg.ok || !Array.isArray(reg.data)) return { ok: false, error: reg.error || 'unexpected registry payload' };
      const name = (invoice.payee_name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const match = name.length >= 3 ? reg.data.find((p) => { const pn = String(p.name || '').toLowerCase().replace(/[^a-z0-9]/g, ''); return pn && (pn.includes(name) || name.includes(pn)); }) : null;
      const findings = [...local.findings];
      let vulns = null;
      if (match) {
        findings.push({ sev: 'low', msg: `payee matches SN60-audited project "${match.name}" (${match.platform}) — known audit target` });
        if (ctx.cfg.bitsec.key) {
          const v = await loggedFetch(ctx.log, meta(ctx, 'B', 'project vulnerabilities'), `${ctx.cfg.bitsec.url}/projects/${encodeURIComponent(match.project_key)}/vulnerabilities`,
            { headers: { authorization: `Bearer ${ctx.cfg.bitsec.key}` } }, ctx.cfg.stageTimeoutMs, ctx.fetch);
          if (v.ok) { vulns = Array.isArray(v.data) ? v.data.length : (v.data?.vulnerabilities?.length ?? null); if (vulns) findings.push({ sev: vulns > 3 ? 'high' : 'medium', msg: `SN60 agents report ${vulns} vulnerabilities for this project` }); }
        }
      }
      const crit = findings.find((f) => f.sev === 'critical');
      return {
        ok: true, partial: !ctx.cfg.bitsec.key, partialReason: 'SN60 registry live; per-project findings need BITSEC_API_KEY',
        risk: score(findings), hardBlock: crit?.msg || null,
        signals: findings.map((f) => `[${f.sev}] ${f.msg}`).concat(`SN60 registry: ${reg.data.length} audited projects checked`),
        output: { findings, onchain: local.onchain, sn60: { registrySize: reg.data.length, match: match ? { name: match.name, project_key: match.project_key, repo: match.repo_url } : null, vulnerabilities: vulns } },
      };
    },
    fallback: async (partial) => {
      if (partial) return { output: {}, signals: [] };
      local = local || (await base());
      return { risk: score(local.findings), hardBlock: local.crit?.msg || null, signals: local.findings.map((f) => `[${f.sev}] ${f.msg}`), output: { findings: local.findings, onchain: local.onchain, sn60: null } };
    },
  });
}
