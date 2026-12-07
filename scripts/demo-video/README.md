# Demo video build

`docs/demo-video.mp4` (1280×720, 30 fps, H.264 + AAC, about 74 s) is produced by these scripts from a real run of the
orchestrator: nothing in the pipeline panels is mocked. The title, architecture and go-to-market cards are HTML drawn
over the live page during the take.

1. **Narration.** `tts.py` turns `lines.json` (one line per scene) into `s1.mp3`…`s8.mp3` with
   [edge-tts](https://github.com/rany2/edge-tts), voice `en-US-AndrewNeural`. Write each clip's length to `durations.txt`
   (`s1.mp3 8.28` per line, from `ffprobe`).
2. **Take.** Start the server (`PORT=8790 npm start`), then
   `node record.mjs <playwright-core> http://localhost:8790/ https://dallopay.com/pay/<open link id> .`
   It drives Chrome headless at 1280×720, records every frame through the DevTools screencast with its timestamp,
   draws a cursor and click ripples, and plays one scene per narration clip. It writes `frames/` and `raw.json`.
3. **Edit.** `node build.mjs <ffmpeg> demo-video.mp4` keeps real time everywhere except the wait between pressing
   *Run* and the decision: that stretch is fast-forwarded (1.7–2.6×) and labelled on screen
   "live subnet calls · fast-forwarded". The latencies in the call log stay the real ones. Each narration clip starts
   at its scene, and a scene whose narration is longer than the action holds its last frame.
