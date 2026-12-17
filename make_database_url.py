"""Builds the DATABASE_URL secret for GitHub from your own .env file.

Run it from the project folder:   python make_database_url.py
For the dashboard link (studio login):   python make_database_url.py studio

It reads DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASSWORD (the READ-ONLY login) from the
.env file, tests that login, and copies the finished address to your clipboard.
Your password is never printed. The only thing sent anywhere is a read-only test
connection to your own database."""
import os
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent

try:
    sys.stdout.reconfigure(errors="replace")
except Exception:
    pass


def stop(text):
    print()
    print("STOPPED: " + text)
    sys.exit(1)


def load_psycopg():
    """Returns the psycopg package, or None. If it only lives in the project's venv folder,
    runs this same script again with the venv's Python."""
    try:
        import psycopg
        return psycopg
    except ImportError:
        pass
    if not os.environ.get("MAKE_URL_RERUN"):
        for rel in (("venv", "Scripts", "python.exe"), ("venv", "bin", "python")):
            venv_python = HERE.joinpath(*rel)
            if venv_python.is_file():
                os.environ["MAKE_URL_RERUN"] = "1"
                raise SystemExit(subprocess.call([str(venv_python), str(Path(__file__).resolve())] + sys.argv[1:]))
    return None


def find_env():
    for folder in (HERE, Path.cwd()):
        candidate = folder / ".env"
        if candidate.is_file():
            return candidate
    return None


def read_env(path):
    values = {}
    data = path.read_bytes()
    # Some Windows tools save text files as UTF-16; read both kinds.
    text = data.decode("utf-16") if data[:2] in (b"\xff\xfe", b"\xfe\xff") else data.decode("utf-8-sig", errors="replace")
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        key = key.strip()
        if key.startswith("export "):
            key = key[7:].strip()
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in "\"'":
            val = val[1:-1]
        elif " #" in val:
            val = val.split(" #", 1)[0].rstrip()
        values[key] = val
    return values


def copy_to_clipboard(text):
    for cmd in (["clip"], ["pbcopy"], ["xclip", "-selection", "clipboard"]):
        exe = shutil.which(cmd[0])
        if not exe:
            continue
        try:
            subprocess.run([exe] + cmd[1:], input=text.encode("ascii"), check=True, timeout=15)
            return True
        except Exception:
            continue
    return False


def test_login(psycopg, url, secrets):
    def clean(message):
        for s in secrets:
            if s:
                message = message.replace(s, "********")
        return message

    print("Testing the login (read only)...")
    try:
        with psycopg.connect(url, connect_timeout=20, autocommit=True) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """select cat, date, count(*) from public.studio_rates s
                       where date = (select max(date) from public.studio_rates t where t.cat = s.cat)
                       group by cat, date order by cat"""
                )
                rows = cur.fetchall()
                if rows:
                    print("  OK - connected. Latest verified rates in the database:")
                    for cat, day, n in rows:
                        print(f"    {cat}: {n} rates, dated {day}")
                else:
                    print("  OK - connected, but there are no verified rates yet.")
                raw_readable = False
                try:
                    cur.execute("select 1 from public.rates limit 1")
                    cur.fetchall()
                    raw_readable = True
                except psycopg.Error:
                    pass
        if raw_readable:
            stop("This login can read the raw rates table, so it is NOT the read-only login. "
                 "Do not put it in GitHub. Tell Claude.")
        print("  OK - this login cannot read the raw rates table (good, it is read only).")
    except SystemExit:
        raise
    except Exception as e:  # wrong password, host unreachable, and so on
        first = (str(e).strip().splitlines() or [""])[0]
        stop("The test connection failed.\n  " + type(e).__name__ + ": " + clean(first) +
             "\n  Check DB_HOST, DB_USER and DB_PASSWORD in your .env file, then run this again.")


def test_studio_login(psycopg, url, secrets):
    def clean(message):
        for s in secrets:
            if s:
                message = message.replace(s, "********")
        return message
    print("Testing the studio login...")
    try:
        with psycopg.connect(url, connect_timeout=20, autocommit=True) as conn, conn.cursor() as cur:
            cur.execute("select key, value from public.studio_settings order by key")
            print("  OK - connected. Dashboard switches it can see:")
            for k, val in cur.fetchall():
                print(f"    {k} = {val}")
            try:
                cur.execute("select 1 from public.rates limit 1")
                stop("This login can read the raw rates table, so it is NOT the studio login. Tell Claude.")
            except psycopg.Error:
                print("  OK - this login cannot touch the rates table (good).")
    except SystemExit:
        raise
    except Exception as e:
        first = (str(e).strip().splitlines() or [""])[0]
        stop("The test connection failed.\n  " + type(e).__name__ + ": " + clean(first))


def main():
    psycopg = load_psycopg()

    env_file = find_env()
    if env_file is None:
        stop("I can't find your .env file. It should be in this folder: " + str(HERE) +
             "\n  Tell Claude: no .env file, and we will take the values from Supabase instead.")
    print("Found: " + str(env_file))

    v = read_env(env_file)
    studio = len(sys.argv) > 1 and sys.argv[1].lower() == "studio"
    uvar, pvar = ("DB_WRITE_USER", "DB_WRITE_PASSWORD") if studio else ("DB_USER", "DB_PASSWORD")
    host = v.get("DB_HOST", "")
    port = v.get("DB_PORT", "") or "5432"
    name = v.get("DB_NAME", "") or "postgres"
    user = v.get(uvar, "")
    password = v.get(pvar, "")
    missing = [k for k, val in (("DB_HOST", host), (uvar, user), (pvar, password)) if not val]
    if missing:
        stop("These lines are missing or empty in your .env file: " + ", ".join(missing))
    if host.startswith("db.") and host.endswith(".supabase.co"):
        stop("DB_HOST is Supabase's direct address, which GitHub cannot reach. "
             "GitHub needs the 'Session pooler' address (it looks like aws-0-....pooler.supabase.com). "
             "Tell Claude.")

    sslmode = "disable" if v.get("DB_SSL", "").lower() == "false" else "require"
    url = "postgresql://%s:%s@%s:%s/%s?sslmode=%s" % (
        quote(user, safe=""), quote(password, safe=""), host, port, quote(name, safe=""), sslmode)
    shown = "postgresql://%s:********@%s:%s/%s?sslmode=%s" % (user, host, port, name, sslmode)
    print("Login: " + user + "  on  " + host + ":" + port)

    if psycopg is None:
        print("Skipping the connection test (the psycopg package is not installed here).")
    elif studio:
        test_studio_login(psycopg, url, [password, quote(password, safe=""), url])
    else:
        test_login(psycopg, url, [password, quote(password, safe=""), url])

    print()
    if copy_to_clipboard(url):
        print("DONE. The address is copied to your clipboard (the password is hidden below).")
        print("  " + shown)
        print()
        print("Next: GitHub > your repository > Settings > Secrets and variables > Actions")
        print("      > New repository secret.  Name: " + ("STUDIO_DB_URL" if studio else "DATABASE_URL") + "   Secret: press Ctrl+V")
    else:
        print("I could not copy it automatically. Here is the address.")
        print("It contains your password, so type  cls  afterwards to clear the screen:")
        print()
        print(url)


if __name__ == "__main__":
    main()
