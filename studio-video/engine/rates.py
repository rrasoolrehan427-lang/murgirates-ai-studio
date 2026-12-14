"""Reads today's verified rates. With DATABASE_URL set it reads the studio_rates view
(verified rates only); without it, it uses clearly-marked sample numbers."""
import os
from dataclasses import dataclass


@dataclass
class Rate:
    city: str
    value: int
    unit: str


SAMPLE = [Rate("Rawalpindi", 345, "kg"), Rate("Lahore", 342, "kg"), Rate("Karachi", 350, "kg"),
          Rate("Multan", 338, "kg"), Rate("Peshawar", 348, "kg"), Rate("Faisalabad", 340, "kg")]


def fetch(category: str, limit: int):
    """Returns (rates, date_str, is_sample)."""
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        return SAMPLE[:limit], "sample", True
    import psycopg
    with psycopg.connect(url, connect_timeout=20) as conn, conn.cursor() as cur:
        cur.execute("select max(date) from public.studio_rates where cat = %s", (category,))
        day = cur.fetchone()[0]
        if day is None:
            raise SystemExit(f"no verified rates found for category '{category}'")
        cur.execute(
            """select city, value, unit, min(rank) as best_rank
               from public.studio_rates where cat = %s and date = %s
               group by city, value, unit
               order by best_rank, city
               limit %s""",
            (category, day, limit * 3),
        )
        rows = cur.fetchall()
    seen, rates = set(), []
    for city, value, unit, _ in rows:
        key = city.strip().lower()
        if key in seen:
            continue
        seen.add(key)
        rates.append(Rate(city.strip().title(), int(round(float(value))), unit or "kg"))
        if len(rates) >= limit:
            break
    if not rates:
        raise SystemExit(f"no usable rates for '{category}' on {day}")
    return rates, str(day), False
