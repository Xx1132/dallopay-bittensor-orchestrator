// Central runtime configuration. Every subnet key is optional: a stage without a key
// (or whose live call fails / times out) runs its labelled deterministic fallback.
// Keys may also live in a local .env (git-ignored, written by scripts/set-keys.ps1); real env vars win.
import { readFileSync, existsSync } from 'node:fs';
try {
  // Node only: a Cloudflare Worker gets its keys from secrets (process.env) and has no .env file.
  const dotenv = new URL('../.env', import.meta.url);
  if (!process.env.NODE_TEST_CONTEXT && existsSync(dotenv)) {
    for (const line of readFileSync(dotenv, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
    }
  }
} catch { /* no file system */ }
const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);

export const config = {
  port: Number(env('PORT', 8787)),
  stageTimeoutMs: Number(env('STAGE_TIMEOUT_MS', 12000)),
  strictLive: env('STRICT_LIVE', 'false') === 'true',
  signingSecret: env('SETTLEMENT_SIGNING_SECRET', 'dev-only-insecure-secret'),
  finneyRpc: env('FINNEY_RPC_URL', 'https://entrypoint-finney.opentensor.ai:443'),
  baseRpc: env('BASE_RPC_URL', 'https://mainnet.base.org'),
  marketDataUrl: env('MARKET_DATA_URL', 'https://api.coingecko.com/api/v3/simple/price'),
  chutes: {
    key: env('CHUTES_API_KEY', ''),
    url: env('CHUTES_URL', 'https://llm.chutes.ai/v1/chat/completions'),
    model: env('CHUTES_MODEL', 'deepseek-ai/DeepSeek-V3.2-TEE'),
  },
  bitsec: { key: env('BITSEC_API_KEY', ''), url: env('BITSEC_URL', 'https://bitsec.ai/api') },
  synth: {
    key: env('SYNTH_API_KEY', ''),
    url: env('SYNTH_URL', 'https://api.synthdata.co'),
    // Paid forecast endpoint path is account-specific; set it when you have a key.
    forecastPath: env('SYNTH_FORECAST_PATH', '/insights/prediction-percentiles'),
  },
  bitmind: { key: env('BITMIND_API_KEY', ''), url: env('BITMIND_URL', 'https://api.bitmind.ai/detect-image') },
  desearch: { key: env('DESEARCH_API_KEY', ''), url: env('DESEARCH_URL', 'https://api.desearch.ai/search') },
  numinous: { url: env('NUMINOUS_URL', 'https://api.numinouslabs.io') },
  // DalloPay's public, read-only payment-link endpoint (GET /api/pay/<id>).
  dallopayOrigin: env('DALLOPAY_ORIGIN', 'https://dallopay.com'),
};

/** The six distinct Bittensor subnets wired into the pipeline (one per stage). */
export const SUBNETS = {
  A: { netuid: 64, name: 'Chutes', expect: ['chutes'], role: 'Natural-language payment request → structured invoice JSON; final audit narrative' },
  B: { netuid: 60, name: 'Bitsec', expect: ['bitsec'], role: 'Recipient contract + memo payload security verification' },
  C: { netuid: 50, name: 'Synth', expect: ['synth'], role: 'Price-path forecasting → FX / volatility / depeg & slippage risk at settlement time' },
  D: { netuid: 34, name: 'BitMind', expect: ['bitmind', 'yugos'], role: 'AI-generated / forged receipt & evidence image detection' },
  E: { netuid: 22, name: 'Desearch', expect: ['desearch'], role: 'Counterparty reputation, scam & sanctions web intelligence' },
  F: { netuid: 6, name: 'Numinous', expect: ['numinous'], role: 'Counterparty knowledge graph → brand-impersonation (BEC) check' },
};
