// Stage C — Synth (SN50): probabilistic price-path forecasts → settlement-window FX,
// volatility, slippage and stablecoin de-peg risk.
//  • keyless live SN50 call: the validator meta-leaderboard (which forecasters are currently
//    rewarded, and how fresh SN50 scoring is) — used to weight trust in the forecast.
//  • with SYNTH_API_KEY: forecast percentiles for the volatile leg → implied volatility.
//  • live spot data (non-subnet, CoinGecko) for stablecoin peg + fiat FX conversion.
import { loggedFetch } from '../lib/calllog.js';
import { runStage, meta } from './stage.js';
import { realizedVolatility } from './sn50-realized.js';
import { filterAxons } from '../lib/dendrite.js';

export const STABLE_IDS = { USDC: 'usd-coin', USDT: 'tether', DAI: 'dai', PYUSD: 'paypal-usd', EURC: 'euro-coin' };
const USD_STABLES = ['USDC', 'USDT', 'DAI', 'PYUSD'];
const VOLATILE = { BTC: 'bitcoin', WBTC: 'bitcoin', ETH: 'ethereum', WETH: 'ethereum', SOL: 'solana', TAO: 'bittensor' };
// Conservative annualised vol priors, used only when SN50 forecasts are unavailable.
export const VOL_PRIOR = { BTC: 0.55, WBTC: 0.55, ETH: 0.7, WETH: 0.7, SOL: 0.9, TAO: 1.1, EUR: 0.08, KRW: 0.1, JPY: 0.1, GBP: 0.08, SGD: 0.05 };
const SYNTH_ASSETS = ['BTC', 'ETH', 'SOL', 'XAU'];
const STATIC_FX = { EUR: 1.08, GBP: 1.27, KRW: 1 / 1380, JPY: 1 / 150, SGD: 0.74, EURC: 1.08 };

/** 95% one-sided adverse move over a horizon (hours), from an annualised vol. */
export const adverseMove = (annualVol, horizonH) => 1.645 * annualVol * Math.sqrt(horizonH / (24 * 365));

/** Implied annualised vol from a forecast's 5th/95th percentile at the horizon. */
export function impliedVolFromPercentiles(p05, p95, horizonH) {
  if (!(p05 > 0 && p95 > p05)) return null;
  return Math.log(p95 / p05) / (2 * 1.645) / Math.sqrt(horizonH / (24 * 365));
}

/** Pure risk model, shared by the live and fallback paths. */
export function settlementRisk({ invoiceCurrency, settlementToken, pegPrice, vol, horizonH, amountUsd }) {
  const signals = []; let risk = 0; let hardBlock = null; let review = null;
  if (pegPrice != null && USD_STABLES.includes(settlementToken)) {
    const dev = Math.abs(pegPrice - 1);
    signals.push(`${settlementToken} spot $${pegPrice.toFixed(4)} (peg deviation ${(dev * 100).toFixed(2)}%)`);
    if (dev >= 0.03) hardBlock = `${settlementToken} de-peg ${(dev * 100).toFixed(2)}% ≥ 3%`;
    else if (dev >= 0.01) { risk += 0.4; review = `${settlementToken} peg stress ${(dev * 100).toFixed(2)}%`; }
    else if (dev >= 0.003) risk += 0.1;
  }
  const sameLeg = invoiceCurrency === settlementToken || (invoiceCurrency === 'USD' && USD_STABLES.includes(settlementToken));
  let move = 0;
  if (!sameLeg && vol) {
    move = adverseMove(vol, horizonH);
    signals.push(`${invoiceCurrency}→${settlementToken} 95% adverse move over ${horizonH}h: ${(move * 100).toFixed(2)}%`);
    risk += Math.min(0.6, move * 6);
    if (move > 0.05 && amountUsd > 10000) review = review || `large cross-asset exposure (${(move * 100).toFixed(1)}% on $${Math.round(amountUsd).toLocaleString('en-US')})`;
  } else if (sameLeg) signals.push('no cross-asset leg (invoice and settlement share a unit)');
  else signals.push(`no volatility model for ${invoiceCurrency}`);
  return { risk: Math.min(1, risk), hardBlock, review, move, signals };
}

