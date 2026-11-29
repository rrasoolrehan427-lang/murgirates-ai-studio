import os
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

import psycopg
from dotenv import load_dotenv

sys.stdout.reconfigure(encoding="utf-8")
load_dotenv()

today = datetime.now(ZoneInfo("Asia/Karachi")).date()
print("Today in Pakistan:", today)

with psycopg.connect(
    host=os.environ["DB_HOST"],
    port=os.environ["DB_PORT"],
    dbname=os.environ["DB_NAME"],
    user=os.environ["DB_USER"],
    password=os.environ["DB_PASSWORD"],
    connect_timeout=15,
) as conn:
    with conn.cursor() as cur:
        cur.execute(
            "select cat, count(*) from public.studio_rates "
            "where date = %s group by cat order by cat",
            (today,),
        )
        rows = cur.fetchall()
        print("Verified rates for today:")
        for cat, n in rows:
            print(" ", cat, n)
        if not rows:
            print("  none yet")

    # Safety check: this login must not read the raw table
    with conn.cursor() as cur:
        try:
            cur.execute("select * from public.rates limit 1")
            print("WARNING: raw rates table is readable")
        except psycopg.errors.InsufficientPrivilege:
            print("Good: raw rates table is blocked")