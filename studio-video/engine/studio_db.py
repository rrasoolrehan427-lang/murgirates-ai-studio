"""The link between the video engine and the dashboard (murgirates-ai-studio.vercel.app).

It READS the dashboard's switches (Paused, Auto-publish, Daily video limit, Quiet hours),
the Platforms page (on/off and max hashtags per platform), the Keywords page, and the
Video Rules page (which platforms each video type goes to, and its own tags).
It WRITES what happened, so the dashboard's Overview, Queue, Published and Logs pages
show every video the engine makes and posts.

It uses the studio login (GitHub secret STUDIO_DB_URL), which can only touch the studio_*
tables. Without that secret the engine works exactly as before, and nothing here runs.
A problem with the dashboard never stops a video from being made; but if the dashboard
cannot be read, nothing is POSTED (the safe choice)."""
import json
import os
from datetime import datetime
from zoneinfo import ZoneInfo

URL = os.environ.get("STUDIO_DB_URL", "").strip()
PK = ZoneInfo("Asia/Karachi")
_conn = None
_broken = False


def enabled():
    return bool(URL)


def _db():
    """Returns a connection, or None when there is no secret or the dashboard can't be reached."""
    global _conn, _broken
    if not URL or _broken:
        return None
    if _conn is None:
        try:
            import psycopg
            _conn = psycopg.connect(URL, connect_timeout=20, autocommit=True)
        except Exception as e:
            _broken = True
            print(f"dashboard: could not connect ({type(e).__name__}) - nothing will be posted this run")
            return None
    return _conn


def _rows(sql, args=()):
    conn = _db()
    if conn is None:
        return None
    try:
        with conn.cursor() as cur:
            cur.execute(sql, args)
            return cur.fetchall() if cur.description else []
    except Exception as e:
        print(f"dashboard: {type(e).__name__}: {str(e).splitlines()[0][:200]}")
        return None


# ---------------------------------------------------------------- reading the switches

def settings():
    rows = _rows("select key, value from public.studio_settings")
    if rows is None:
        return None
    return {k: v for k, v in rows}


def may_make():
    """(True, '') or (False, reason). Only the Paused switch stops videos being made."""
    if not enabled():
        return True, ""
    s = settings()
    if s is None:
        return True, ""        # a dashboard problem never stops making videos
    if s.get("automation_paused") is not False:
        return False, "automation is PAUSED on the dashboard (System Settings)"
    return True, ""


def may_post(platform):
    """(True, '') or (False, reason), following the dashboard's switches."""
    if not enabled():
        return True, ""
    s = settings()
    if s is None:
        return False, "the dashboard could not be read, so nothing is posted (safe choice)"
    if s.get("automation_paused") is not False:
        return False, "automation is PAUSED on the dashboard (System Settings)"
    if s.get("auto_publish") is not True:
        return False, "Auto-publish is OFF on the dashboard (System Settings)"
    quiet = s.get("quiet_hours") or {}
    if quiet.get("start") and quiet.get("end"):
        now = datetime.now(PK).strftime("%H:%M")
        a, b = quiet["start"], quiet["end"]
        inside = (a <= now < b) if a < b else (now >= a or now < b)
        if inside:
            return False, f"it is quiet hours on the dashboard ({a}-{b})"
    limit = int(s.get("daily_video_limit") or 10)
    done = _rows("""select count(distinct p.job_id) from public.studio_publish_log p
                    where p.status = 'published'
                      and (p.created_at at time zone 'Asia/Karachi')::date = (now() at time zone 'Asia/Karachi')::date""")
    if done is None:
        return False, "the dashboard could not be read, so nothing is posted (safe choice)"
    if done[0][0] >= limit:
        return False, f"today's limit of {limit} videos is reached (dashboard System Settings)"
    row = _rows("select enabled from public.studio_platforms where platform = %s", (platform,))
    if row is None:
        return False, "the dashboard could not be read, so nothing is posted (safe choice)"
    if not row or not row[0][0]:
        return False, f"{platform} is switched OFF on the dashboard's Platforms page"
    return True, ""


# Instagram allows at most 5 hashtags on a reel (its own rule since December 2025),
# so the studio never puts more there, whatever the dashboard says.
HARD_MAX_HASHTAGS = {"instagram": 5}


def video_type(cat):
    """This video type's line on the dashboard's Video Rules page ("Where each video type is
    posted"): {"facebook": True, "instagram": False, ..., "tags": ["#FarmRate", ...]}.
    None when the dashboard is not connected or nothing was saved for this type yet."""
    if not enabled() or not cat:
        return None
    s = settings()
    v = (s or {}).get("video_types") or {}
    v = v.get(cat) if isinstance(v, dict) else None
    return v if isinstance(v, dict) else None


def type_allows(cat, platform):
    """(True, '') or (False, reason): is this video type ticked for this platform on the
    Video Rules page? A type that was never saved there goes everywhere (as before)."""
    v = video_type(cat)
    if v is None or v.get(platform, True) is not False:
        return True, ""
    return False, f"{cat} videos are not ticked for {platform} on the dashboard's Video Rules page"


def _english(word):
    """True for a tag written in English letters (a-z, digits, _)."""
    return all(c.isascii() for c in word)


def _tag(word):
    word = word.strip()
    return word if word.startswith("#") else "#" + "_".join(word.split())


