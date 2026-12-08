# Demo film build

`docs/demo-video.mp4` (1920×1080, 60 fps, H.264 + AAC, 79 s) is a [Remotion](https://www.remotion.dev) composition built around
two real runs of the orchestrator and the live Finney metagraph. Nothing in it is mocked: the metagraph table is the `/api/metagraph`
answer at the recorded block, the APPROVE clip is the clean invoice with its real stake-weighted tally, the attack clip is the
Fail-Closed Adversarial Replay, and the terminal lines are an excerpt of a real `verify.mjs` run against the deployed Worker
(`public/footage/verify.txt`). Every number the film overlays is read from `public/footage/marks.json`.

| Time | Scene |
|---|---|
| 0–8 s | Hook: "AI agents can spend money. Who stops a bad invoice?", then the title card |
| 8–23 s | Live Finney metagraph: TAO stake, validators kept after the stale/inactive filter, stake-weighted vTrust, vote weight per subnet |
| 23–41 s | Real clean-invoice run: six subnets with Ed25519-signed synapses, the stake-weighted tally against the ⅔ quorum, APPROVE |
| 41–60 s | Adversarial Replay: three attacks, the first veto freezes each settlement (SN60, SN22, SN50) with its stake share |
| 60–71 s | Report hashes → BLOCK and SETTLE memos → Base Sepolia calldata, and the `verify.mjs` checks |
| 71–79 s | Outro with the repository URL |

The anchoring card shows the transaction hash once `proofs/*.json` carry one; until the operator sends them from `/anchor` it says so.
The look (field haze, grain, glass blocks, glow borders, Pretendard) uses the design tokens of dallopay.com (`src/tokens.json`).
Pretendard is under the SIL Open Font License. All sound is generated in code (`scripts/audio.mjs`); the narration is
Microsoft Edge neural TTS (`en-US-AndrewNeural`). No third-party music or footage.

## Steps

`node_modules` must provide `remotion`, `@remotion/cli`, `@remotion/bundler`, `@remotion/renderer`, `react` and `playwright-core`
(any Remotion 4 project's install works; here it is a junction to one).

1. **Footage.** Start the orchestrator (`npm start` or the `orchestrator-replay` preview on 8790), then
   `node scripts/footage.mjs <playwright-core dir> <ffmpeg.exe> http://localhost:8790`. Records the clean run and the replay at 2400×2250
   through the DevTools screencast and writes `public/footage/{approve,attack}.mp4`, `marks.json` (marks, run data, metagraph). Put the
   proof records in `marks.json` from `proofs/*.json` (they are what `/anchor` sends), and save `node ../scripts/verify.mjs > public/footage/verify.txt`.
2. **Narration.** `python scripts/narration.py` (needs `edge-tts`) → `public/audio/n1…n7.mp3` and `narration.json`.
3. **Sound.** `node scripts/audio.mjs` → ambient bed and UI sounds in `public/audio/`.
4. **Review stills.** `node scripts/stills.mjs <chrome.exe> 6.5 16 33 46 57 65 75` → `out/stills/`.
5. **Render.** `node scripts/render.mjs <chrome.exe>` → `out/demo-video.mp4` (CRF 20, about 290 MB: the moving grain is expensive).
6. **Publish size.** `ffmpeg -i out/demo-video.mp4 -c:v libx264 -preset slow -crf 27 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a copy -movflags +faststart docs/demo-video.mp4`
   (about 20 MB; the grain softens, text stays sharp).

Footage, audio and renders are not committed (`.gitignore`); only the scripts and the composition are.
