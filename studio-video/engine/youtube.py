"""Uploads a video to the YouTube channel (GitHub secret YOUTUBE_KEY, made by make_youtube_token.py).

A vertical video of up to 3 minutes becomes a Short; the long full-list video becomes a
normal video and is added to a playlist for its category (made the first time it is needed).
Until YouTube approves the app (the one-time audit), YouTube keeps every upload private."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request

TOKEN = "https://oauth2.googleapis.com/token"
API = "https://www.googleapis.com/youtube/v3"
UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos"

PLAYLISTS = {
    "farm": "Farm Chicken Rates Pakistan - Daily",
    "mandi": "Mandi Chicken Rates Pakistan - Daily",
    "meat": "Chicken Shop Rates per kg - Daily",
    "live": "Live Chicken Rates per kg - Daily",
    "egg": "Egg Rates per Dozen Pakistan - Daily",
    "supply": "Poultry Supply Rates - Daily",
}


def _key():
    raw = os.environ.get("YOUTUBE_KEY", "").strip()
    return json.loads(raw) if raw else None


def available():
    return _key() is not None


def _call(method, url, body=None, token=None, headers=None, raw=False):
    h = dict(headers or {})
    if token:
        h["Authorization"] = "Bearer " + token
    data = None
    if body is not None:
        data = body if isinstance(body, (bytes, bytearray)) else json.dumps(body).encode()
        h.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            return r if raw else json.load(r)
    except urllib.error.HTTPError as e:
        try:
            err = json.load(e).get("error", {})
            msg = err.get("message") if isinstance(err, dict) else str(err)
        except Exception:
            msg = str(e)
        raise SystemExit(f"YouTube said: {msg}")


def _access_token():
    k = _key()
    data = urllib.parse.urlencode({"client_id": k["client_id"], "client_secret": k["client_secret"],
                                   "refresh_token": k["refresh_token"], "grant_type": "refresh_token"}).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(TOKEN, data=data, method="POST"), timeout=30) as r:
            return json.load(r)["access_token"]
    except urllib.error.HTTPError as e:
        raise SystemExit("YouTube key was refused (run make_youtube_token.py again): " + e.read().decode()[:200])


def _playlist(token, category):
    title = PLAYLISTS.get(category)
    if not title:
        return None
    page = ""
    while True:
        res = _call("GET", f"{API}/playlists?part=snippet&mine=true&maxResults=50{page}", token=token)
        for p in res.get("items", []):
            if p["snippet"]["title"] == title:
                return p["id"]
        if not res.get("nextPageToken"):
            break
        page = "&pageToken=" + res["nextPageToken"]
    made = _call("POST", f"{API}/playlists?part=snippet,status", token=token, body={
        "snippet": {"title": title, "description": "روزانہ ریٹ | Daily rates - murgirate.pk"},
        "status": {"privacyStatus": "public"}})
    return made["id"]


def _tag_list(tags):
    """YouTube's own tag field: words without #, at most 500 characters in total."""
    out, used = [], 0
    for t in tags:
        t = t.lstrip("#").replace("_", " ").strip()
        if not t or t.lower() in (o.lower() for o in out):
            continue
        cost = len(t) + (2 if " " in t else 0) + 1
        if used + cost > 480:
            break
        out.append(t)
        used += cost
    return out


def upload(video_path, title, description, tags, category, long_video, privacy="public"):
    """Returns (video_id, url). long_video=True also puts it in the category's playlist."""
    token = _access_token()
    meta = {"snippet": {"title": title[:100], "description": description[:4900],
                        "tags": _tag_list(tags), "categoryId": "22",
                        "defaultLanguage": "en", "defaultAudioLanguage": "ur"},
            "status": {"privacyStatus": privacy, "selfDeclaredMadeForKids": False}}
    size = os.path.getsize(video_path)
    start = _call("POST", f"{UPLOAD}?uploadType=resumable&part=snippet,status", body=meta, token=token,
                  headers={"X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(size)}, raw=True)
    where = start.headers.get("Location")
    if not where:
        raise SystemExit("YouTube did not start the upload")
    with open(video_path, "rb") as f:
        data = f.read()
    video = _call("PUT", where, body=data, token=token,
                  headers={"Content-Type": "video/mp4", "Content-Length": str(size)})
    vid = video.get("id")
    if not vid:
        raise SystemExit(f"YouTube did not accept the video: {video}")
    if long_video:
        pl = _playlist(token, category)
        if pl:
            _call("POST", f"{API}/playlistItems?part=snippet", token=token, body={
                "snippet": {"playlistId": pl, "resourceId": {"kind": "youtube#video", "videoId": vid}}})
    shown = video.get("status", {}).get("privacyStatus", privacy)
    return vid, f"https://www.youtube.com/watch?v={vid}", shown
