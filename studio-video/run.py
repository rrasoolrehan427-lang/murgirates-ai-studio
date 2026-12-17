"""Makes one rates video, start to finish.

  python run.py --category farm --cities 6 --out videos/farm.mp4

With DATABASE_URL set it uses real verified rates; without it, sample numbers with a
visible SAMPLE tag. VOICE_ENGINE=espeak gives an offline robot voice for testing."""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.chdir(os.path.dirname(os.path.abspath(__file__)))

from engine import names, rates, script_gen, voice, render, checks, studio_db
from engine.config import CATEGORY

p = argparse.ArgumentParser()
p.add_argument("--category", default="farm", choices=sorted(CATEGORY))
p.add_argument("--cities", type=int, default=6)
p.add_argument("--out", default="")
p.add_argument("--require-today", action="store_true",
               help="for scheduled runs: only build when the rates are from today (Pakistan date); otherwise skip quietly")
p.add_argument("--min-rates", type=int, default=0,
               help="skip quietly unless at least this many of today's rates pass all checks")
p.add_argument("--tag", default="", help="word added to the video's file name, e.g. reel or full")
p.add_argument("--fit-reel", action="store_true",
               help="speak as many cities as fit in the reel time limit set on the dashboard's Platforms page")
p.add_argument("--skip-if-done", action="store_true",
               help="skip quietly when this video's report already exists (an earlier attempt made it)")
args = p.parse_args()


def _today_pk():
    from datetime import datetime
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo("Asia/Karachi")).strftime("%Y-%m-%d")


suffix = f"-{args.tag}" if args.tag else ""
if args.skip_if_done:
    done_report = args.out and os.path.splitext(args.out)[0] + ".report.txt" \
        or f"videos/{args.category}-{_today_pk()}{suffix}.report.txt"
    if os.path.exists(done_report):
        print(f"skip: {done_report} already exists - an earlier attempt made today's video")
        sys.exit(0)

if args.require_today:
    allowed, why = studio_db.may_make()
    if not allowed:
        print(f"skip: {why} - no video made")
        sys.exit(0)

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
if args.require_today and not sample and str(day) != _today_pk():
    print(f"skip: newest '{args.category}' rates are dated {day}, not today ({_today_pk()}) - no video made")
    sys.exit(0)
if args.min_rates and rates.USABLE_TOTAL < args.min_rates:
    print(f"skip: only {rates.USABLE_TOTAL} usable rates so far (waiting for {args.min_rates}) - no video made")
    sys.exit(0)
unreadable = [s for s in rates.SKIPPED if s not in checker.unverified]
if not sample:
    print(f"sources: only {', '.join(rates.SOURCES)} - {rates.OTHER_SOURCES} rates from other sources left out")
print(f"rates: {args.category} {day} ({'SAMPLE' if sample else 'verified'}):", ", ".join(f"{r.city} {r.value}" for r in rs))
if unreadable:
    print(f"NOTE: left out, not readable as Urdu ({len(unreadable)}): " + ", ".join(unreadable))
if checker.unverified:
    print(f"NOTE: left out, not confirmed as real places ({len(checker.unverified)}): " + ", ".join(checker.unverified))
if rates.HELD:
    print(f"NOTE: held back by the number guard (allowed {rates.GUARD_RANGE[0]}-{rates.GUARD_RANGE[1]}): "
          + ", ".join(f"{r.city} {r.value}" for r in rates.HELD))
if checker.map_trouble:
    print("NOTE: the map service could not be reached for some names; they will be tried again next run")
work = "work"
limit = studio_db.reel_seconds() if args.fit_reel else None
target = (limit - 4) if limit else None   # a few seconds of room for the ending
while True:
    truncated = rates.USABLE_TOTAL > len(rs)
    lines, entries = script_gen.build(args.category, rs, truncated=truncated)
    timed, duration, wav = voice.assemble(lines, work, engine_name)
    if not target or duration <= target or len(rs) <= 1:
        break
    # too long: drop cities in proportion to the overrun, then try again (voices are cached)
    per = duration / max(len(lines), 1)
    drop = max(1, int((duration - target) / per) + 1)
    print(f"fit: {duration:.1f}s is over the {limit}s reel limit - speaking {len(rs) - drop} cities instead of {len(rs)}")
    rs = rs[:max(1, len(rs) - drop)]
if truncated:
    print(f"note: {len(rs)} of {rates.USABLE_TOTAL} usable rates in this video; the outro points to murgirate.pk")
print(f"voice: {duration:.1f}s in {len(timed)} lines ({engine_name})" + (f" - reel limit {limit}s" if limit else ""))
out = args.out or f"videos/{args.category}-{day}{suffix}.mp4"
os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
render.render(args.category, CATEGORY[args.category], timed, duration, entries, wav, out, work, sample, day)
ok = checks.verify(out, wav, len(lines))
print("made", out)
if os.environ.get("GITHUB_OUTPUT"):
    with open(os.environ["GITHUB_OUTPUT"], "a") as gh:
        gh.write(f"video={out}\n")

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
    if not sample:
        f.write(f"sources: only {', '.join(rates.SOURCES)} ({rates.OTHER_SOURCES} rates from other sources left out)\n")
    f.write(f"made: {stamp}\n")
    f.write(f"in the video ({len(rs)}): " + ", ".join(f"{r.city} {r.value}" for r in rs) + "\n")
    if truncated:
        f.write(f"this video carries {len(rs)} of {rates.USABLE_TOTAL} usable rates today; the outro points to murgirate.pk\n")
    f.write(f"left out, not readable as Urdu ({len(unreadable)}): " + (", ".join(unreadable) or "none") + "\n")
    f.write(f"left out, not confirmed as real places ({len(checker.unverified)}): " + (", ".join(checker.unverified) or "none") + "\n")
    if rates.HELD:
        f.write(f"held back by the number guard - too far from today's other rates (allowed "
                f"{rates.GUARD_RANGE[0]}-{rates.GUARD_RANGE[1]}) ({len(rates.HELD)}): "
                + ", ".join(f"{r.city} {r.value}" for r in rates.HELD) + "\n")
        f.write("check these on the website; if a number is really right, it will be spoken again once it is in line\n")
    if checker.map_trouble:
        f.write("note: the map service could not be reached for some names; they will be tried again next run\n")
    if checker.unverified:
        f.write("to approve a name you know is right: edit studio-video/names/approved.txt on GitHub and add it on a new line\n")
    f.write("checks: " + ("passed" if ok else "FAILED") + "\n")
studio_db.record_made(out, args.category, day, rs, lines, sample, ok)
sys.exit(0 if ok else 1)
