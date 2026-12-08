# English narration with Microsoft Edge neural TTS (edge-tts), one mp3 per line, with word timings for the subtitles.
# Usage: python narrate.py <lines.json> <out dir> [voice] [rate]
#   lines.json = [{"id": "n1", "text": "..."}, ...]   ->  <out>/n1.mp3 ... and <out>/narration.json
import asyncio, json, os, sys, edge_tts

lines_file, out = sys.argv[1], sys.argv[2]
voice = sys.argv[3] if len(sys.argv) > 3 else "en-US-AndrewNeural"
rate = sys.argv[4] if len(sys.argv) > 4 else "+4%"
lines = json.load(open(lines_file, encoding="utf-8"))
os.makedirs(out, exist_ok=True)

async def one(line):
    words, audio = [], bytearray()
    com = edge_tts.Communicate(line["text"], voice, rate=rate, boundary="WordBoundary")
    async for chunk in com.stream():
        if chunk["type"] == "audio":
            audio += chunk["data"]
        elif chunk["type"] == "WordBoundary":
            words.append({"w": chunk["text"], "at": chunk["offset"] / 1e7, "d": chunk["duration"] / 1e7})
    open(os.path.join(out, line["id"] + ".mp3"), "wb").write(audio)
    # 24 kHz 48 kbit/s mono mp3 from edge-tts: length from the byte count, refined by the last word's end.
    length = len(audio) * 8 / 48000
    if words:
        length = max(length, words[-1]["at"] + words[-1]["d"])
    return {"id": line["id"], "text": line["text"], "length": round(length, 3), "words": words}

async def main():
    res = []
    for line in lines:
        res.append(await one(line))
    json.dump(res, open(os.path.join(out, "narration.json"), "w", encoding="utf-8"), indent=1)
    for r in res:
        print(r["id"], r["length"], len(r["words"]), "words")

asyncio.run(main())
