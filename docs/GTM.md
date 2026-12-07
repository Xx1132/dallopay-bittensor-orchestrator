# Go-to-market summary

DalloPay Decentralized Settlement Risk & Invoice Orchestrator · Bittensor Global Hackathon, Track 3

## The problem

Stablecoin payments settle in seconds and cannot be reversed. The checks a bank or card network runs before money moves
(is this invoice real, is this the vendor's real address, is the receipt forged, is the counterparty sanctioned,
will the price move before it settles) mostly do not exist for a USDC transfer or an x402 call. Small merchants, freelancers
and the AI agents that now pay for APIs with x402 have the least protection and the most to lose from one wrong address.

The fraud pattern that costs businesses the most is business-email compromise: a real-looking invoice from a well-known
company, with a "new remittance address". On a stablecoin rail, nothing stops it.

## The product

One API call (or one pasted DalloPay payment link) before money moves. Six Bittensor subnets each answer one question,
and the policy fuses their answers into **APPROVE** (x402 payment requirements and a signed 15-minute settlement ticket),
**REVIEW** (held, with the reason) or **BLOCK** (no payment requirements are issued). Every decision ships with an audit
report: per-subnet evidence, the call log with latencies, and a SHA-256 report hash.

| Question before paying | Subnet |
|---|---|
| What is this request, as a structured invoice? | SN64 Chutes |
| Is the payee address or memo a trap (contract, proxy, EIP-7702, approve() calldata, hidden characters)? | SN60 Bitsec |
| How much can the value move before it settles, and is the stablecoin holding its peg? | SN50 Synth |
| Is the receipt image AI-generated? | SN34 BitMind |
| What does the web say about this counterparty? | SN22 Desearch |
| Is the payee pretending to be a company the knowledge graph tracks? | SN6 Numinous |

## Why this wins over a single-model checker

- **Decentralized evidence, not one vendor's opinion.** Each answer comes from a different subnet's miners, and the report says
  which subnet produced which piece of evidence. No single model or provider decides alone.
- **Honest degradation.** Every stage says whether it ran live, partially, not at all, or on a labelled fallback, and
  `STRICT_LIVE` turns any fallback into a review. A compliance team can see exactly how much of a decision was live.
- **It is attached to a real payment product.** DalloPay already issues stablecoin payment links (USDC on Base, Ethereum and
  Solana; USDT on Ethereum, Solana and Tron). A link is read as a structured invoice from DalloPay's public, read-only API, so the
  orchestrator checks real payments, not just demo text.
- **It speaks x402.** An approved run returns standard x402 "exact" payment requirements, so an AI agent that already pays
  with x402 can put this check in front of every payment without changing how it pays.

## Who pays, and how

| Segment | How they use it | Pricing model (planned) |
|---|---|---|
| DalloPay merchants and freelancers | Built into the payment-link flow: the payer sees the decision before signing; the merchant sees the audit report | Included for small links; per-check fee above a threshold |
| AI agents paying with x402 | Call `/api/settle` before every outbound payment; get APPROVE + payment requirements, or a reason | Per check, paid with x402 itself (a few cents, priced over the subnet costs) |
| Wallets, payment processors and marketplaces | Pre-transfer risk API for outgoing stablecoin transfers | Monthly plan with an included volume of checks |
| Finance teams (accounts payable) | Paste the invoice or link; keep the audit report as the approval record | Seat + volume |

The cost of a check is the sum of the subnet calls it made (each recorded in the call log), so the price can follow cost per stage.

## Distribution

1. **Inside DalloPay first.** Every DalloPay payment link is a place to show the check; the merchant gets the report with the link.
2. **x402 ecosystem.** Publish the endpoint as an x402 resource and as a tool in DalloPay's existing MCP server, so agent
   frameworks can call it in one step.
3. **Bittensor ecosystem.** The orchestrator is a showcase of several subnets producing one decision; each subnet team can point to it
   as a production use of their API.
4. **Content.** Short write-ups of real fraud patterns (BEC "new remittance address", forged receipts, approve() memos) with the
   scenario that catches each one.

## Roadmap after the hackathon

- Turn every keyed subnet live (SN64 and SN22 need credits; SN60 per-project findings need a Bitsec key).
- Payer-side check on the DalloPay payment page, before the wallet signs.
- Real sanctions data in stage E (the current deny-list is a test fixture) and an operator review queue for REVIEW decisions.
- Per-merchant policy (weights, thresholds, evidence rules) and signed reports anchored on-chain.

## Status today (2026-12-08)

- Working prototype: 19 offline tests; 7 scenarios plus a real DalloPay payment link run against the live endpoints with the expected decisions.
- Live now: SN6 Numinous, SN34 BitMind, SN50 Synth (keyless validator data), SN60 Bitsec (registry), the Finney registry check.
- Fallback now, labelled as such: SN64 Chutes and SN22 Desearch (keys set, waiting for credits).
- DalloPay (payment links, wallets) existed before the hackathon; the orchestrator in this repository was built during it.
