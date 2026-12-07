// Stage A — Chutes (SN64): natural-language payment request → structured invoice JSON.
// Also used at the end of the pipeline to write the audit narrative (same subnet, not double-counted).
import { loggedFetch } from '../lib/calllog.js';
import { runStage, meta } from './stage.js';

export const INVOICE_FIELDS = ['payee_name', 'payee_address', 'amount', 'invoice_currency', 'settlement_token', 'chain'];
const SYSTEM = `You convert a payment request into strict JSON. Output ONLY a JSON object with keys:
invoice_id (string|null), payer (string|null), payee_name (string), payee_address (0x… string|null),
amount (number), invoice_currency (ISO-4217 or crypto ticker), settlement_token (e.g. USDC),
chain (e.g. base), memo (string|null), due_date (YYYY-MM-DD|null),
line_items (array of {description, quantity, unit_price}), evidence_url (string|null).
Never invent an address: use null when absent. Copy the memo verbatim.`;

export const INVOICE_ID_RE = /\bINV[-_]?[A-Z0-9-]*\d[A-Z0-9-]*\b/i;
const STABLES = ['USDC', 'USDT', 'DAI', 'PYUSD', 'EURC'];
const CRYPTO = ['ETH', 'BTC', 'SOL', 'TAO', 'WETH', 'WBTC'];
const FIAT = ['USD', 'EUR', 'KRW', 'JPY', 'GBP', 'SGD'];

/** Deterministic regex extractor used when SN64 is unavailable. */
export function parseInvoiceFallback(text) {
  const t = text || '';
  const addr = t.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/);
  const amt = t.match(/(?:[$€₩]\s?)?(\d{1,3}(?:[,\s]\d{3})+|\d+)(?:\.(\d+))?\s*(USDC|USDT|DAI|PYUSD|EURC|ETH|BTC|SOL|TAO|USD|EUR|KRW|JPY|GBP|SGD|dollars?|달러|원)?/i);
  const sym = t.match(/[$€₩]/)?.[0];
  let currency = (amt?.[3] || '').toUpperCase();
  if (/^DOLLAR|달러/i.test(currency)) currency = 'USD';
  if (currency === '원') currency = 'KRW';
  if (!currency) currency = sym === '€' ? 'EUR' : sym === '₩' ? 'KRW' : 'USD';
  const tokenMatch = t.match(new RegExp(`\\b(${STABLES.join('|')})\\b`, 'i'));
  const settlement = tokenMatch ? tokenMatch[1].toUpperCase() : STABLES.includes(currency) ? currency : 'USDC';
  const chain = (t.match(/\b(base|ethereum|mainnet|arbitrum|optimism|polygon|solana)\b/i)?.[1] || 'base').toLowerCase();
  const payee = t.match(/(?:\b[Pp]ay(?:ee)?|\b[Tt]o|\b[Mm]erchant|\b[Vv]endor|수취인)\s*[:\-]?\s*["“]?([A-Z][\w&.\-' ]{1,40}?)(?=["”]|\s+(?:at|for|on|via|0x|wallet|address|amount|the|\d)|\s*[,.(:]|\s*$)/)?.[1]?.trim();
  const memo = t.match(/memo\s*[:=]\s*["“]?([^"”\n]+)["”]?/i)?.[1]?.trim() || null;
  const invId = t.match(INVOICE_ID_RE)?.[0]?.toUpperCase() || null;
  const due = t.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1] || null;
  const evidence = t.match(/https?:\/\/\S+\.(?:png|jpe?g|webp|gif)\b/i)?.[0] || null;
  const value = amt ? Number(`${amt[1].replace(/[,\s]/g, '')}${amt[2] ? '.' + amt[2] : ''}`) : null;
  return {
    invoice_id: invId, payer: null, payee_name: payee || null, payee_address: addr?.[0] || null,
    amount: value, invoice_currency: currency, settlement_token: settlement, chain, memo,
    due_date: due, line_items: [], evidence_url: evidence,
  };
}

