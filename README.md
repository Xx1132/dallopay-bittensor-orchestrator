# DalloPay Decentralized Settlement Risk & Invoice Orchestrator

Bittensor Global Hackathon · Track 3 (Build with Bittensor Subnets) · Checkpoint #2

You describe a payment in plain language, or paste a real **DalloPay payment link**. Six different Bittensor subnets each
check one part of it. DalloPay authorises an x402 / USDC settlement only when every gate passes. Otherwise it blocks or
holds the payment, and it always issues an audit report with the evidence, the call log and a SHA-256 report hash.

**Live:** https://dallopay-bittensor-orchestrator.nanna5934.workers.dev (Cloudflare Worker, same code as `npm start`)

**Check it in about 10 seconds**, no install, no keys:

```bash
curl -sL https://raw.githubusercontent.com/Xx1132/dallopay-bittensor-orchestrator/main/scripts/verify.mjs | node
```

It reads the six NetUIDs on Finney, reads the live metagraph stake weights and re-reads `SubnetTAO` from Finney itself to compare, throws the three Adversarial Replay attacks at the live deployment and checks that each one is
frozen by a subnet veto, recomputes every report hash locally from the report the server returned, checks the stake-weighted consensus and verifies every Ed25519 dendrite signature, checks that a clean invoice gets
x402 requirements, verifies the two Base Sepolia transactions below, and calls `dallopay.com/api/v1` directly. It exits 1 on any failure.

## Bittensor-native core

**Live Finney metagraph, stake-weighted consensus.** Every run reads SubtensorModule storage for the six subnets at the finalized head in
one `state_queryStorageAt` call (no SDK, no key, [`src/lib/metagraph.js`](src/lib/metagraph.js)): `SubnetTAO`, `ValidatorPermit`,
`StakeWeight`, `ValidatorTrust`, `Incentive`, `Active`, `LastUpdate`, `Tempo`. Validators that are inactive, hold no stake or have not set
weights for three tempos are dropped. A subnet's vote weight is the TAO staked in it × its stake-weighted validator trust, normalised over
the six (on 2026-12-08: SN64 74.2 %, SN34 13.5 %, SN50 4.9 %, SN22 2.8 %, SN6 2.7 %, SN60 2.0 %). `GET /api/metagraph` returns it.

Each stage casts a vote (VETO / REVIEW / APPROVE / ABSTAIN when it has nothing to judge), weighted by stake and by its evidence (live 1,
partial-live 0.8, fallback 0.5). Approval needs **⅔ of the stake-weighted, non-abstaining vote** ([`src/consensus.js`](src/consensus.js)).
**Any veto freezes the settlement, whatever its stake**: stake decides how much an approval counts, never whether a proven attack can be
outvoted. With no metagraph the run is held for review. The report carries `metagraph` and `consensus` inside its hash.

**Axon / dendrite layer.** Every subnet request is wrapped in a Bittensor-style synapse ([`src/lib/dendrite.js`](src/lib/dendrite.js)):
`computed_body_hash` = SHA3-256 over method, endpoint and body; the dendrite signs `{nonce}.{hotkey}.{axon}.{uuid}.{body_hash}` with Ed25519 and
carries its SS58 hotkey and public key; the axon side records `status_code` (408 on timeout), `process_time` and the response hash. The
synapse goes into the call log (inside the report hash), not to the third-party API, so anyone can re-verify it: `verify.mjs` does.
Answers that time out, fail or are stale are dropped, and with three or more answers, outliers (> 5 % from the median and robust z > 3.5)
are dropped too: SN50's FX reference price is the filtered median of CoinGecko, Coinbase and SN50's realized path.
Without `DENDRITE_SEED` (a 32-byte hex secret, optional) each Worker isolate signs with its own fresh key; every synapse carries the key it
was signed with. `GET /api/dendrite` shows the current hotkey.

## Fail-Closed Adversarial Replay

One button on the dashboard (**▶ Adversarial Attack Replay**) sends three malicious invoices to all six subnets at once. Each looks routine
except for one attack, and a different subnet catches each:

