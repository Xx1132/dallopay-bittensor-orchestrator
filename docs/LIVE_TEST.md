# Live test: a real DalloPay payment link

On 2026-12-08 (KST) a real 0.1 USDC payment link on Base was created on dallopay.com and the orchestrator was run against
the live endpoints with `DALLOPAY_DEMO_LINK` set. The payee's DalloPay nickname and the full address are left out of this
table; the link is the owner's own and appears in the demo video.

| | |
|---|---|
| Decision | **APPROVE**, composite risk 0.036, 5 of 6 subnet stages with live data, 4.0 s end to end |
| DalloPay read | `GET https://dallopay.com/api/pay/<id>` → HTTP 200 in 1.8 s; status `OPEN`, fixed 0.1 USDC, Base, direct settlement |
| Invoice | 0.1 USDC on Base to `0xaB1f…18c2` (the payee's DalloPay smart wallet), EIP-55 form applied |
| x402 | `maxAmountRequired` `100000` (0.1 USDC in 6-decimal atomic units), signed 15-minute settlement ticket |
| Finney | registry read at block 9671638, all six NetUIDs match their on-chain identities |

| Stage | Mode | Risk | What it found |
|---|---|---|---|
| A · SN64 Chutes | not-applicable | 0.00 | the link is already a structured invoice; nothing was sent to an LLM |
| B · SN60 Bitsec | partial-live | 0.03 | the payee is an upgradeable proxy (an ERC-4337 smart wallet), noted as low |
| C · SN50 Synth | live | 0.00 | USDC on its peg; no cross-asset leg; SN50 leaderboard and realized ETH path read |
| D · SN34 BitMind | not-applicable | 0.05 | no receipt, below the $5,000 evidence threshold |
| E · SN22 Desearch | fallback | 0.10 | key set, no credits yet (HTTP 402); deny-list only, labelled fallback |
| F · SN6 Numinous | live | 0.00 | the payee name is not an entity in the SN6 knowledge graph |

To repeat it with your own open link:

```bash
DALLOPAY_DEMO_LINK=https://dallopay.com/pay/<id> npm run scenarios
```
