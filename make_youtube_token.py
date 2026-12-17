"""Makes the permanent YouTube key that GitHub needs to upload videos to your channel.

Run it from the project folder:   python make_youtube_token.py

It finds the client JSON file you downloaded from Google Cloud (client_secret_....json),
opens Google's sign-in page in your browser, and waits. Choose your YouTube channel and
click Allow. The finished key is copied to your clipboard; nothing secret is shown."""
import base64
import glob
import hashlib
import http.server
import json
import os
import secrets
import shutil
import subprocess
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
CHANNELS = "https://www.googleapis.com/youtube/v3/channels"
SCOPE = "https://www.googleapis.com/auth/youtube"
HERE = Path(__file__).resolve().parent

try:
    sys.stdout.reconfigure(errors="replace")
except Exception:
    pass


def stop(text):
    print()
    print("STOPPED: " + text)
    sys.exit(1)


def find_client_file():
    if len(sys.argv) > 1 and Path(sys.argv[1]).is_file():
        return Path(sys.argv[1])
    places = [HERE, Path.cwd(), Path.home() / "Downloads", Path.home() / "Desktop"]
    places += [p for p in (Path.home() / "Desktop").glob("*") if p.is_dir()]
    found = []
    for folder in places:
        found += [Path(f) for f in glob.glob(str(folder / "client_secret*.json"))]
    if not found:
        stop("I can't find the client JSON file (client_secret_....json).\n"
             "  Put it in the folder E:\\murgirates-studio and run this again.")
    return max(found, key=lambda f: f.stat().st_mtime)    # the newest one


def post(url, data):
    req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(), method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            err = json.load(e)
            msg = err.get("error_description") or err.get("error") or str(e)
        except Exception:
            msg = str(e)
        stop(f"Google said: {msg}")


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


def wait_for_code(state):
    """Starts a tiny local web page that Google sends you back to after you click Allow."""
    result = {}

    class Back(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(self.path).query))
            if "code" not in q and "error" not in q:
                self.send_response(404)
                self.end_headers()
                return
            result.update(q)
            ok = "code" in q and q.get("state") == state
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            msg = ("Done. You can close this tab and go back to the black window."
                   if ok else "Something went wrong. Go back to the black window.")
            self.wfile.write(f"<html><body style='font-family:Arial;font-size:22px;padding:40px'>{msg}</body></html>".encode())

    server = http.server.HTTPServer(("127.0.0.1", 0), Back)
    thread = threading.Thread(target=server.handle_request, daemon=True)
    thread.start()
    return server, thread, result


def main():
    path = find_client_file()
    print("Found: " + str(path))
    data = json.loads(path.read_text(encoding="utf-8"))
    info = data.get("installed") or data.get("web") or {}
    cid, csecret = info.get("client_id"), info.get("client_secret")
    if not cid or not csecret:
        stop("that file is not a Google client file. Download the JSON again from Clients.")
    if "installed" not in data:
        stop("this client is not a 'Desktop app'. In Clients, create a new client of type Desktop app.")

    state = secrets.token_urlsafe(16)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    server, thread, result = wait_for_code(state)
    redirect = f"http://127.0.0.1:{server.server_port}/"
    url = AUTH + "?" + urllib.parse.urlencode({
        "client_id": cid, "redirect_uri": redirect, "response_type": "code", "scope": SCOPE,
        "access_type": "offline", "prompt": "consent", "state": state,
        "code_challenge": challenge, "code_challenge_method": "S256"})

    print()
    print("Your browser will open Google's sign-in page now.")
    print("  1. Choose the account, then the YouTube CHANNEL for MurgiRates.")
    print("  2. If it says 'Google hasn't verified this app': click Advanced, then")
    print("     'Go to MurgiRates Studio (unsafe)'. This is your own app, so it is safe.")
    print("  3. Tick every box it shows and click Continue / Allow.")
    print()
    print("If the browser does not open, copy this whole address into it:")
    print(url)
    webbrowser.open(url)
    thread.join(timeout=600)
    server.server_close()

    if "error" in result:
        stop(f"Google said: {result['error']}. Run this again and click Allow.")
    if result.get("state") != state or "code" not in result:
        stop("no answer came back from Google within 10 minutes. Run this again.")

    print("Making the permanent key...")
    tok = post(TOKEN, {"client_id": cid, "client_secret": csecret, "code": result["code"],
                       "code_verifier": verifier, "grant_type": "authorization_code",
                       "redirect_uri": redirect})
    refresh = tok.get("refresh_token")
    if not refresh:
        stop("Google gave no permanent key. Open myaccount.google.com/permissions, remove "
             "'MurgiRates Studio', and run this again.")
    granted = set((tok.get("scope") or "").split())
    if SCOPE not in granted:
        stop("you did not tick the YouTube permission box. Run this again and tick every box.")

    req = urllib.request.Request(CHANNELS + "?part=snippet&mine=true",
                                 headers={"Authorization": "Bearer " + tok["access_token"]})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            items = json.load(r).get("items", [])
    except Exception:
        items = []
    if not items:
        stop("that Google account has no YouTube channel. Run this again and choose the channel.")
    print(f"  OK - YouTube channel: {items[0]['snippet']['title']}")

    key = json.dumps({"client_id": cid, "client_secret": csecret, "refresh_token": refresh})
    print()
    if copy_to_clipboard(key):
        print("DONE. The YouTube key is copied to your clipboard.")
    else:
        print("I could not copy it automatically. Here it is (type  cls  afterwards):")
        print(key)
    print()
    print("Next: GitHub > your repository > Settings > Secrets and variables > Actions")
    print("      > New repository secret.  Name: YOUTUBE_KEY   Secret: press Ctrl+V")


if __name__ == "__main__":
    main()