def hashtags(platform, text, cat=None):
    """Hashtags for one post, in this order: the tags typed for this video type on the
    Video Rules page, then the Keywords page (brand keywords, keywords that appear in the
    text, general ones). Cut to the platform's "Most hashtags" on the Platforms page, and
    never more than the platform itself accepts (Instagram: 5).
    Returns None when the dashboard is not connected (the engine then uses its own)."""
    if not enabled():
        return None
    lim = _rows("select max_hashtags from public.studio_platforms where platform = %s", (platform,))
    kws = _rows("select keyword, language, topic from public.studio_keywords where enabled")
    if lim is None or kws is None:
        return None
    limit = lim[0][0] if lim else 5
    limit = min(limit, HARD_MAX_HASHTAGS.get(platform, limit))
    flat = text.lower().replace(" ", "")
    scored = []
    for kw, lang, topic in kws:
        word = kw.strip()
        if lang == "ur" or not _english(word):
            continue                     # titles, captions and tags are in English only
        if topic == "brand":
            score = 100
        elif word.lower().replace(" ", "").lstrip("#") in flat:
            score = 50
        elif topic == "general":
            score = 10
        else:
            continue
        scored.append((-score, lang != "ur", _tag(word)))
    own = [_tag(t) for t in (video_type(cat) or {}).get("tags") or []
           if isinstance(t, str) and t.strip("# ") and _english(t)]
    out, seen = [], set()
    for tag in own + [t for _, _, t in sorted(scored)]:
        if tag.lower() not in seen:
            seen.add(tag.lower())
            out.append(tag)
    return out[:max(0, limit)]


# ---------------------------------------------------------------- writing what happened

def log(message, level="info", job_id=None):
    ok = _rows("insert into public.studio_logs (level, message, job_id) values (%s, %s, %s)",
               (level, message[:1000], job_id))
    if ok is None and level != "info":   # in case the dashboard only accepts 'info'
        _rows("insert into public.studio_logs (level, message, job_id) values ('info', %s, %s)",
              (f"[{level}] {message}"[:1000], job_id))


def record_made(video_path, category, day, rates, lines, sample, ok):
    """One row on the dashboard's Queue page for each video made. Returns the job id."""
    if not enabled() or sample:
        return None
    key = os.path.splitext(os.path.basename(video_path))[0]
    snapshot = json.dumps([{"city": r.city, "value": r.value, "unit": r.unit} for r in rates], ensure_ascii=False)
    script = "\n".join(l["text"] for l in lines)
    status = "ready" if ok else "failed"
    row = _rows("""insert into public.studio_jobs
                     (id, job_date, video_type, dedupe_key, status, attempts, error, rate_ids, rate_snapshot,
                      script_text, video_file, created_at, updated_at)
                   values (gen_random_uuid(), %s, %s, %s, %s, 1, %s, '{}', %s::jsonb, %s, %s, now(), now())
                   on conflict (dedupe_key) do update set status = excluded.status, error = excluded.error,
                     rate_snapshot = excluded.rate_snapshot, script_text = excluded.script_text,
                     attempts = public.studio_jobs.attempts + 1, updated_at = now()
                   returning id::text""",
                (day, category, key, status, None if ok else "video checks failed", snapshot, script,
                 os.path.basename(video_path)))
    job = row[0][0] if row else None
    log(f"Video made: {key} ({len(rates)} rates)" + ("" if ok else " - CHECKS FAILED"),
        "info" if ok else "error", job)
    return job


def job_id_for(video_path):
    key = os.path.splitext(os.path.basename(video_path))[0]
    row = _rows("select id::text from public.studio_jobs where dedupe_key = %s", (key,))
    return row[0][0] if row else None


def record_posted(video_path, platform, post_id, url, error=None):
    job = job_id_for(video_path)
    if job is None:
        return
    status = "published" if not error else "failed"
    _rows("""insert into public.studio_publish_log (id, job_id, platform, status, fb_video_id, fb_url, error, attempt, created_at)
             values (gen_random_uuid(), %s, %s, %s, %s, %s, %s, 1, now())""",
          (job, platform, status, post_id, url, error))
    if not error:
        _rows("update public.studio_jobs set status = 'published', updated_at = now() where id = %s", (job,))
        # The Platforms page then shows "posting works" for this platform.
        _rows("update public.studio_platforms set posting_ready = true where platform = %s and not posting_ready",
              (platform,))
    name = os.path.basename(video_path)
    log(f"Posted to {platform}: {name}" if not error else f"Posting to {platform} failed: {name} - {error}",
        "info" if not error else "error", job)


def record_skipped(video_path, platform, reason, level="warn"):
    log(f"Not posted to {platform}: {os.path.basename(video_path)} - {reason}", level, job_id_for(video_path))


def reel_seconds(platforms=("facebook", "instagram"), default=90):
    """The longest a reel may be: the smallest time limit among the switched-on platforms
    on the dashboard's Platforms page. Without the dashboard, the default (90 seconds)."""
    if not enabled():
        return default
    rows = _rows("select max_seconds from public.studio_platforms where enabled and platform = any(%s) "
                 "and max_seconds is not null", (list(platforms),))
    if not rows:
        return default
    return min(r[0] for r in rows)
