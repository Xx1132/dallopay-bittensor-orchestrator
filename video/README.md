# Demo film build

`docs/demo-video.mp4` (1920×1080, 60 fps, H.264 + AAC, 65 s) is a [Remotion](https://www.remotion.dev) composition built around
two real runs of the orchestrator. Nothing in the run footage is mocked: the APPROVE clip settles a real 0.1 USDC DalloPay link on
Base, the BLOCK clip is the memo-injection scenario, and every number the film overlays (run time, composite risk, live stages,
x402 amount) is read from what the page showed during that recording.

| Time | Scene |
|---|---|
| 0–8 s | Hook: "AI Agents can spend money. Who stops a bad invoice?", then the title card |
| 8–26 s | Real APPROVE run of a DalloPay link; the six subnets light as their stage cards return; x402 requirements |
| 26–42 s | Attack invoice: SN60 finds the `approve()` calldata in the memo, the gate fails closed, no x402 is issued |
| 42–56 s | Architecture flow, then three cards (real link, fail-closed gate, six subnets) and the go-to-market line |
| 56–65 s | Outro with the repository URL |

The look (field haze, grain, glass blocks, glow borders, Pretendard) uses the design tokens of dallopay.com (`src/tokens.json`).
Pretendard is under the SIL Open Font License. All sound is generated in code (`scripts/audio.mjs`); the narration is
Microsoft Edge neural TTS (`en-US-AndrewNeural`). No third-party music or footage.

## Steps

`node_modules` must provide `remotion`, `@remotion/cli`, `@remotion/bundler`, `@remotion/renderer`, `react` and `playwright-core`
(any Remotion 4 project's install works; here it is a junction to one).

1. **Footage.** Start the orchestrator (`npm start`, wait for the SN50 warm-up), then
   `node scripts/footage.mjs <playwright-core dir> <ffmpeg.exe> http://localhost:8787 https://dallopay.com/pay/<id>`.
   Records both runs at 2400×2250 through the DevTools screencast and writes `public/footage/{approve,block}.mp4` and `marks.json`
   (when each stage returned and when the decision appeared).
2. **Narration.** `python scripts/narration.py` (needs `edge-tts`) → `public/audio/n1…n6.mp3` and `narration.json`.
3. **Sound.** `node scripts/audio.mjs` → ambient bed and UI sounds in `public/audio/`.
4. **Review stills.** `node scripts/stills.mjs <chrome.exe> 6.5 17.5 33 50.5` → `out/stills/`.
5. **Render.** `node scripts/render.mjs <chrome.exe>` → `out/demo-video.mp4` (CRF 20, about 290 MB: the moving grain is expensive).
6. **Publish size.** `ffmpeg -i out/demo-video.mp4 -c:v libx264 -preset slow -crf 27 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a copy -movflags +faststart docs/demo-video.mp4`
   (about 20 MB; the grain softens, text stays sharp).

Footage, audio and renders are not committed (`.gitignore`); only the scripts and the composition are.
