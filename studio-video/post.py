"""Posts a finished video as a Reel to the Facebook Page or to Instagram.

    python post.py --video videos/farm-2026-12-17-reel.mp4 --state DRAFT
    python post.py --video videos/farm-2026-12-17-reel.mp4 --platform instagram

--state DRAFT      the Reel waits in your Page's drafts; only you see it (default, safe)
--state PUBLISHED  the Reel goes public on the Page

Needs the GitHub secrets FB_PAGE_TOKEN and FB_PAGE_ID. Without them it does nothing.
A small ".posted.txt" file is written next to the video, so the same video is never
posted twice even if a run is repeated."""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from engine import studio_db, youtube

GRAPH = "https://graph.facebook.com/v26.0"
RUPLOAD = "https://rupload.facebook.com/video-upload/v26.0"
IG_RUPLOAD = "https://rupload.facebook.com/ig-api-upload/v26.0"

# Caption title per category, in Urdu and English.
TITLE = {
    "farm": ("آج کے فارم ریٹ", "Farm rates"),
    "mandi": ("آج کے منڈی ریٹ", "Mandi rates"),
    "meat": ("آج چکن شاپ پر مرغی کے گوشت کا ریٹ، فی کلو", "Chicken shop rates per kg"),
    "live": ("آج زندہ مرغی کا ریٹ، فی کلو", "Live chicken rates per kg"),
    "egg": ("آج انڈوں کا ریٹ، فی درجن", "Egg rates per dozen"),
    "supply": ("آج کے سپلائی ریٹ", "Supply rates"),
}
# Extra lines under the title for some categories (the voice stays short).
NOTE = {
    "meat": ["دکان کا ریٹ منڈی سے تھوڑا زیادہ ہوتا ہے، کیونکہ اس میں مزدوری، صفائی اور گاڑی کا کرایہ شامل ہوتا ہے۔ "
             "یہ فرق تھوڑا ہی ہونا چاہیے، دُگنا نہیں۔",
             "Shop rates are a little above the mandi rate because of labour, cleaning and transport - "
             "the difference should be small, never double."],
}
TAGS = {
    "farm": "#FarmRate", "mandi": "#MandiRate", "meat": "#ChickenRate",
    "live": "#LiveChickenRate", "egg": "#EggRate", "supply": "#PoultrySupply",
}


def say(text):
    print(text, flush=True)


def call(method, url, params=None, headers=None, body=None):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            err = json.load(e).get("error", {})
            msg = err.get("message", "") + (f" (code {err.get('code')})" if err.get("code") else "")
        except Exception:
            msg = str(e)
        raise SystemExit(f"Facebook said: {msg}")


def duration_of(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "default=nw=1:nk=1", path], capture_output=True, text=True)
    return float(out.stdout.strip() or 0)


def caption(video, platform="facebook"):
    """Builds the caption from the video's report file (category, date, cities)."""
    base = os.path.splitext(video)[0]
    report = {}
    if os.path.exists(base + ".report.txt"):
        for line in open(base + ".report.txt", encoding="utf-8"):
            k, _, v = line.partition(":")
            report[k.strip()] = v.strip()
    cat = report.get("category") or os.path.basename(video).split("-")[0]
    day = report.get("rates", "").replace("verified, dated", "").strip()
    ur, en = TITLE.get(cat, ("آج کے ریٹ", "Today's rates"))
    lines = [f"{ur} - {day}" if day else ur,
             f"{en} {day}".strip(),
             "",
             *[n for n in NOTE.get(cat, [])],
             *([""] if cat in NOTE else []),
             "پوری فہرست اور ہر شہر کا ریٹ: murgirate.pk" + (" (لنک بائیو میں)" if platform == "instagram" else ""),
             "Full list for every city: murgirate.pk" + (" - link in bio" if platform == "instagram" else ""),
             "",
             f"#MurgiRates {TAGS.get(cat, '')} #Pakistan #PoultryRates".strip()]
    mine = studio_db.hashtags(platform, "\n".join(lines))
    if mine is not None:                 # the dashboard's Keywords page decides the hashtags
        lines[-1] = " ".join(mine)
        if not mine:
            lines = lines[:-2]
    return "\n".join(lines)


def post_facebook(video, state, token, page):
    size = os.path.getsize(video)
    start = call("POST", f"{GRAPH}/{page}/video_reels", {"upload_phase": "start", "access_token": token})
    vid = start.get("video_id")
    if not vid:
        raise SystemExit("Facebook did not start an upload session")
    with open(video, "rb") as f:
        data = f.read()
    up = call("POST", f"{RUPLOAD}/{vid}", headers={
        "Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size),
        "Content-Type": "application/octet-stream"}, body=data)
    if not up.get("success"):
        raise SystemExit(f"upload was not accepted: {up}")
    fin = call("POST", f"{GRAPH}/{page}/video_reels", {
        "access_token": token, "video_id": vid, "upload_phase": "finish",
        "video_state": state, "description": caption(video, "facebook")})
    if not fin.get("success"):
        raise SystemExit(f"finish was not accepted: {fin}")
    # Wait until Facebook has processed the video, so a problem shows up here and not later.
    status = {}
    for _ in range(40):
        time.sleep(15)
        status = call("GET", f"{GRAPH}/{vid}", {"fields": "status", "access_token": token}).get("status", {})
        vs = status.get("video_status")
        if vs in ("ready", "published") or status.get("publishing_phase", {}).get("status") == "complete":
            break
        if vs == "error" or any(status.get(k, {}).get("status") == "error"
                                for k in ("uploading_phase", "processing_phase", "publishing_phase")):
            raise SystemExit(f"Facebook could not process the video: {json.dumps(status)}")
    return vid, f"state {state}, status {status.get('video_status', '?')}"


