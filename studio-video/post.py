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
# Everything people read (title, caption, hashtags) is in English; the voice stays Urdu.
TITLE = {
    "farm": "Today's Farm Chicken Rates in Pakistan",
    "mandi": "Today's Mandi Chicken Rates in Pakistan",
    "meat": "Today's Chicken Meat Rates at Shops, per kg",
    "live": "Today's Live Chicken Rates in Pakistan, per kg",
    "egg": "Today's Egg Rates in Pakistan, per dozen",
    "supply": "Today's Poultry Supply Rates in Pakistan",
}
SHORT = {
    "farm": "Farm Rate", "mandi": "Mandi Rate", "meat": "Chicken Rate per kg",
    "live": "Live Chicken Rate", "egg": "Egg Rate per dozen", "supply": "Supply Rate",
}
# Extra lines under the title for some categories (the voice stays short).
NOTE = {
    "meat": ["Shop rates are a little above the mandi rate because of labour, cleaning and transport - "
             "the difference should be small, never double."],
    "egg": ["Prices are for one dozen (12 eggs). A peti (crate) of 30 dozen costs 30 times this."],
}
TAGS = {
    "farm": "#FarmRate", "mandi": "#MandiRate", "meat": "#ChickenRate",
    "live": "#LiveChickenRate", "egg": "#EggRate", "supply": "#PoultrySupply",
}


def _cities_en(report, most=6):
    """A few of the biggest cities in the video, in English, for the caption."""
    from engine.config import CITY_UR
    back = {}
    for en, ur in CITY_UR.items():
        back.setdefault(" ".join(ur.split()), en.title())
    out = []
    listed = next((v for k, v in report.items() if k.startswith("in the video")), "")
    for item in listed.split(","):
        name = item.strip().rsplit(" ", 1)[0].strip()
        en = back.get(" ".join(name.split())) if name else None
        if en and en not in out:
            out.append(en)
        if len(out) >= most:
            break
    return out


def say(text):
    print(text, flush=True)


class PostError(SystemExit):
    """A refusal from Facebook/Instagram. transient=True means "try again later" (a busy
    server, a network hiccup, a rate limit), not a problem with the video or the key."""
    def __init__(self, message, transient=False):
        super().__init__(message)
        self.transient = transient


# Meta's error codes that mean "temporary, try again": unknown/service errors and rate limits.
TRANSIENT_CODES = {-2, -1, 1, 2, 4, 17, 32, 341, 613, 9007}
STEP_WAITS = (30, 90)        # seconds to wait before the 2nd and 3rd try of one step


def _explain(e):
    """(message, transient) from a failed HTTP answer."""
    raw = b""
    try:
        raw = e.read() or b""
        body = json.loads(raw)
    except Exception:
        body = {}
    err = body.get("error") if isinstance(body.get("error"), dict) else {}
    dbg = body.get("debug_info") if isinstance(body.get("debug_info"), dict) else {}   # upload servers
    msg = err.get("error_user_msg") or err.get("message") or dbg.get("message") or ""
    if err.get("code") is not None:
        msg += f" (code {err.get('code')}" + (f", subcode {err['error_subcode']}" if err.get("error_subcode") else "") + ")"
    if not msg:
        msg = f"HTTP {e.code} with no explanation" + (f": {raw[:200].decode('utf-8', 'replace')}" if raw else "")
    transient = bool(err.get("is_transient") or dbg.get("retriable") or e.code >= 500
                     or err.get("code") in TRANSIENT_CODES or not (err or dbg))
    return msg, transient


def call(method, url, params=None, headers=None, body=None):
    """One request to Facebook/Instagram. A temporary failure is tried again (3 tries in all),
    always for the same upload, so a retry can never make a second post."""
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    for attempt in range(len(STEP_WAITS) + 1):
        req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            msg, transient = _explain(e)
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
            msg, transient = f"network problem: {getattr(e, 'reason', e)}", True
        if not transient or attempt == len(STEP_WAITS):
            raise PostError(f"Facebook/Instagram said: {msg}", transient)
        wait = STEP_WAITS[attempt]
        say(f"   temporary problem ({msg}) - trying the same step again in {wait} s")
        time.sleep(wait)


