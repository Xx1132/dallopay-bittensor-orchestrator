import asyncio, json, edge_tts
async def main():
    for sid, text in json.load(open('lines.json', encoding='utf-8')):
        await edge_tts.Communicate(text, 'en-US-AndrewNeural', rate='+8%').save(f'{sid}.mp3')
asyncio.run(main())
