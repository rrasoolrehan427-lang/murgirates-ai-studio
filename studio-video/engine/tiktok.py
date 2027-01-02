"""Posting to TikTok with the Content Posting API (Direct Post).

Needs the GitHub secret TIKTOK_KEY: a small JSON text made by make_tiktok_token.py:
    {"client_key": "...", "client_secret": "...", "refresh_token": "..."}

TikTok gives a new refresh key from time to time. The newest one is kept in the
dashboard's database (studio_settings, key "tiktok_refresh_token"), so the GitHub
secret never has to be changed by hand.

Until TikTok has reviewed the app, every post is private ("only me") and the TikTok
account itself must be set to Private. That is TikTok's rule, not ours.
"""
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://open.tiktokapis.com/v2"
SETTING = "tiktok_refresh_token"


class TikTokError(SystemExit):
    pass


def _key():
    raw = os.environ.get("TIKTOK_KEY", "").strip()
    if not raw:
        return None
    try:
        k = json.loads(raw)
    except ValueError:
        raise TikTokError("the GitHub secret TIKTOK_KEY is not valid JSON - run make_tiktok_token.py again")
    if not all(k.get(f) for f in ("client_key", "client_secret", "refresh_token")):
        raise TikTokError("the GitHub secret TIKTOK_KEY is missing client_key, client_secret or refresh_token")
    return k


def available():
    return bool(os.environ.get("TIKTOK_KEY", "").strip())


def _request(method, url, data=None, headers=None, form=False, raw=None):
    body = raw
    hdrs = dict(headers or {})
    if data is not None:
        if form:
            body = urllib.parse.urlencode(data).encode()
            hdrs["Content-Type"] = "application/x-www-form-urlencoded"
        else:
            body = json.dumps(data).encode()
            hdrs["Content-Type"] = "application/json; charset=UTF-8"
    req = urllib.request.Request(url, data=body, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            text = r.read()
            return json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        try:
            err = json.loads(e.read() or b"{}")
        except ValueError:
            err = {}
        e2 = err.get("error") if isinstance(err.get("error"), dict) else err
        code = e2.get("code") or e2.get("error") or f"HTTP {e.code}"
        msg = e2.get("message") or e2.get("error_description") or ""
        raise TikTokError(f"TikTok said: {code} {msg}".strip())
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise TikTokError(f"TikTok could not be reached: {getattr(e, 'reason', e)}")


def _stored_refresh():
    try:
        from . import studio_db
        rows = studio_db._rows("select value from public.studio_settings where key = %s", (SETTING,))
        if rows and isinstance(rows[0][0], str) and rows[0][0]:
            return rows[0][0]
    except Exception:
        pass
    return None


def _store_refresh(token):
    try:
        from . import studio_db
        studio_db._rows(
            "insert into public.studio_settings (key, value) values (%s, to_jsonb(%s::text)) "
            "on conflict (key) do update set value = excluded.value, updated_at = now()", (SETTING, token))
    except Exception:
        pass


def access_token():
    k = _key()
    if not k:
        raise TikTokError("the GitHub secret TIKTOK_KEY is missing")
    last_error = None
    # Try the newest refresh key first (from the database), then the one in the GitHub secret.
    for refresh in [t for t in (_stored_refresh(), k["refresh_token"]) if t]:
        try:
            r = _request("POST", f"{API}/oauth/token/", {
                "client_key": k["client_key"], "client_secret": k["client_secret"],
                "grant_type": "refresh_token", "refresh_token": refresh}, form=True)
        except TikTokError as e:
            last_error = e
            continue
        if r.get("access_token"):
            if r.get("refresh_token") and r["refresh_token"] != refresh:
                _store_refresh(r["refresh_token"])
            return r["access_token"]
        last_error = TikTokError(f"TikTok did not give an access key: {r.get('error_description') or r}")
    raise last_error or TikTokError("TikTok did not give an access key")


def _api(token, path, data):
    r = _request("POST", f"{API}{path}", data, {"Authorization": f"Bearer {token}"})
    err = r.get("error") or {}
    if err.get("code") not in (None, "ok"):
        raise TikTokError(f"TikTok said: {err.get('code')} {err.get('message', '')}".strip())
    return r.get("data") or {}


def post(video_path, caption, privacy_wanted="PUBLIC_TO_EVERYONE"):
    """Direct Post of one video. Returns (publish_id, how it was posted)."""
    token = access_token()
    creator = _api(token, "/post/publish/creator_info/query/", {})
    options = creator.get("privacy_level_options") or ["SELF_ONLY"]
    privacy = privacy_wanted if privacy_wanted in options else (
        "SELF_ONLY" if "SELF_ONLY" in options else options[0])
    longest = creator.get("max_video_post_duration_sec")

    size = os.path.getsize(video_path)
    # Files up to 64 MB go in one piece; bigger ones in 10 MB pieces (TikTok's rules).
    chunk = size if size <= 64 * 1024 * 1024 else 10 * 1024 * 1024
    count = max(1, size // chunk)
    init = _api(token, "/post/publish/video/init/", {
        "post_info": {
            "title": caption[:2200],
            "privacy_level": privacy,
            "disable_duet": False, "disable_comment": False, "disable_stitch": False,
            "video_cover_timestamp_ms": 1500,
        },
        "source_info": {"source": "FILE_UPLOAD", "video_size": size,
                        "chunk_size": chunk, "total_chunk_count": count},
    })
    publish_id, upload_url = init.get("publish_id"), init.get("upload_url")
    if not publish_id or not upload_url:
        raise TikTokError(f"TikTok did not start the upload: {init}")

    with open(video_path, "rb") as f:
        for i in range(count):
            start = i * chunk
            end = size - 1 if i == count - 1 else start + chunk - 1
            f.seek(start)
            piece = f.read(end - start + 1)
            _request("PUT", upload_url, raw=piece, headers={
                "Content-Type": "video/mp4", "Content-Length": str(len(piece)),
                "Content-Range": f"bytes {start}-{end}/{size}"})

    status = {}
    for _ in range(40):
        time.sleep(15)
        status = _api(token, "/post/publish/status/fetch/", {"publish_id": publish_id})
        s = status.get("status")
        if s == "PUBLISH_COMPLETE":
            shown = "public" if privacy == "PUBLIC_TO_EVERYONE" else "private (only you)"
            if privacy != privacy_wanted:
                shown += " - TikTok allows only private posts until the app is reviewed"
            return publish_id, f"posted, TikTok shows it as {shown}" + (
                f" (account limit {longest}s)" if longest else "")
        if s == "FAILED":
            raise TikTokError(f"TikTok could not publish the video: {status.get('fail_reason', status)}")
    raise TikTokError(f"TikTok was still processing after 10 minutes (last status: {status.get('status')})")
