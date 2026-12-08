# 60초 데모 영상 촬영 순서

> 완성본: [demo-video.mp4](demo-video.mp4) (79초, 1920×1080, 60fps, 영어 내레이션과 자막). 흐름: Finney metagraph 스테이크 가중치 → 여섯 서브넷의 스테이크 가중 합의로 정산 승인 → Fail-Closed Adversarial Replay(세 공격, 첫 거부에 정산 동결) → 보고서 해시와 Base Sepolia memo, verify.mjs 확인. 만드는 방법은 [video/](../video/README.md)에 있습니다. 아래 순서는 손으로 다시 찍을 때의 예전 대본입니다.

영어 내레이션(심사위원용)과 화면 동작을 시간 순서로 적었습니다. 화면은 로컬 서버(`npm start` → http://localhost:8787)로 찍습니다.
재생(REPLAY) 화면이 아니라 실제 호출이 보여야 하기 때문입니다.

> 2026-12-08 다시 만듦: Bittensor-native core(실시간 metagraph 스테이크 가중 합의, Ed25519 dendrite synapse 서명, 스테이크가 붙은 동결 타임라인)를 넣은 뒤의 실제 실행 두 개와 실제 metagraph·verify 출력으로 새로 만들었습니다. Base Sepolia 두 tx는 운영자가 `/anchor`에서 서명하기 전이라, 영상의 앵커 카드는 tx 해시 대신 "one wallet-signed tx · /anchor"를 보여 줍니다(서명 뒤 `marks.json`의 proofs를 고치고 다시 렌더하면 해시가 나옵니다).

## 촬영 전 준비 (영상에 넣지 않음)

1. `npm run check-keys`: BitMind가 `HTTP 200 LIVE`인지 확인합니다.
2. `npm start`를 실행하고 터미널에 `SN50 realized-path warm-up done`이 뜰 때까지 기다립니다(약 1분). 그래야 SN50 단계가 첫 실행부터 실제 데이터를 씁니다.
3. 브라우저 창을 1440×900 정도로 맞추고, 시나리오를 한 번씩 미리 돌려 캐시를 채웁니다.
4. 열린 0.1 USDC 달로페이 결제 링크 주소를 메모장에 복사해 둡니다.
5. 화면에 계정 이름·지갑 주소가 보여도 괜찮은지 확인합니다. 원하지 않으면 링크 장면(0:40~0:50)은 빼거나 흐리게 처리합니다.

## 촬영 순서

| 시간 | 화면에서 할 일 | 내레이션 (영어) |
|---|---|---|
| 0:00–0:06 | 첫 화면. 헤더의 서브넷 배지 6개를 마우스로 훑습니다 | "Stablecoin payments can't be reversed. DalloPay checks every payment with six Bittensor subnets before money moves." |
| 0:06–0:16 | 'Clean vendor payment' → Run. 6개 카드가 차례로 채워지고 Call log가 쌓이는 것을 보여 줍니다 | "Chutes structures the invoice, Bitsec checks the address and memo, Synth prices the risk, BitMind checks the receipt, Desearch the counterparty, and Numinous the knowledge graph." |
| 0:16–0:22 | APPROVE 결과 → 'x402 settlement' 탭 클릭 | "All gates pass, so it returns standard x402 payment requirements and a signed settlement ticket." |
| 0:22–0:30 | 'AI-generated receipt' → Run. D 카드의 'AI-generated (96%)'과 BLOCK을 가리킵니다 | "A forged receipt: BitMind on subnet 34 flags it as AI-generated, and the payment is blocked." |
| 0:30–0:40 | 'Invoice claiming to be Microsoft (BEC)' → Run. F 카드의 문구와 REVIEW를 가리킵니다 | "A fake Microsoft invoice with a new address: Numinous' knowledge graph on subnet 6 knows Microsoft, so the payment is held for verification." |
| 0:40–0:50 | 입력칸에 달로페이 링크를 붙여넣고 Run. A 카드의 NOT-APPLICABLE과 결과 위의 'DalloPay link … OPEN'을 보여 줍니다 | "It also reads real DalloPay payment links directly, with no LLM parsing, and checks the payee with the same subnets." |
| 0:50–0:56 | 'Call log' 탭 → 'Audit report' 탭. FALLBACK 표시가 있는 카드를 잠깐 가리킵니다 | "Every call is logged with its latency, and any stage on fallback is labelled. Nothing is reported as live unless it was." |
| 0:56–1:00 | 'On-chain subnet registry'의 ✓ on-chain 6줄 | "Each subnet is verified on the Finney chain. DalloPay: safe stablecoin settlement, powered by Bittensor." |

## 촬영 팁

- 실행 버튼을 누른 뒤 카드가 다 채워질 때까지 1~4초 걸립니다. 편집에서 대기 시간을 잘라도 됩니다(Call log의 지연 시간 숫자는 그대로 남습니다).
- SN64·SN22 카드가 FALLBACK으로 나오는 것은 사실 그대로입니다. 가리거나 편집하지 마세요. 내레이션의 "labelled" 문장이 그 장면을 설명합니다.
- 영상 설명란에는 저장소 주소와 이 문장을 넣습니다: "SN64 Chutes and SN22 Desearch run on labelled fallbacks until their credits are topped up."
