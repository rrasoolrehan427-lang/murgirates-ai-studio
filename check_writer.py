import os
import sys

import psycopg
from dotenv import load_dotenv

sys.stdout.reconfigure(encoding="utf-8")
load_dotenv()

with psycopg.connect(
    host=os.environ["DB_HOST"],
    port=os.environ["DB_PORT"],
    dbname=os.environ["DB_NAME"],
    user=os.environ["DB_WRITE_USER"],
    password=os.environ["DB_WRITE_PASSWORD"],
    connect_timeout=15,
) as conn:
    with conn.cursor() as cur:
        cur.execute(
            "insert into public.studio_logs (level, message) "
            "values ('info', 'writer connection test')"
        )
        cur.execute("select key, value from public.studio_settings order by key")
        print("Settings the studio can see:")
        for key, value in cur.fetchall():
            print(" ", key, "=", value)
    conn.commit()
    print("Good: wrote one test row to studio_logs")

    checks = [
        ("raw rates table", "select 1 from public.rates limit 1"),
        ("rates view", "select 1 from public.studio_rates limit 1"),
        ("deleting logs", "delete from public.studio_logs where false"),
    ]
    for label, sql in checks:
        with conn.cursor() as cur:
            try:
                cur.execute(sql)
                print("WARNING: this login can access", label)
            except psycopg.errors.InsufficientPrivilege:
                print("Good: blocked ->", label)
        conn.rollback()