"""Makes the voice files with Microsoft's free Asad voice (edge-tts). Runs on GitHub.

Makes three things in voice/out/:
  urdu-full.mp3      the whole Urdu test script, to listen to
  punjabi-full.mp3   the same lines in Punjabi (written in Urdu letters), to listen to
  lines/urdu-N.mp3   every Urdu line on its own, used to build the video
"""
import asyncio
import pathlib

import edge_tts

HERE = pathlib.Path(__file__).parent
OUT = HERE / "out"
LINES = OUT / "lines"
LINES.mkdir(parents=True, exist_ok=True)
VOICE = "ur-PK-AsadNeural"


def read_lines(name: str) -> list[str]:
    text = (HERE / name).read_text(encoding="utf-8")
    return [line.strip() for line in text.splitlines() if line.strip()]


async def save(text: str, path: pathlib.Path, rate: str = "-8%") -> None:
    await edge_tts.Communicate(text, VOICE, rate=rate).save(str(path))
    print("made", path, path.stat().st_size, "bytes")


async def main() -> None:
    urdu = read_lines("test_script.txt")
    punjabi = read_lines("punjabi_script.txt")
    await save(" ".join(urdu), OUT / "urdu-full.mp3")
    await save(" ".join(urdu), OUT / "urdu-slow.mp3", rate="-16%")
    await save(" ".join(punjabi), OUT / "punjabi-full.mp3")
    for i, line in enumerate(urdu, 1):
        await save(line, LINES / f"urdu-{i}.mp3")
    guest = read_lines("guest_script.txt")
    guest_dir = OUT / "guest"
    guest_dir.mkdir(exist_ok=True)
    for i, line in enumerate(guest, 1):
        await save(line, guest_dir / f"guest-{i}.mp3")
    farm = read_lines("farm_script.txt")
    farm_dir = OUT / "farm"
    farm_dir.mkdir(exist_ok=True)
    for i, line in enumerate(farm, 1):
        await save(line, farm_dir / f"farm-{i}.mp3")


asyncio.run(main())