def duration_of(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "default=nw=1:nk=1", path], capture_output=True, text=True)
    return float(out.stdout.strip() or 0)


def report_of(video):
    base = os.path.splitext(video)[0]
    report = {}
    if os.path.exists(base + ".report.txt"):
        for line in open(base + ".report.txt", encoding="utf-8"):
            k, _, v = line.partition(":")
            report[k.strip()] = v.strip()
    return report


def category_of(video):
    """farm, mandi, meat, live, egg or supply."""
    return report_of(video).get("category") or os.path.basename(video).split("-")[0]


def caption(video, platform="facebook"):
    """Builds the English caption from the video's report file (category, date, cities, part)."""
    report = report_of(video)
    cat = category_of(video)
    day = report.get("rates", "").replace("verified, dated", "").strip()
    part = report.get("part", "")
    title = TITLE.get(cat, "Today's poultry rates in Pakistan")
    head = f"{title} - {day}" if day else title
    if part:
        head += f" (Part {part})"
    cities = _cities_en(report)
    link = "Full list for every city: murgirate.pk" + (" (link in bio)" if platform in ("instagram", "tiktok") else "")
    lines = [head, ""]
    if cities:
        lines += [f"Rates for {', '.join(cities)} and more - verified rates from Poultry Hub and Pakistan Poultry Rates.", ""]
    lines += [*NOTE.get(cat, []), *([""] if cat in NOTE else []),
              link, "",
              f"#MurgiRates {TAGS.get(cat, '')} #Pakistan #PoultryRates".strip()]
    mine = studio_db.hashtags(platform, "\n".join(lines), cat)
    if mine is not None:                 # the dashboard decides the hashtags
        lines[-1] = " ".join(mine)
        if not mine:
            lines = lines[:-2]
    return "\n".join(lines)


def post_facebook(video, state, token, page):
    size = os.path.getsize(video)
    start = call("POST", f"{GRAPH}/{page}/video_reels", {"upload_phase": "start", "access_token": token})
    vid = start.get("video_id")
    if not vid:
        raise PostError("Facebook did not start an upload session", transient=True)
    with open(video, "rb") as f:
        data = f.read()
    up = call("POST", f"{RUPLOAD}/{vid}", headers={
        "Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size),
        "Content-Type": "application/octet-stream"}, body=data)
    if not up.get("success"):
        raise PostError(f"upload was not accepted: {up}", transient=True)
    fin = call("POST", f"{GRAPH}/{page}/video_reels", {
        "access_token": token, "video_id": vid, "upload_phase": "finish",
        "video_state": state, "description": caption(video, "facebook")})
    if not fin.get("success"):
        raise PostError(f"finish was not accepted: {fin}")
    # Wait until Facebook has processed the video, so a problem shows up here and not later.
    # The Reel exists from here on, so nothing below ever starts a new upload.
    status = {}
    for _ in range(40):
        time.sleep(15)
        try:
            status = call("GET", f"{GRAPH}/{vid}", {"fields": "status", "access_token": token}).get("status", {})
        except PostError as e:
            if e.transient:
                continue
            raise
        vs = status.get("video_status")
        if vs in ("ready", "published") or status.get("publishing_phase", {}).get("status") == "complete":
            break
        if vs == "error" or any(status.get(k, {}).get("status") == "error"
                                for k in ("uploading_phase", "processing_phase", "publishing_phase")):
            raise PostError(f"Facebook could not process the video: {json.dumps(status)}")
    return vid, f"state {state}, status {status.get('video_status', '?')}"


def _ig_container(video, token, ig_user):
    """Uploads the video to a new Instagram container and waits until Instagram has
    processed it. Nothing is public yet at this point. Returns the container id."""
    size = os.path.getsize(video)
    box = call("POST", f"{GRAPH}/{ig_user}/media", {
        "media_type": "REELS", "upload_type": "resumable", "share_to_feed": "true",
        "caption": caption(video, "instagram"), "access_token": token})
    cid = box.get("id")
    if not cid:
        raise PostError("Instagram did not create a media container", transient=True)
    with open(video, "rb") as f:
        data = f.read()
    up = call("POST", f"{IG_RUPLOAD}/{cid}", headers={
        "Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size),
        "Content-Type": "application/octet-stream"}, body=data)
    if not up.get("success"):
        raise PostError(f"Instagram upload was not accepted: {up}", transient=True)
    # Instagram must finish processing the video before it can be published.
    for _ in range(40):
        time.sleep(15)
        st = call("GET", f"{GRAPH}/{cid}", {"fields": "status_code,status", "access_token": token})
        code = st.get("status_code", "")
        if code == "FINISHED":
            return cid
        if code in ("ERROR", "EXPIRED"):
            raise PostError(f"Instagram could not process the video: {st.get('status', code)}", transient=True)
    raise PostError("Instagram was still processing the video after 10 minutes", transient=True)


