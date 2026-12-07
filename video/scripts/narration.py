# English narration for the film: one clip per line with edge-tts (en-US-AndrewNeural), lengths to public/audio/narration.json.
# Usage: python scripts/narration.py   (needs `pip install edge-tts`; the scene times live in src/timeline.ts)
import asyncio, json, os, subprocess, sys
LINES = [
  ("n1", "AI agents can spend money now. So who stops a bad invoice?"),
  ("n2", "DalloPay, with six Bittensor subnets."),
  ("n3", "Here's a real ten-cent USDC payment link on Base. Six subnets check it in parallel: the invoice, the contract, market risk, the receipt, reputation, and impersonation. Approved in about four seconds, with x402 payment requirements ready to sign."),
  ("n4", "Now, an attack. This invoice hides an unlimited token approval inside its memo. Bitsec, on subnet sixty, catches it, and the policy gate fails closed. Blocked. No payment requirements are issued."),
  ("n5", "Every decision is fused from six independent subnets, checked against the Finney chain, and hashed into an audit report. It's priced per check, for merchants, AI agents, and wallets."),
  ("n6", "DalloPay. Safe stablecoin settlement, powered by Bittensor."),
]
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio")
async def main():
    import edge_tts
    os.makedirs(OUT, exist_ok=True)
    for sid, text in LINES:
        await edge_tts.Communicate(text, "en-US-AndrewNeural", rate="+6%").save(os.path.join(OUT, f"{sid}.mp3"))
asyncio.run(main())
ffprobe = sys.argv[1] if len(sys.argv) > 1 else "ffprobe"
lengths = {sid: float(subprocess.check_output([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", os.path.join(OUT, f"{sid}.mp3")]).decode().strip()) for sid, _ in LINES}
json.dump({"lines": dict(LINES), "lengths": lengths}, open(os.path.join(OUT, "narration.json"), "w"), indent=2)
print(lengths)
