"""Makes one rates video, start to finish.

  python run.py --category farm --cities 6 --out videos/farm.mp4

With DATABASE_URL set it uses real verified rates; without it, sample numbers with a
visible SAMPLE tag. VOICE_ENGINE=espeak gives an offline robot voice for testing."""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.chdir(os.path.dirname(os.path.abspath(__file__)))

from engine import rates, script_gen, voice, render, checks
from engine.config import CATEGORY

p = argparse.ArgumentParser()
p.add_argument("--category", default="farm", choices=sorted(CATEGORY))
p.add_argument("--cities", type=int, default=6)
p.add_argument("--out", default="")
args = p.parse_args()

engine_name = os.environ.get("VOICE_ENGINE", "edge")
rs, day, sample = rates.fetch(args.category, args.cities, can_speak=script_gen.can_speak)
print(f"rates: {args.category} {day} ({'SAMPLE' if sample else 'verified'}):", ", ".join(f"{r.city} {r.value}" for r in rs))
if rates.SKIPPED:
    print(f"NOTE: left out, no Urdu spelling yet ({len(rates.SKIPPED)}): " + ", ".join(rates.SKIPPED))
lines, entries = script_gen.build(args.category, rs)
work = "work"
timed, duration, wav = voice.assemble(lines, work, engine_name)
print(f"voice: {duration:.1f}s in {len(timed)} lines ({engine_name})")
out = args.out or f"videos/{args.category}-{day}.mp4"
os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
render.render(args.category, CATEGORY[args.category], timed, duration, entries, wav, out, work, sample, day)
ok = checks.verify(out, wav, len(lines))
print("made", out)

# A small text report saved next to the video, so anyone can see what went into it.
try:
    from datetime import datetime
    from zoneinfo import ZoneInfo
    stamp = datetime.now(ZoneInfo("Asia/Karachi")).strftime("%Y-%m-%d %H:%M") + " (Pakistan time)"
except Exception:
    stamp = "unknown time"
with open(os.path.splitext(out)[0] + ".report.txt", "w", encoding="utf-8") as f:
    f.write("MurgiRates video report\n")
    f.write(f"video: {out}\n")
    f.write(f"category: {args.category}\n")
    f.write("rates: SAMPLE numbers (not real)\n" if sample else f"rates: verified, dated {day}\n")
    f.write(f"made: {stamp}\n")
    f.write(f"in the video ({len(rs)}): " + ", ".join(f"{r.city} {r.value}" for r in rs) + "\n")
    f.write(f"left out, no Urdu spelling yet ({len(rates.SKIPPED)}): " + (", ".join(rates.SKIPPED) or "none") + "\n")
    f.write("checks: " + ("passed" if ok else "FAILED") + "\n")
sys.exit(0 if ok else 1)