def post_instagram(video, token, ig_user):
    # Nothing is public until media_publish, so a failed upload can safely start again
    # with a fresh container (once).
    for attempt in (1, 2):
        try:
            cid = _ig_container(video, token, ig_user)
            break
        except PostError as e:
            if not e.transient or attempt == 2:
                raise
            say(f"   Instagram upload failed ({e}) - starting the upload again in 60 s")
            time.sleep(60)
    pub = call("POST", f"{GRAPH}/{ig_user}/media_publish", {"creation_id": cid, "access_token": token})
    if not pub.get("id"):
        raise PostError(f"Instagram did not publish: {pub}")
    return pub["id"], "published"


def yt_title(video, long_video):
    """A short English title, from the video's report."""
    report = report_of(video)
    cat = category_of(video)
    day = report.get("rates", "").replace("verified, dated", "").strip()
    part = report.get("part", "")
    title = f"{SHORT.get(cat, 'Poultry Rate')} Today {day} | Pakistan".replace("  ", " ")
    if part:
        title += f" | Part {part.split(' of ')[0]}"
    if not long_video:
        title += " #shorts"
    return title[:100]


MARKERS = {"facebook": ".posted.txt", "instagram": ".posted-instagram.txt",
           "youtube_shorts": ".posted-youtube.txt", "youtube": ".posted-youtube.txt",
           "tiktok": ".posted-tiktok.txt"}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--video", required=True)
    p.add_argument("--platform", default="facebook",
                   choices=["facebook", "instagram", "youtube_shorts", "youtube", "tiktok"])
    p.add_argument("--state", default="DRAFT", choices=["DRAFT", "PUBLISHED"],
                   help="Facebook only; Instagram has no drafts, so it always publishes")
    args = p.parse_args()
    name = args.platform
    is_yt = name.startswith("youtube")

    if is_yt:
        token, target = ("yes" if youtube.available() else ""), "channel"
        missing = [] if token else ["YOUTUBE_KEY"]
    elif name == "tiktok":
        from engine import tiktok
        token, target = ("yes" if tiktok.available() else ""), "account"
        missing = [] if token else ["TIKTOK_KEY"]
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
    longest = {"facebook": 90, "instagram": 90, "youtube_shorts": 180, "tiktok": 600}.get(name)
    if secs < 3 or (longest and secs > longest):
        say(f"{name}: video is {secs:.0f}s; {name} allows 3-{longest}s - not posting this one")
        return 0

    allowed, why = studio_db.may_post(name)
    if not allowed:
        say(f"{name}: not posting - {why}")
        studio_db.record_skipped(args.video, name, why)
        return 0
    allowed, why = studio_db.type_allows(category_of(args.video), name)
    if not allowed:                      # your choice on the Video Rules page, not a problem
        say(f"{name}: not posting - {why}")
        studio_db.record_skipped(args.video, name, why, level="info")
        return 0

    say(f"{name}: uploading {os.path.basename(args.video)} ({secs:.0f}s, {os.path.getsize(args.video) // 1024} KB)")
    try:
        if name == "facebook":
            vid, how = post_facebook(args.video, args.state, token, target)
            url = f"https://www.facebook.com/reel/{vid}"
        elif name == "instagram":
            vid, how = post_instagram(args.video, token, target)
            url = None
        elif name == "tiktok":
            vid, how = tiktok.post(args.video, caption(args.video, "tiktok"),
                                   os.environ.get("TIKTOK_PRIVACY", "PUBLIC_TO_EVERYONE"))
            url = None
        else:
            text = caption(args.video, name)
            tags = [w for w in text.split() if w.startswith("#")]
            cat = category_of(args.video)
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
