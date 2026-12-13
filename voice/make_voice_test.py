"""Makes three Urdu voice samples of the test script with Microsoft's free neural voices (edge-tts).
Runs on GitHub (see .github/workflows/voice-test.yml) and puts the MP3 files in voice/out/."""
import asyncio
import pathlib

import edge_tts

HERE = pathlib.Path(__file__).parent
TEXT = (HERE / "test_script.txt").read_text(encoding="utf-8").strip()
OUT = HERE / "out"
OUT.mkdir(exist_ok=True)

SAMPLES = [
    ("1-asad-male.mp3", "ur-PK-AsadNeural", "+0%"),
    ("2-asad-male-slower.mp3", "ur-PK-AsadNeural", "-12%"),
    ("3-uzma-female.mp3", "ur-PK-UzmaNeural", "+0%"),
]


async def main() -> None:
    for name, voice, rate in SAMPLES:
        await edge_tts.Communicate(TEXT, voice, rate=rate).save(str(OUT / name))
        print("made", name, (OUT / name).stat().st_size, "bytes")


asyncio.run(main())