/** Normalises and validates an invoice object; returns { invoice, missing }. */
export function normaliseInvoice(raw) {
  const inv = { ...raw };
  if (typeof inv.amount === 'string') inv.amount = Number(inv.amount.replace(/[^\d.]/g, ''));
  for (const k of ['invoice_currency', 'settlement_token']) if (inv[k]) inv[k] = String(inv[k]).toUpperCase();
  if (inv.chain) inv.chain = String(inv.chain).toLowerCase();
  if (inv.payee_address && !/^0x[0-9a-fA-F]{40}$/.test(inv.payee_address)) inv.payee_address_raw = inv.payee_address, inv.payee_address = null;
  const missing = INVOICE_FIELDS.filter((k) => inv[k] === null || inv[k] === undefined || inv[k] === '' || (k === 'amount' && !(inv.amount > 0)));
  return { invoice: inv, missing };
}

export const extractJson = (s) => {
  if (!s) return null;
  const m = s.replace(/<think>[\s\S]*?<\/think>/g, '').match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
};

export async function chutesChat(ctx, stageId, messages, { json = false, maxTokens = 900 } = {}) {
  const c = ctx.cfg.chutes;
  const body = { model: c.model, messages, temperature: 0, max_tokens: maxTokens, stream: false };
  if (json) body.response_format = { type: 'json_object' };
  const r = await loggedFetch(ctx.log, meta(ctx, stageId, 'chat.completions'), c.url,
    { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${c.key}` }, body: JSON.stringify(body) },
    ctx.cfg.stageTimeoutMs, ctx.fetch);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, content: r.data?.choices?.[0]?.message?.content || '', model: r.data?.model || c.model, usage: r.data?.usage };
}

export function runInvoiceStage(ctx, request) {
  const finish = (raw, source, extra = {}) => {
    const { invoice, missing } = normaliseInvoice(raw);
    return {
      ok: true, ...extra,
      risk: missing.length ? 0.2 * missing.length : 0,
      hardBlock: missing.includes('amount') || missing.includes('payee_address') ? `invoice unusable: missing ${missing.join(', ')}` : null,
      signals: [`parsed by ${source}`, ...(missing.length ? [`missing fields: ${missing.join(', ')}`] : ['all required fields present'])],
      output: { invoice, missing, source },
    };
  };
  const link = request.linkInvoice; // structured invoice from a DalloPay payment link: no LLM parsing needed
  if (link) {
    return runStage(ctx, 'A', {
      hasKey: true,
      live: async () => {
        const r = finish(link.invoice, `DalloPay payment link ${link.invoice.dallopay.url || link.invoice.dallopay.id} (public read-only API)`);
        r.output.invoice.dallopay = link.invoice.dallopay;
        const crit = link.findings.filter((f) => f.sev === 'critical').map((f) => f.msg);
        if (crit.length) r.hardBlock = [r.hardBlock, ...crit].filter(Boolean).join('; ');
        r.signals.push('SN64 LLM parsing not needed: the link is already a structured invoice', ...link.findings.map((f) => `link: ${f.msg}`));
        return { ...r, notApplicable: true };
      },
      fallback: async () => ({}),
    });
  }
  return runStage(ctx, 'A', {
    hasKey: !!ctx.cfg.chutes.key,
    live: async () => {
      if (!ctx.cfg.chutes.key) return { ok: false, error: 'no API key configured' };
      const r = await chutesChat(ctx, 'A', [{ role: 'system', content: SYSTEM }, { role: 'user', content: request.text }], { json: true });
      if (!r.ok) return r;
      const parsed = extractJson(r.content);
      if (!parsed) return { ok: false, error: 'SN64 model returned non-JSON output' };
      // Defence-in-depth: an LLM must never introduce an address absent from the request.
      if (parsed.payee_address && !request.text.toLowerCase().includes(String(parsed.payee_address).toLowerCase())) {
        parsed.payee_address = null;
      }
      return finish(parsed, `SN64 Chutes · ${r.model}`, { model: r.model });
    },
    fallback: async () => finish(parseInvoiceFallback(request.text), 'deterministic regex extractor (fallback)'),
  });
}
