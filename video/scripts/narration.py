# English narration for the film: one clip per line with edge-tts (en-US-AndrewNeural), lengths to public/audio/narration.json.
# Usage: python scripts/narration.py   (needs `pip install edge-tts`; the scene times live in src/timeline.ts)
import asyncio, json, os, subprocess, sys
LINES = [
  ("n1", "AI agents can spend money now. So who stops a bad invoice?"),
  ("n2", "DalloPay, settled by six Bittensor subnets."),
  ("n3", "First, the chain. Every run reads the live Finney metagraph for all six subnets: the TAO staked in each, and how far its validators agree. Stale and inactive validators are dropped, and the rest becomes each subnet's vote weight."),
  ("n4", "Now a real invoice. Six subnets answer in parallel, and every request is signed as an Ed25519 dendrite synapse. Votes are weighted by stake, and approval needs a two-thirds supermajority. Approved, with x402 payment requirements ready."),
  ("n5", "Now the attacks. A poisoned look-alike address, laundering instructions, and a manipulated exchange rate, all at once. The moment any subnet vetoes, the whole settlement freezes. Stake can't outvote a veto. Three attacks, three freezes, and no payment is issued."),
  ("n6", "Every report is hashed. Settlements and blocks become memos for Base Sepolia, and one command re-reads the chain and checks every hash and signature."),
  ("n7", "DalloPay. Safe stablecoin settlement, powered by Bittensor."),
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
