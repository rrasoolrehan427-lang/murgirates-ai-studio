"""Makes one rates video, start to finish.

  python run.py --category farm --cities 6 --out videos/farm.mp4

With DATABASE_URL set it uses real verified rates; without it, sample numbers with a
visible SAMPLE tag. VOICE_ENGINE=espeak gives an offline robot voice for testing."""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.chdir(os.path.dirname(os.path.abspath(__file__)))

from engine import names, rates, script_gen, voice, render, checks
from engine.config import CATEGORY

p = argparse.ArgumentParser()
p.add_argument("--category", default="farm", choices=sorted(CATEGORY))
p.add_argument("--cities", type=int, default=6)
p.add_argument("--out", default="")
p.add_argument("--require-today", action="store_true",
               help="for scheduled runs: only build when the rates are from today (Pakistan date); otherwise skip quietly")
args = p.parse_args()

engine_name = os.environ.get("VOICE_ENGINE", "edge")
checker = names.Checker()
try:
    rs, day, sample = rates.fetch(args.category, args.cities,
                                  can_speak=lambda c: script_gen.can_speak(c) and checker.ok(c))
except SystemExit as e:
    if args.require_today:
        print(f"skip: {e}")
        sys.exit(0)
    raise
checker.save()
if args.require_today and not sample:
    from datetime import datetime
    from zoneinfo import ZoneInfo
    today_pk = datetime.now(ZoneInfo("Asia/Karachi")).strftime("%Y-%m-%d")
    if str(day) != today_pk:
        print(f"skip: newest '{args.category}' rates are dated {day}, not today ({today_pk}) - no video made")
        sys.exit(0)
unreadable = [s for s in rates.SKIPPED if s not in checker.unverified]
print(f"rates: {args.category} {day} ({'SAMPLE' if sample else 'verified'}):", ", ".join(f"{r.city} {r.value}" for r in rs))
if unreadable:
    print(f"NOTE: left out, not readable as Urdu ({len(unreadable)}): " + ", ".join(unreadable))
if checker.unverified:
    print(f"NOTE: left out, not confirmed as real places ({len(checker.unverified)}): " + ", ".join(checker.unverified))
if checker.map_trouble:
    print("NOTE: the map service could not be reached for some names; they will be tried again next run")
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
    f.write(f"left out, not readable as Urdu ({len(unreadable)}): " + (", ".join(unreadable) or "none") + "\n")
    f.write(f"left out, not confirmed as real places ({len(checker.unverified)}): " + (", ".join(checker.unverified) or "none") + "\n")
    if checker.map_trouble:
        f.write("note: the map service could not be reached for some names; they will be tried again next run\n")
    if checker.unverified:
        f.write("to approve a name you know is right: edit studio-video/names/approved.txt on GitHub and add it on a new line\n")
    f.write("checks: " + ("passed" if ok else "FAILED") + "\n")
sys.exit(0 if ok else 1)
