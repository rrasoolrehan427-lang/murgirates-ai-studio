"""Makes the TikTok key that GitHub needs to post videos to your TikTok account.

Run it from the project folder:   python make_tiktok_token.py

1. It asks for the Client key and Client secret of your TikTok app
   (developers.tiktok.com -> Manage apps -> MurgiRates Studio -> Credentials).
   Use the Sandbox ones while testing, the Production ones after TikTok approves the app.
2. It opens TikTok's login page. Log in with the MurgiRates TikTok account and click Authorize.
3. TikTok sends you to murgirate.pk/tiktok-callback. Click "Copy" on that page,
   come back to this window and paste (right-click, or Ctrl+V), then press Enter.
4. The finished key is copied to your clipboard. Paste it into the GitHub secret TIKTOK_KEY.

Nothing is sent anywhere except to TikTok itself."""
import json
import secrets
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import webbrowser

AUTH = "https://www.tiktok.com/v2/auth/authorize/"
TOKEN = "https://open.tiktokapis.com/v2/oauth/token/"
USER = "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name"
REDIRECT = "https://www.murgirate.pk/tiktok-callback"
SCOPES = "user.info.basic,video.publish,video.upload"

try:
    sys.stdout.reconfigure(errors="replace")
except Exception:
    pass


def stop(text):
    print()
    print("STOPPED: " + text)
    input("Press Enter to close.")
    sys.exit(1)


def ask(label):
    value = input(label).strip().strip('"').strip("'")
    if not value:
        stop("nothing was pasted.")
    return value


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


def post_form(url, data):
    req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(), method="POST",
                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            return json.loads(e.read() or b"{}")
        except ValueError:
            return {"error": f"HTTP {e.code}"}


def main():
    print("=== TikTok key maker for MurgiRates Studio ===")
    print()
    print("Open developers.tiktok.com -> Manage apps -> MurgiRates Studio.")
    print("(While testing, click the Sandbox tab at the top first, and use the Sandbox keys.)")
    print()
    client_key = ask("Paste the Client key here and press Enter: ")
    if " " in client_key or len(client_key) < 10:
        stop("that does not look like a Client key (it is one word of letters and numbers).")
    client_secret = ask("Paste the Client secret here and press Enter (click the eye icon to see it): ")
    if " " in client_secret or len(client_secret) < 20:
        stop("that does not look like a Client secret (click the eye icon next to it, then copy).")

    state = secrets.token_urlsafe(16)
    url = AUTH + "?" + urllib.parse.urlencode({
        "client_key": client_key, "scope": SCOPES, "response_type": "code",
        "redirect_uri": REDIRECT, "state": state})
    print()
    print("Opening TikTok in your browser. Log in with the MurgiRates TikTok account and click Authorize.")
    print("If the browser does not open, copy this address into it:")
    print(url)
    webbrowser.open(url)
    print()
    print("After Authorize you land on murgirate.pk/tiktok-callback.")
    back = ask("Click Copy on that page, then paste here and press Enter: ")

    parsed = urllib.parse.urlparse(back)
    query = urllib.parse.parse_qs(parsed.query) if parsed.query else urllib.parse.parse_qs(back.lstrip("?"))
    if "error" in query:
        stop("TikTok said: " + query.get("error_description", query["error"])[0])
    code = (query.get("code") or [""])[0]
    if not code:
        stop("no code found in what you pasted. Paste the whole address from the page's Copy button.")
    if (query.get("state") or [""])[0] not in ("", state):
        stop("this address belongs to an older try. Run the helper again and use the new address.")

    r = post_form(TOKEN, {"client_key": client_key, "client_secret": client_secret, "code": code,
                          "grant_type": "authorization_code", "redirect_uri": REDIRECT})
    if not r.get("refresh_token"):
        why = r.get("error_description") or r.get("error") or r
        stop(f"TikTok did not give a key: {why}\n"
             "A code works only once and only for a few minutes - run the helper again and paste quickly.")
    scopes = r.get("scope", "")
    if "video.publish" not in scopes:
        print()
        print("WARNING: the key does not include video.publish (posting). Check that Content Posting API")
        print("with Direct Post is added to the app, then run this helper again.")

    name = "your account"
    try:
        req = urllib.request.Request(USER, headers={"Authorization": f"Bearer {r['access_token']}"})
        with urllib.request.urlopen(req, timeout=30) as u:
            name = json.load(u).get("data", {}).get("user", {}).get("display_name") or name
    except Exception:
        pass

    key = json.dumps({"client_key": client_key, "client_secret": client_secret,
                      "refresh_token": r["refresh_token"]})
    print()
    print(f"Connected to the TikTok account: {name}")
    if copy_to_clipboard(key):
        print("DONE. The TikTok key is copied to your clipboard.")
        print("Now open GitHub -> murgirates-ai-studio -> Settings -> Secrets and variables -> Actions")
        print("-> New repository secret. Name: TIKTOK_KEY   Secret: press Ctrl+V   -> Add secret.")
    else:
        print("Could not copy to the clipboard automatically. Copy the line below (it is secret -")
        print("paste it only into the GitHub secret TIKTOK_KEY):")
        print(key)
    input("Press Enter to close.")


if __name__ == "__main__":
    main()
