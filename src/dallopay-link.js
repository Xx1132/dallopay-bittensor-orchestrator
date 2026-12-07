// DalloPay payment links (https://dallopay.com/pay/<id>) as a structured invoice source.
// A DalloPay link already carries the payee, address, asset, network and amount, so the orchestrator reads it from
// DalloPay's public, read-only endpoint (GET /api/pay/<id>, no sign-in) instead of asking an LLM to parse prose.
// Nothing is written to DalloPay; paying still happens on the link itself, only if the subnets approve.
import { loggedFetch } from './lib/calllog.js';
import { toChecksumAddress } from './lib/keccak.js';

export const LINK_RE = /https?:\/\/(?:www\.)?dallopay\.com\/pay\/([a-f0-9]{32})\b/i;
const USD_STABLES = ['USDC', 'USDT', 'DAI', 'PYUSD'];

export function findLink(text) {
  const m = String(text || '').match(LINK_RE);
  return m ? m[1].toLowerCase() : null;
}

/** Amount from free text, for an open-amount link ("pay 25 USDC via <link>"). */
function amountFromText(text, symbol) {
  const m = String(text || '').replace(LINK_RE, ' ').match(new RegExp(`(\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.(\\d+))?\\s*${symbol}\\b`, 'i'));
  return m ? Number(`${m[1].replace(/,/g, '')}${m[2] ? '.' + m[2] : ''}`) : null;
}

/** DalloPay's public request view → the orchestrator's invoice shape. Pure, so it is tested without the network. */
export function invoiceFromLink(req, text = '') {
  const a = req.asset || {};
  const fixed = req.amountMode === 'FIXED' && req.amountUnits != null;
  const amount = fixed ? Number(req.amountUnits) / 10 ** a.decimals : amountFromText(text, a.symbol);
  const trust = req.recipient?.trust || {};
  return {
    invoice_id: `DP-${String(req.id).slice(0, 8).toUpperCase()}`,
    payer: null,
    payee_name: req.recipient?.name || (req.recipient?.publicId ? `@${req.recipient.publicId}` : null),
    // DalloPay returns EVM addresses lower-cased; it is structured data, so give it its EIP-55 form.
    payee_address: /^0x[0-9a-f]{40}$/.test(req.address || '') ? toChecksumAddress(req.address) : req.address || null,
    amount: Number.isFinite(amount) ? amount : null,
    invoice_currency: USD_STABLES.includes(a.symbol) ? 'USD' : a.symbol,
    settlement_token: a.symbol,
    chain: a.networkId,
    memo: req.memo || null,
    due_date: req.expiresAt ? new Date(req.expiresAt).toISOString().slice(0, 10) : null,
    line_items: [],
    evidence_url: null,
    dallopay: {
      id: req.id, url: req.url, status: req.status, kind: req.kind, amountMode: req.amountMode, settlement: req.settlement,
      audience: req.audience, verifiedBusiness: trust.business ? { name: trust.business.name, authority: !!trust.business.authority } : null,
      xHandle: trust.x?.handle || null,
    },
  };
}

/** Link-level gates: a closed, paid, paused or hidden-address link cannot be authorised. */
export function linkFindings(inv) {
  const d = inv.dallopay; const out = [];
  if (d.status !== 'OPEN') out.push({ sev: 'critical', msg: `DalloPay link is ${d.status}, not OPEN` });
  if (d.settlement === 'ESCROW') out.push({ sev: 'critical', msg: 'escrow link: paid into the DalloPay escrow contract, not by direct transfer' });
  if (!inv.payee_address && d.settlement !== 'ESCROW') out.push({ sev: 'critical', msg: 'link does not show a payee address to this viewer (designated payer only)' });
  if (d.verifiedBusiness) out.push({ sev: 'info', msg: `DalloPay-verified business${d.verifiedBusiness.name ? ` "${d.verifiedBusiness.name}"` : ''}${d.verifiedBusiness.authority ? ' (signing authority checked)' : ''}` });
  if (d.xHandle) out.push({ sev: 'info', msg: `recipient shows X account @${d.xHandle}` });
  return out;
}

export async function readLink(ctx, id) {
  const r = await loggedFetch(ctx.log, { stage: 'A', subnet: 'DalloPay payment link', netuid: null, mode: 'live', call: 'GET /api/pay/:id' },
    `${ctx.cfg.dallopayOrigin}/api/pay/${id}`, { headers: { accept: 'application/json' } }, ctx.cfg.stageTimeoutMs, ctx.fetch);
  if (!r.ok || !r.data?.request) return { ok: false, error: r.status === 404 ? 'DalloPay link not found' : r.error || 'unexpected DalloPay payload' };
  return { ok: true, request: r.data.request };
}