def post_instagram(video, token, ig_user):
    size = os.path.getsize(video)
    box = call("POST", f"{GRAPH}/{ig_user}/media", {
        "media_type": "REELS", "upload_type": "resumable", "share_to_feed": "true",
        "caption": caption(video, "instagram"), "access_token": token})
    cid = box.get("id")
    if not cid:
        raise SystemExit("Instagram did not create a media container")
    with open(video, "rb") as f:
        data = f.read()
    up = call("POST", f"{IG_RUPLOAD}/{cid}", headers={
        "Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size),
        "Content-Type": "application/octet-stream"}, body=data)
    if not up.get("success"):
        raise SystemExit(f"Instagram upload was not accepted: {up}")
    # Instagram must finish processing the video before it can be published.
    code = ""
    for _ in range(40):
        time.sleep(15)
        st = call("GET", f"{GRAPH}/{cid}", {"fields": "status_code,status", "access_token": token})
        code = st.get("status_code", "")
        if code == "FINISHED":
            break
        if code in ("ERROR", "EXPIRED"):
            raise SystemExit(f"Instagram could not process the video: {st.get('status', code)}")
    if code != "FINISHED":
        raise SystemExit("Instagram was still processing the video after 10 minutes; it will be tried next run")
    pub = call("POST", f"{GRAPH}/{ig_user}/media_publish", {"creation_id": cid, "access_token": token})
    if not pub.get("id"):
        raise SystemExit(f"Instagram did not publish: {pub}")
    return pub["id"], "published"


def yt_title(video, long_video):
    """A short title in Urdu and English, from the video's report."""
    base = os.path.splitext(video)[0]
    report = {}
    if os.path.exists(base + ".report.txt"):
        for line in open(base + ".report.txt", encoding="utf-8"):
            k, _, v = line.partition(":")
            report[k.strip()] = v.strip()
    cat = report.get("category") or os.path.basename(video).split("-")[0]
    day = report.get("rates", "").replace("verified, dated", "").strip()
    ur, en = TITLE.get(cat, ("آج کے ریٹ", "Today's rates"))
    title = f"{ur} {day} | {en} Pakistan"
    return title if long_video else title + " #shorts"


MARKERS = {"facebook": ".posted.txt", "instagram": ".posted-instagram.txt",
           "youtube_shorts": ".posted-youtube.txt", "youtube": ".posted-youtube.txt"}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--video", required=True)
    p.add_argument("--platform", default="facebook",
                   choices=["facebook", "instagram", "youtube_shorts", "youtube"])
    p.add_argument("--state", default="DRAFT", choices=["DRAFT", "PUBLISHED"],
                   help="Facebook only; Instagram has no drafts, so it always publishes")
    args = p.parse_args()
    name = args.platform
    is_yt = name.startswith("youtube")

    if is_yt:
        token, target = ("yes" if youtube.available() else ""), "channel"
        missing = [] if token else ["YOUTUBE_KEY"]
    else:
        token = os.environ.get("FB_PAGE_TOKEN", "").strip()
        target = os.environ.get("FB_PAGE_ID" if name == "facebook" else "IG_USER_ID", "").strip()
        missing = [s for s, v in (("FB_PAGE_TOKEN", token),
                                  ("FB_PAGE_ID" if name == "facebook" else "IG_USER_ID", target)) if not v]
    if missing:
        why = "the GitHub secret " + " and ".join(missing) + " is missing"
        say(f"{name}: not posting - {why}")
        if os.path.exists(args.video):
            studio_db.record_skipped(args.video, name, why)
        return 0
    if not os.path.exists(args.video):
        say(f"{name}: {args.video} was not made today - nothing to post")
        return 0
    marker = os.path.splitext(args.video)[0] + MARKERS[name]
    if os.path.exists(marker):
        say(f"{name}: already posted ({marker}) - not posting twice")
        return 0
    if "sample" in os.path.basename(args.video):
        say(f"{name}: this is a SAMPLE video - sample numbers are never posted")
        return 0
    secs = duration_of(args.video)
    longest = {"facebook": 90, "instagram": 90, "youtube_shorts": 180}.get(name)
    if secs < 3 or (longest and secs > longest):
        say(f"{name}: video is {secs:.0f}s; {name} allows 3-{longest}s - not posting this one")
        return 0

    allowed, why = studio_db.may_post(name)
    if not allowed:
        say(f"{name}: not posting - {why}")
        studio_db.record_skipped(args.video, name, why)
        return 0

    say(f"{name}: uploading {os.path.basename(args.video)} ({secs:.0f}s, {os.path.getsize(args.video) // 1024} KB)")
    try:
        if name == "facebook":
            vid, how = post_facebook(args.video, args.state, token, target)
            url = f"https://www.facebook.com/reel/{vid}"
        elif name == "instagram":
            vid, how = post_instagram(args.video, token, target)
            url = None
        else:
            text = caption(args.video, name)
            tags = [w for w in text.split() if w.startswith("#")]
            cat = os.path.basename(args.video).split("-")[0]
            vid, url, shown = youtube.upload(args.video, yt_title(args.video, name == "youtube"), text, tags,
                                             cat, long_video=(name == "youtube"),
                                             privacy=os.environ.get("YOUTUBE_PRIVACY", "public"))
            how = f"uploaded, YouTube shows it as {shown}"
    except SystemExit as e:
        studio_db.record_posted(args.video, name, None, None, error=str(e))
        raise
    studio_db.record_posted(args.video, name, vid, url)
    say(f"{name}: done - id {vid}, {how}" + (f" - {url}" if url else ""))
    with open(marker, "w", encoding="utf-8") as f:
        f.write(f"posted to {name} {target}\nid: {vid}\n{how}\n"
                f"time: {time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime())}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
