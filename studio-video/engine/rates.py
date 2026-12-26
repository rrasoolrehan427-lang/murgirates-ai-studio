"""Reads today's verified rates. With DATABASE_URL set it reads the studio_rates view
(verified rates only); without it, it uses clearly-marked sample numbers."""
import os
from dataclasses import dataclass

import re

from . import guard
from .names import norm as names_norm
from .config import is_urdu


@dataclass
class Rate:
    city: str
    value: int
    unit: str


SAMPLE = [Rate("Rawalpindi", 345, "kg"), Rate("Lahore", 342, "kg"), Rate("Karachi", 350, "kg"),
          Rate("Multan", 338, "kg"), Rate("Peshawar", 348, "kg"), Rate("Faisalabad", 340, "kg")]


# Policy: the chicken only speaks rates from these sources (the "source" column of the
# rates table). poultryhub = Poultry Hub, ppr = Pakistan Poultry Rates.
# Can be changed with RATE_SOURCES in the workflow file, e.g. "poultryhub,ppr".
SOURCES = [s.strip() for s in os.environ.get("RATE_SOURCES", "poultryhub,ppr").split(",") if s.strip()]
# How many of today's verified rates were left out because they came from another source.
OTHER_SOURCES = 0

# Cities left out of the last fetch() because they have no Urdu spelling yet.
SKIPPED: list[str] = []
# How many of today's rates passed all checks in the last fetch(), even beyond the limit.
USABLE_TOTAL = 0
# Rates held back by the number guard in the last fetch(), and the range it allowed.
HELD: list = []
GUARD_RANGE = None


EGGS_DOZENS_PER_CRATE = 30     # one peti of eggs = 30 dozen = 360 eggs
EGG_CRATE_FROM = 1500          # an egg price this high can only be for a whole peti
EGG_FROM_CRATE = []            # cities whose egg price was a peti price, divided by 30


def _is_crate(value, unit):
    u = (unit or "").lower()
    if any(w in u for w in ("peti", "pety", "crate", "پیٹی", "پیٹي", "carton")):
        return True
    if any(w in u for w in ("dozen", "darjan", "درجن")):
        return False
    return value >= EGG_CRATE_FROM


def fetch(category: str, limit: int, can_speak=None):
    """Returns (rates, date_str, is_sample). When can_speak is given, a city it rejects is
    left out (and noted in SKIPPED) instead of being read out in English letters.
    A limit of 0 means no limit (every usable rate). After a call, USABLE_TOTAL says how
    many of today's rates passed all checks, even those beyond the limit."""
    global USABLE_TOTAL, GUARD_RANGE, OTHER_SOURCES
    OTHER_SOURCES = 0
    EGG_FROM_CRATE.clear()
    SKIPPED.clear()
    HELD.clear()
    GUARD_RANGE = None
    USABLE_TOTAL = 0
    if limit <= 0:
        limit = 10 ** 9
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        USABLE_TOTAL = min(len(SAMPLE), limit)
        return SAMPLE[:limit], "sample", True
    import psycopg
    with psycopg.connect(url, connect_timeout=20) as conn, conn.cursor() as cur:
        cur.execute("select max(date) from public.studio_rates where cat = %s and source = any(%s)",
                    (category, SOURCES))
        day = cur.fetchone()[0]
        if day is None:
            raise SystemExit(f"no verified rates from {', '.join(SOURCES)} for category '{category}'")
        cur.execute(
            """select city, value, unit, min(rank) as best_rank
               from public.studio_rates where cat = %s and date = %s and source = any(%s)
               group by city, value, unit
               order by best_rank, city
               limit 400""",
            (category, day, SOURCES),
        )
        rows = cur.fetchall()
        cur.execute("""select count(*) from public.studio_rates
                       where cat = %s and date = %s and not (source = any(%s))""",
                    (category, day, SOURCES))
        OTHER_SOURCES = cur.fetchone()[0]
    seen, usable = set(), []
    for city, value, unit, _ in rows:
        # "سیالکوٹ / نارووال" and "سیالکوٹ نارووال" are the same place: compare names
        # without punctuation, extra spaces or Arabic-vs-Urdu letter differences.
        key = re.sub(r"[\s/\\,\u060C\-()\[\].]+", " ", names_norm(city)).strip()
        if key in seen:
            continue
        seen.add(key)
        if can_speak is not None and not can_speak(city):
            SKIPPED.append(city.strip())
            continue
        nm = city.strip()
        if not is_urdu(nm):
            nm = nm.title()
        val = float(value)
        if category == "egg" and _is_crate(val, unit):
            # Poultry Hub and Pakistan Poultry Rates give eggs per peti (crate) = 30 dozen
            # = 360 eggs. The video speaks the price of one dozen, so divide by 30.
            val = val / EGGS_DOZENS_PER_CRATE
            EGG_FROM_CRATE.append(nm)
            unit = "dozen"
        usable.append(Rate(nm, int(round(val)), unit or "kg"))
    kept, held, GUARD_RANGE = guard.split(usable)
    HELD.extend(held)
    USABLE_TOTAL = len(kept)
    rates = kept[:limit]
    if not rates:
        why = f" (no Urdu spelling yet for: {', '.join(SKIPPED)})" if SKIPPED else ""
        raise SystemExit(f"no usable rates for '{category}' on {day}{why}")
    return rates, str(day), False