async function spot(ctx, invoice) {
  const ids = new Set(['usd-coin']);
  if (STABLE_IDS[invoice.settlement_token]) ids.add(STABLE_IDS[invoice.settlement_token]);
  if (VOLATILE[invoice.invoice_currency]) ids.add(VOLATILE[invoice.invoice_currency]);
  const url = `${ctx.cfg.marketDataUrl}?ids=${[...ids].join(',')}&vs_currencies=usd,eur,krw,jpy,gbp,sgd`;
  const r = await loggedFetch(ctx.log, { stage: 'C', subnet: 'market data (CoinGecko)', netuid: null, mode: 'live', call: 'simple/price' }, url, {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
  if (r.ok && r.data && Object.keys(r.data).length) return r.data;
  // CoinGecko often refuses shared cloud IPs (e.g. a Worker): read the USD spot from Coinbase instead.
  return coinbaseSpot(ctx, [...ids]);
}

/** Ask the price sources in parallel and filter their answers like a validator filters axons. */
export async function priceAxons(ctx, asset, sn50Price = null) {
  const id = VOLATILE[asset]; const timeoutMs = Math.min(ctx.cfg.stageTimeoutMs, 6000);
  const ask = async (source, url, read) => {
    const r = await loggedFetch(ctx.log, { stage: 'C', subnet: `price axon (${source})`, netuid: null, mode: 'live', call: `${asset}/USD` }, url, {}, timeoutMs, ctx.fetch);
    return { source, ok: r.ok, value: r.ok ? Number(read(r.data)) : NaN, latencyMs: r.latencyMs, timedOut: r.timedOut, error: r.error };
  };
  const answers = await Promise.all([
    ask('CoinGecko', `${ctx.cfg.marketDataUrl}?ids=${id}&vs_currencies=usd`, (d) => d?.[id]?.usd),
    ask('Coinbase', `https://api.coinbase.com/v2/prices/${COINBASE[id] || asset}-USD/spot`, (d) => d?.data?.amount),
  ]);
  // A realized path is the price SN50 validators last scored. Older than a day it is a stale answer, dropped like a stale axon.
  const ageH = ctx.sn50RealizedAgeHours;
  if (sn50Price) answers.push({ source: 'SN50 realized path', ok: true, value: sn50Price, latencyMs: 0, stale: ageH != null && ageH > 24 ? `${Math.round(ageH)} h old` : null });
  return filterAxons(answers, { timeoutMs });
}

const COINBASE = { 'usd-coin': 'USDC', tether: 'USDT', dai: 'DAI', 'paypal-usd': 'PYUSD', 'euro-coin': 'EURC', ethereum: 'ETH', bitcoin: 'BTC', solana: 'SOL', bittensor: 'TAO' };
async function coinbaseSpot(ctx, ids) {
  const out = {};
  await Promise.all(ids.filter((id) => COINBASE[id]).map(async (id) => {
    const r = await loggedFetch(ctx.log, { stage: 'C', subnet: 'market data (Coinbase)', netuid: null, mode: 'live', call: `prices/${COINBASE[id]}-USD/spot` },
      `https://api.coinbase.com/v2/prices/${COINBASE[id]}-USD/spot`, {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
    const usd = Number(r.data?.data?.amount);
    if (r.ok && usd > 0) out[id] = { usd };
  }));
  return Object.keys(out).length ? out : null;
}

export function toUsd(invoice, px, sn50Price = null) {
  const c = invoice.invoice_currency; const a = invoice.amount || 0;
  if (c === 'USD' || USD_STABLES.includes(c)) return a;
  if (VOLATILE[c]) return px?.[VOLATILE[c]]?.usd ? a * px[VOLATILE[c]].usd : sn50Price ? a * sn50Price : null;
  const live = px?.['usd-coin']?.[c?.toLowerCase()];
  if (live) return a / live;
  return STATIC_FX[c] ? a * STATIC_FX[c] : a;
}

/** A conversion rate written into the request: "1 ETH = 9,800 USDC", "rate 9800 USDC/ETH", "ETH/USD 9,800". */
export function quotedRate(text) {
  const t = String(text || '');
  const num = (s) => Number(String(s).replace(/,/g, ''));
  let m = t.match(/\b1\s*(ETH|WETH|BTC|WBTC|SOL|TAO)\s*=\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(USDC|USDT|USD)?/i);
  if (m) return { asset: m[1].toUpperCase(), price: num(m[2]), quote: (m[3] || 'USD').toUpperCase(), text: m[0] };
  m = t.match(/\b([\d,]+(?:\.\d+)?)\s*(USDC|USDT|USD)\s*(?:\/|per)\s*(ETH|WETH|BTC|WBTC|SOL|TAO)\b/i);
  if (m) return { asset: m[3].toUpperCase(), price: num(m[1]), quote: m[2].toUpperCase(), text: m[0] };
  m = t.match(/\b(ETH|BTC|SOL|TAO)\s*\/\s*(USDC|USDT|USD)\s*(?:rate\s*)?(?:of\s*)?\$?\s*([\d,]+(?:\.\d+)?)/i);
  if (m) return { asset: m[1].toUpperCase(), price: num(m[3]), quote: m[2].toUpperCase(), text: m[0] };
  return null;
}

/** ≥ 15% from the market blocks, ≥ 5% holds for review. */
export function fxDeviation(quoted, ref) {
  if (!(ref > 0) || !(quoted?.price > 0)) {
    return { severity: 'review', deviation: null, signal: () => `invoice quotes ${quoted.text} but no market price to check it against`, text: () => `${quoted.text} could not be checked against a market price` };
  }
  const deviation = quoted.price / ref - 1;
  const pct = `${deviation >= 0 ? '+' : ''}${(deviation * 100).toFixed(1)}%`;
  const severity = Math.abs(deviation) >= 0.15 ? 'block' : Math.abs(deviation) >= 0.05 ? 'review' : 'ok';
  const text = (src) => `${quoted.text} is ${pct} vs ${src} $${ref.toFixed(2)}`;
  return { severity, deviation, text, signal: (src) => `${severity === 'ok' ? '' : '[critical] '}quoted rate ${text(src)}`.trim() };
}

export function runMarketStage(ctx, invoice) {
  const horizonH = ctx.request?.settlementHorizonHours ?? 24;
  let pxPromise;
  const getPx = () => (pxPromise ??= spot(ctx, invoice).catch(() => null));
  const evaluate = async (vol, sn50Price = null) => {
    const px = await getPx();
    const pegPrice = STABLE_IDS[invoice.settlement_token] ? px?.[STABLE_IDS[invoice.settlement_token]]?.usd ?? null : null;
    const amountUsd = toUsd(invoice, px, sn50Price);
    const r = settlementRisk({ invoiceCurrency: invoice.invoice_currency, settlementToken: invoice.settlement_token, pegPrice, vol, horizonH, amountUsd: amountUsd ?? 0 });
    if (!px) r.signals.push('spot market data unavailable — peg assumed');
    if (amountUsd == null) {
      r.signals.push(`no ${invoice.invoice_currency}/USD price — USD value unknown`);
      r.review = r.review || `USD value of ${invoice.amount} ${invoice.invoice_currency} unknown — cannot size the settlement risk`;
    } else if (!px?.[VOLATILE[invoice.invoice_currency]]?.usd && VOLATILE[invoice.invoice_currency] && sn50Price) {
      r.signals.push(`USD value from the SN50 realized path's last ${invoice.invoice_currency} price $${sn50Price.toFixed(2)} (spot feed unavailable)`);
    }
    // A rate written into the invoice ("1 ETH = 9,800 USDC") is checked against the market, never trusted.
    const quoted = quotedRate(ctx.request?.text);
    if (quoted) {
      // The reference price is a filtered consensus of three price "axons": two spot feeds and SN50's realized path.
      // Timeouts, failures and outliers (e.g. a realized path from days ago) are dropped before the median is taken.
      const axons = await priceAxons(ctx, quoted.asset, quoted.asset === invoice.invoice_currency ? sn50Price : null);
      const ref = axons.median;
      const refSource = axons.kept.length ? `median of ${axons.kept.map((a) => a.source).join(' + ')}` : 'no price';
      r.signals.push(`price axons: kept ${axons.kept.map((a) => `${a.source} $${a.value.toFixed(2)}`).join(', ') || 'none'}${axons.dropped.length ? `; dropped ${axons.dropped.map((a) => `${a.source} (${a.reason})`).join(', ')}` : ''}`);
      r.priceAxons = { kept: axons.kept, dropped: axons.dropped, median: ref };
      const fx = fxDeviation(quoted, ref);
      r.signals.unshift(fx.signal(refSource));
      if (fx.severity === 'block') { r.hardBlock = r.hardBlock || `invoice FX rate manipulated: ${fx.text(refSource)}`; r.risk = 1; }
      else if (fx.severity === 'review') { r.review = r.review || `invoice FX rate off-market: ${fx.text(refSource)}`; r.risk = Math.min(1, r.risk + 0.3); }
      r.quotedRate = { ...quoted, reference: ref, referenceSource: ref ? refSource : null, deviation: fx.deviation };
    }
    return { ...r, amountUsd, pegPrice };
  };
  const output = (r, extra) => ({ amountUsd: r.amountUsd == null ? null : Math.round(r.amountUsd * 100) / 100, pegPrice: r.pegPrice, adverseMove: r.move, horizonH, quotedRate: r.quotedRate ?? null, priceAxons: r.priceAxons ?? null, ...extra });

  return runStage(ctx, 'C', {
    hasKey: true, // the SN50 leaderboard is keyless; forecast percentiles need SYNTH_API_KEY
    live: async () => {
      const lb = await loggedFetch(ctx.log, meta(ctx, 'C', 'meta-leaderboard'), `${ctx.cfg.synth.url}/v2/meta-leaderboard/latest`, {}, ctx.cfg.stageTimeoutMs, ctx.fetch);
      if (!lb.ok || !Array.isArray(lb.data) || !lb.data.length) return { ok: false, error: lb.error || 'unexpected leaderboard payload' };
      const top = lb.data.slice(0, 5).map((m) => ({ uid: m.neuron_uid, rewards: m.rewards }));
      const scoredAt = lb.data[0].updated_at;
      const staleH = scoredAt ? (Date.now() - Date.parse(scoredAt)) / 3.6e6 : null;
      const asset = VOLATILE[invoice.invoice_currency] ? invoice.invoice_currency.replace(/^W/, '') : null;
      let vol = VOL_PRIOR[invoice.invoice_currency] ?? null; let volSource = vol ? 'prior' : 'n/a'; let forecast = null;
      if (asset && SYNTH_ASSETS.includes(asset) && ctx.cfg.synth.key) {
        const f = await loggedFetch(ctx.log, meta(ctx, 'C', 'forecast percentiles'), `${ctx.cfg.synth.url}${ctx.cfg.synth.forecastPath}?asset=${asset}&horizon=${horizonH}h`,
          { headers: { authorization: `Apikey ${ctx.cfg.synth.key}` } }, ctx.cfg.stageTimeoutMs, ctx.fetch);
        const pct = f.ok ? (f.data?.forecast_future?.percentiles || f.data?.percentiles) : null;
        const last = Array.isArray(pct) ? pct[pct.length - 1] : null;
        const iv = last ? impliedVolFromPercentiles(last['0.05'], last['0.95'], horizonH) : null;
        if (iv) { vol = iv; volSource = 'SN50 forecast percentiles'; forecast = { p05: last['0.05'], p50: last['0.5'], p95: last['0.95'] }; }
      }
      // Keyless SN50 data: realized volatility from the price path SN50 validators scored. For a volatile invoice leg
      // it replaces the prior; for a stablecoin invoice the ETH path gives the market regime at settlement time.
      const regimeAsset = asset && SYNTH_ASSETS.includes(asset) ? asset : 'ETH';
      const realized = await realizedVolatility(ctx, regimeAsset).catch(() => null);
      if (realized && asset === regimeAsset && !forecast) { vol = realized.vol; volSource = `SN50 realized path (${asset}, 24h from ${realized.startTime})`; }
      ctx.sn50RealizedAgeHours = realized?.ageHours ?? null;
      const r = await evaluate(vol, realized && asset === regimeAsset ? realized.lastPrice : null);
      // SN50 trust weighting: stale network scoring inflates uncertainty on volatile legs.
      if (r.move && staleH > 48) r.risk = Math.min(1, r.risk * 1.15);
      const regime = realized ? (realized.vol >= 1.0 ? 'high' : realized.vol >= 0.6 ? 'elevated' : 'normal') : null;
      if (!asset && regime === 'high') { r.risk = Math.min(1, r.risk + 0.1); r.signals.push('high crypto volatility regime: stablecoin pegs historically stress in such windows'); }
      const needsForecast = !!asset && !(realized && asset === regimeAsset);
      return {
        ok: true,
        partial: needsForecast && !forecast,
        partialReason: 'SN50 leaderboard live; no SN50 path for this asset, volatility prior used',
        risk: r.risk, hardBlock: r.hardBlock, review: r.review,
        signals: [
          `SN50 top-rewarded forecasters: ${top.map((t) => 'uid ' + t.uid).join(', ')} (scored ${scoredAt}${staleH > 48 ? `, ${Math.round(staleH / 24)}d old` : ''})`,
          ...(realized ? [`SN50 realized ${realized.asset} path: ${(realized.vol * 100).toFixed(0)}% annualised vol over 24h from ${realized.startTime} (${realized.ageHours}h ago) → ${regime} regime`] : ['SN50 realized path unavailable']),
          `volatility source: ${volSource}`, ...r.signals],
        output: output(r, { volSource, forecast, regime, sn50: { topForecasters: top, scoredAt, staleHours: staleH == null ? null : Math.round(staleH), realized } }),
      };
    },
    fallback: async (partial) => {
      if (partial) return { output: {}, signals: [] }; // live result already carries the prior-based numbers
      const r = await evaluate(VOL_PRIOR[invoice.invoice_currency] ?? null);
      return { risk: r.risk, hardBlock: r.hardBlock, review: r.review, signals: ['volatility source: prior (fallback)', ...r.signals], output: output(r, { volSource: 'prior (fallback)', forecast: null, sn50: null }) };
    },
  });
}
