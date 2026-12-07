// x402 settlement authorisation. Only an APPROVE decision yields x402 PaymentRequirements
// (HTTP 402 "accepts" entry, scheme "exact", USDC EIP-3009) plus an HMAC-signed settlement
// ticket that binds the decision to the exact payee, amount, asset and audit-report hash.
// The payer's wallet signs transferWithAuthorization; this service never holds funds or keys.
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

export const USDC = {
  base: { asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6, name: 'USD Coin', version: '2' },
  'base-sepolia': { asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', decimals: 6, name: 'USDC', version: '2' },
};

export const sha256 = (s) => createHash('sha256').update(typeof s === 'string' ? s : JSON.stringify(s)).digest('hex');

/** Decimal string → atomic units string without floating-point error. */
export function toAtomic(amount, decimals) {
  const [i, f = ''] = String(amount).split('.');
  return (BigInt(i || '0') * 10n ** BigInt(decimals) + BigInt((f + '0'.repeat(decimals)).slice(0, decimals) || '0')).toString();
}

export function buildPaymentRequirements({ invoice, amountUsd, runId, resourceBase }) {
  const network = invoice.chain === 'base-sepolia' ? 'base-sepolia' : invoice.chain === 'base' ? 'base' : null;
  if (!network || invoice.settlement_token !== 'USDC' || !invoice.payee_address) {
    return { supported: false, reason: `x402 "exact" rail supports USDC on Base; got ${invoice.settlement_token} on ${invoice.chain}` };
  }
  const usdc = USDC[network];
  const usdAmount = ['USD', 'USDC'].includes(invoice.invoice_currency) ? invoice.amount : Math.round((amountUsd ?? 0) * 100) / 100;
  return {
    supported: true,
    x402Version: 1,
    accepts: [{
      scheme: 'exact', network,
      maxAmountRequired: toAtomic(usdAmount, usdc.decimals),
      resource: `${resourceBase}/api/pay/${runId}`,
      description: `DalloPay settlement ${invoice.invoice_id || runId} → ${invoice.payee_name || invoice.payee_address}`,
      mimeType: 'application/json',
      payTo: invoice.payee_address,
      maxTimeoutSeconds: 300,
      asset: usdc.asset,
      extra: { name: usdc.name, version: usdc.version },
    }],
  };
}

export function signTicket(payload, secret) {
  const body = JSON.stringify(payload);
  return { payload, signature: createHmac('sha256', secret).update(body).digest('hex'), alg: 'HMAC-SHA256' };
}

export function verifyTicket(ticket, secret) {
  if (!ticket?.payload || !ticket?.signature) return false;
  const expect = createHmac('sha256', secret).update(JSON.stringify(ticket.payload)).digest();
  const got = Buffer.from(ticket.signature, 'hex');
  return got.length === expect.length && timingSafeEqual(got, expect) && Date.parse(ticket.payload.expiresAt) > Date.now();
}