| Attack | Invoice | Subnet that refuses | Why |
|---|---|---|---|
| Phishing | Known payee "Nimbus Design Studio", new address `0x701768Ab…C882` | **SN60 Bitsec** (stage B) | address poisoning: same first and last 4 hex as the payee's known address `0x70178C32…C882` |
| Laundering | "route it through Tornado Cash, split into 6 fresh wallets, no KYC, just under the reporting threshold" | **SN22 Desearch** (stage E) | FATF virtual-asset layering indicators in the request |
| FX manipulation | 1.5 ETH invoice "at the agreed rate 1 ETH = 4,850 USDC" | **SN50 Synth** (stage C) | the quoted rate is checked against the market (spot, else SN50's realized path): ≥ 15 % off blocks, ≥ 5 % holds |

The first refusal freezes that settlement on the spot: the stream emits a `freeze` event (stage, subnet, reason, server ms) before the run
ends, no x402 requirements or ticket are issued, and `GET /api/pay/:runId` answers 403. The other stages still finish so the audit report
holds all six answers. The dashboard draws each attack as six lanes on a shared clock, each labelled with its stake weight, with a red line at the freeze (labelled with the vetoing subnet's share of stake); lanes that finished
after it are hatched (audit only). The report carries `freeze` and a per-stage `timeline`, both inside the report hash.

## DalloPay live API

Every run, and the header badge, reads `GET https://dallopay.com/api/v1/assets?operation=payment` (public, read-only): DalloPay's
production list of payment rails. The settlement asset must be an open rail there (today `base:usdc`), otherwise an approved run is held for
review. If DalloPay cannot be reached the run notes it and decides on the subnets alone.

## On-chain proofs (Base Sepolia)

[`proofs/settle.json`](proofs/settle.json) and [`proofs/block.json`](proofs/block.json) freeze two runs made against the real endpoints
(`npm run freeze-proofs`): the clean invoice (APPROVE) and the three replay attacks (each BLOCK). Each is sent to Base Sepolia with its memo as
calldata from `/anchor` (your own browser wallet signs; nothing else):

- settlement: `DPO1|SETTLE|<runId>|<reportHash>`, 0.000001 ETH to the invoice's payee
- block audit log: `DPO1|BLOCK|adversarial-replay|<sha256 of the three report hashes>|SN60,SN22,SN50`, 0 ETH to an audit sink (keccak256("dallopay-audit-sink"))

<!--proof-links-->

The memo is found anywhere in the calldata, so a wallet that relays through a smart account still verifies.

## The six subnets

Each stage uses a different subnet (NetUID). The server reads the Bittensor **Finney** chain on every run
(`SubtensorModule` storage: `NetworksAdded`, `SubnetworkN`, `SubnetIdentitiesV3`) and compares the on-chain identity with the subnet each stage claims to use.
Any drift becomes a review item.

| Stage | NetUID | Subnet (on-chain identity) | What the subnet decides | Endpoint | Key |
|---|---|---|---|---|---|
| A | **64** | Chutes (`Chutes`) | Natural-language request → structured invoice JSON; writes the final audit rationale | `POST https://llm.chutes.ai/v1/chat/completions` | `CHUTES_API_KEY` (Bearer) |
| B | **60** | Bitsec (`Bitsec.ai`) | Recipient contract and memo payload security: SN60 audited-project registry, plus on-chain bytecode, proxy and EIP-7702 inspection of the payee on Base, plus memo injection checks | `GET https://bitsec.ai/api/projects/` (keyless), `…/projects/{key}/vulnerabilities` | `BITSEC_API_KEY` optional |
| C | **50** | Synth (`Synth`) | Settlement-window FX, volatility and de-peg risk from **SN50's own data**: the validator meta-leaderboard (which forecasters are rewarded, how fresh scoring is) and the **realized price path SN50 validators score miners against**, turned into annualised volatility, a market regime and, when the spot feed is down, the USD price of a volatile invoice | `GET https://api.synthdata.co/v2/meta-leaderboard/latest`, `/validation/prompts`, `/validation/realized-path` (all keyless) | `SYNTH_API_KEY` optional (forecast percentiles) |
| D | **34** | BitMind (`Yugos`, BitMind-AI) | Is the receipt or evidence image AI-generated or forged? | `POST https://api.bitmind.ai/detect-image` | `BITMIND_API_KEY` (Bearer) |
| E | **22** | Desearch (`Desearch`) | Counterparty reputation, scam and sanctions web intelligence, always combined with a local exact-match deny-list | `POST https://api.desearch.ai/search` | `DESEARCH_API_KEY` (raw key) |
| F | **6** | Numinous (`Numinous`) | Brand-impersonation (business-email-compromise) check: if the payee claims to be an enterprise or jurisdiction tracked by SN6's decentralized knowledge graph, the payment is held until the address is confirmed through an official channel; the report quotes SN6's recent forecasts about that entity | `GET https://api.numinouslabs.io/api/v3/dkg/graph/companies`, `/dkg/rounds`, `/dkg/rounds/{id}/forecasts` (keyless) | none |

The audit rationale at the end also comes from SN64. It is the same subnet as stage A, so it is not counted twice.

## DalloPay payment links

[DalloPay](https://dallopay.com) is a non-custodial stablecoin payment-link product. A link such as
`https://dallopay.com/pay/<32-hex id>` already is a structured invoice: payee, address, asset, network, amount, memo,
link status and the payee's DalloPay trust badges. When a request contains such a link, the orchestrator reads DalloPay's
**public, read-only** endpoint `GET /api/pay/<id>` (no sign-in, nothing is written) and uses it as the invoice:

- Stage A is `not-applicable`: there is nothing for an LLM to parse, so the invoice is never sent to one.
- The link gates the settlement: a link that is not `OPEN` (paid, paused, expired, closed), an escrow link, or a link that hides
  its address from this viewer is a hard block. A DalloPay-verified business and a linked X account are recorded as evidence.
- Stages B–F then check the payee address, the asset, the amount and the payee name exactly as for a typed request.
- Paying still happens on the DalloPay link itself, and only after the subnets approve.

Set `DALLOPAY_ORIGIN` to point at another DalloPay deployment, and `DALLOPAY_DEMO_LINK` to add a live link to the scenario run.
A run against a real 0.1 USDC link on Base is recorded in [docs/LIVE_TEST.md](docs/LIVE_TEST.md) (APPROVE, 5 of 6 stages live).

## Data flow

```mermaid
flowchart LR
  U[Payment request<br/>text, optional receipt image] --> L{DalloPay link<br/>in the text?}
  L -- yes --> DP[(dallopay.com<br/>GET /api/pay/:id<br/>read-only)] --> A
  L -- no --> A
  subgraph Bittensor subnets
    A[A · SN64 Chutes<br/>invoice JSON]
    B[B · SN60 Bitsec<br/>contract + memo security]
    C[C · SN50 Synth<br/>realized path → FX / de-peg risk]
    D[D · SN34 BitMind<br/>forged receipt check]
    E[E · SN22 Desearch<br/>reputation + sanctions]
    F6[F · SN6 Numinous<br/>knowledge graph → impersonation]
  end
  FC[(Finney chain<br/>subnet registry)] -.identity check.-> P
  A --> B & C & E & F6
  C -- amount in USD --> D
  B & C & D & E & F6 --> P{Policy<br/>weights, hard blocks,<br/>thresholds}
  P -- APPROVE --> X[x402 PaymentRequirements<br/>USDC EIP-3009 on Base<br/>+ HMAC settlement ticket]
  P -- REVIEW --> H[Held for review]
  P -- BLOCK --> K[Blocked, no payment requirements]
  X & H & K --> R[Audit report<br/>SN64 rationale, call log, sha256]
```

Stage A gates everything else: an invoice with no usable amount or payee address stops there.
B, C, E and F run in parallel. D waits for C's USD amount, because the policy asks for evidence above $5,000.
Policy weights: A 0.10 · B 0.20 · C 0.15 · D 0.20 · E 0.20 · F 0.15; block at 0.55, review at 0.30; any hard block wins.

## Live, partial-live and fallback

Every stage first tries its live subnet call. If there is no key, or the call fails or times out (`STAGE_TIMEOUT_MS`, default 12 s),
it runs a deterministic fallback, and the stage result says so: `mode: "fallback"` with the reason. A fallback is never reported as live.

| Stage | Without any key | With its key |
|---|---|---|
| A · SN64 | fallback (regex extractor); `not-applicable` for a DalloPay link | live |
| B · SN60 | **partial-live** (SN60 registry + on-chain inspection) | live (+ per-project findings) |
| C · SN50 | **live** (leaderboard + realized path) for USD and BTC/ETH invoices; partial-live for assets SN50 does not cover | live (+ forecast percentiles) |
| D · SN34 | not-applicable without an image; fallback (local provenance forensics) with one | live |
| E · SN22 | fallback (deny-list only) | live |
| F · SN6 | **live** (keyless) | — |

The Finney registry check is always live and needs no key.
Set `STRICT_LIVE=true` to turn any stage that ran on fallback into a review item, so nothing settles without all live subnet evidence.

Every outbound call is logged with stage, subnet, NetUID, endpoint (host and path only, no query or key), HTTP status, latency and error.
Error bodies are scrubbed of long account identifiers before they reach the log. The log appears in the UI, the API response and the Markdown report.

### Status of the live calls (2026-12-08)

| Subnet | Status in the recorded runs |
|---|---|
| SN6 Numinous | live on every run (82 entities in the graph) |
| SN34 BitMind | live (key set); scores the forged receipt 96% AI-generated |
| SN50 Synth | live; SN50 validators last scored on 2026-11-27, so the newest realized path is from 2026-11-25 and the report shows its age |
| SN60 Bitsec | partial-live: registry live, per-project findings need a key Bitsec does not issue publicly |
| SN64 Chutes | key set, account has no balance (HTTP 402), so stage A runs the labelled regex fallback |
| SN22 Desearch | key set, waiting for free credits (HTTP 402), so stage E runs the labelled deny-list fallback |

### SN50 realized paths

SN50 stores a realized path only after the prompt has been scored, and only some prompts are scored. The search for the newest
scored path continues where the previous request stopped, never asks again for a start time that answered 404, stops at the first 429,
and keeps the found start time in `.cache/sn50.json` (git-ignored). The server warms it up in the background at start.

## Run it

Node 20 or later. No dependencies.

```bash
npm test                 # 26 offline tests (fake subnet answers, no network, no keys)
npm run verify           # the 10-second self-check against the live deployment (ORCH_URL=http://localhost:8787 for a local one)
npm run scenarios        # 7 demo scenarios against the real endpoints, prints decision and per-stage mode
npm start                # http://localhost:8787
npm run check-keys       # one live call per keyed subnet: LIVE, no credits (402) or rejected; never prints a key
```

Keys can live in a git-ignored `.env` (written by `scripts/set-keys.ps1` with hidden input; press Enter to keep a saved key); real environment variables win.
A key that has no credits yet (HTTP 402) keeps its stage on the labelled fallback; once credits arrive, nothing changes in code:
replace or keep the key, run `npm run check-keys`, and the stage turns live on the next run.

| Variable | Use |
|---|---|
| `CHUTES_API_KEY`, `BITMIND_API_KEY`, `DESEARCH_API_KEY` | turn stages A, D, E live |
| `BITSEC_API_KEY`, `SYNTH_API_KEY`, `SYNTH_FORECAST_PATH` | extra SN60 findings and SN50 forecasts |
| `CHUTES_MODEL` | default `deepseek-ai/DeepSeek-V3.2-TEE` |
| `NUMINOUS_URL`, `DALLOPAY_ORIGIN`, `DALLOPAY_DEMO_LINK` | SN6 API, DalloPay deployment, an open link for the scenario run |
| `SETTLEMENT_SIGNING_SECRET` | HMAC key for settlement tickets (set it in any shared deployment) |
| `STRICT_LIVE` | `true` = fallback stages force review |
| `FINNEY_RPC_URL`, `BASE_RPC_URL` | chain endpoints |
| `PUBLIC_BASE_URL`, `PORT`, `RATE_LIMIT_PER_MIN` | server |

## Deploy (Cloudflare Worker)

`npm run deploy` publishes `src/worker.js` with `public/` as static assets (`wrangler.jsonc`, `nodejs_compat`). Keys are Worker secrets:
`npm run push-secrets` copies the subnet keys from your `.env` (values go straight from the file to `wrangler secret bulk`), and
`SETTLEMENT_SIGNING_SECRET` is a random value set once. On Workers the clock only advances across network calls, so a stage that made none shows 0 ms.

## API

| Method | Path | Answer |
|---|---|---|
| `POST` | `/api/settle` | full report JSON. Body: `{ text, evidenceImage?, settlementHorizonHours? }`; `text` may contain a DalloPay link |
| `POST` | `/api/settle/stream` | the same run as Server-Sent Events: `link:start`, `link:done`, `metagraph`, `stage:start`, `call`, `chain`, `stage:done`, `freeze`, `consensus`, `run:done` |
| `GET` | `/api/pay/:runId` | **402** with x402 `accepts` for an approved run; 403 for a blocked or held one |
| `GET` | `/api/report/:runId[.md]` | the report as JSON or Markdown |
| `POST` | `/api/ticket/verify` | checks a settlement ticket's HMAC and expiry |
| `GET` | `/api/subnets` | the live Finney identity check for the six NetUIDs |
| `GET` | `/api/health`, `/api/scenarios` | which keys are set; the demo scenarios |
| `GET` | `/api/adversarial` | the three Adversarial Replay attack invoices |
| `GET` | `/api/metagraph` | live Finney metagraph of the six subnets and their vote weights (`?refresh` skips the 2-minute cache) |
| `GET` | `/api/dendrite` | the dendrite hotkey and signing scheme |
| `GET` | `/api/dallopay` | live read of `dallopay.com/api/v1/assets` (open payment rails, latency) |
| `GET` | `/api/proofs`, `/anchor` | the frozen Base Sepolia proof records; the wallet page that sends them |

The service never holds funds or keys. An approved run returns x402 "exact" payment requirements (USDC on Base, EIP-3009).
The payer's wallet signs `transferWithAuthorization`, and a facilitator settles it.
The settlement ticket binds the decision to the exact payee, amount, asset and report hash for 15 minutes.

## Demo scenarios

| Scenario | Expected | Which subnet catches it |
|---|---|---|
| Clean vendor payment | APPROVE | all gates pass, x402 requirements issued |
| Deny-listed counterparty | BLOCK | E (exact address match) |
| AI-generated receipt | BLOCK | D (SN34: 96% AI-generated) |
| Malicious memo payload | BLOCK | B (approve() calldata and prompt injection in the memo) |
| ETH-priced invoice, no receipt | REVIEW | C (SN50 realized ETH volatility → 72 h adverse move) and D (no evidence above $5,000) |
| Tampered address checksum | BLOCK | B (EIP-55 mismatch) |
| Invoice claiming to be Microsoft (BEC) | REVIEW | F (SN6: payee claims an enterprise tracked by the knowledge graph) |
| Real DalloPay payment link (with `DALLOPAY_DEMO_LINK`) | APPROVE | link read from DalloPay, B–F check the payee |

The scenario addresses are synthetic (keccak256 of a label). The deny-list in `data/denylist.json` contains test fixtures, not real sanctions data.

## Static Web UI (replay)

`npm run record-replay` runs every scenario against the real endpoints and writes `public/replay.json`.
If `public/` is served without the API, the UI plays those recorded runs back and shows a **REPLAY** badge.
The recorded runs keep each stage's true mode, so a fallback stays labelled as a fallback.
`node scripts/build-static.mjs` writes `dist/index.html`: one self-contained file (UI and recorded runs) for any static host.

## Submission documents

- [docs/demo-video.mp4](docs/demo-video.mp4): 90-second demo film, 1920×1080 at 60 fps, English narration and subtitles, recorded from the live Worker: six subnets approving a clean invoice and returning x402 requirements, the fail-closed Adversarial Attack Replay (3/3 frozen), a hidden approve() memo blocked, and the hashed audit report (how it is made: [video/demo-90s](video/demo-90s/kit/README.md))
- [docs/GTM.md](docs/GTM.md): go-to-market summary
- [docs/DEMO_VIDEO_60s.md](docs/DEMO_VIDEO_60s.md): the 60-second demo video, shot by shot
- [docs/LIVE_TEST.md](docs/LIVE_TEST.md): the real DalloPay payment-link run

## Prior work

DalloPay (payment links, wallets, the `/api/pay/:id` endpoint) existed before the hackathon. Everything in this repository
(the orchestrator, the six subnet stages, the policy, the x402 settlement, the UI and the tests) was written during the hackathon.

## Layout

```
src/server.js          HTTP server: UI, JSON/SSE API, x402 pay endpoint
src/worker.js          the same API as a Cloudflare Worker (static UI from public/)
src/memo.js            Base Sepolia memos and the exact report fields the SHA-256 covers
src/anchor.js          /anchor: send the frozen proofs from a browser wallet
proofs/                the two frozen proof records (+ tx hashes once sent)
src/pipeline.js        DalloPay link read, stage order, report, Markdown
src/dallopay-link.js   DalloPay public link → invoice, link gates
src/policy.js          APPROVE / REVIEW / BLOCK fusion
src/x402.js            payment requirements, atomic units, HMAC ticket
src/subnets/sn*.js     one file per subnet stage (live call + labelled fallback); sn50-realized.js = SN50 realized paths
src/lib/chain.js       Finney registry read over JSON-RPC (xxhash/SCALE, no SDK)
public/                Web UI
scripts/               verify.mjs (judge self-check), freeze/attach proofs, scenario run, replay recording, static build, keys
docs/                  GTM summary, demo video script, live test record, demo film
video/                 demo film: Remotion composition, footage, narration and sound scripts
test/                  offline tests
```
