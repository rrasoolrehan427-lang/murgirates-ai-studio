"""Makes the permanent Facebook Page key that GitHub needs to post Reels.

Run it from the project folder:   python make_facebook_token.py

You paste three things (the screen is cleared after each secret):
  1. App ID       (Meta app > App settings > Basic)
  2. App Secret   (same page, press "Show")
  3. the short User token from the Graph API Explorer
It turns the short token into a Page token that does not expire, checks it can post,
and copies it to your clipboard. Nothing is sent anywhere except to Facebook itself."""
import os
import json
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

GRAPH = "https://graph.facebook.com/v25.0"
NEEDED = {"pages_show_list", "pages_read_engagement", "pages_manage_posts"}
IG_NEEDED = {"instagram_basic", "instagram_content_publish"}

try:
    sys.stdout.reconfigure(errors="replace")
except Exception:
    pass

SECRETS = []


def hide(text):
    for s in SECRETS:
        if s:
            text = text.replace(s, "********")
    return text


def stop(text):
    print()
    print("STOPPED: " + hide(text))
    sys.exit(1)


def ask_visible(label):
    print(label)
    val = input("  paste it here (right-click), then press Enter: ").strip().strip('"').strip("'")
    if not val:
        stop("nothing was pasted. Run the script again.")
    return val


def show_check(name, val):
    print(f"  received {name}: {len(val)} characters, starts '{val[:4]}' ends '{val[-4:]}'")


def get(path, params):
    url = GRAPH + path + "?" + urllib.parse.urlencode(params)
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            msg = json.load(e).get("error", {}).get("message", "")
        except Exception:
            msg = ""
        hint = ""
        if "client secret" in (msg or "").lower():
            hint = ("\n  The App Secret does not belong to App ID you typed. Open THAT app's "
                    "App settings > Basic, press Show, and copy the secret again.")
        stop(f"Facebook said: {msg or e}{hint}")
    except Exception as e:
        stop(f"could not reach Facebook ({type(e).__name__}). Check the internet and try again.")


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


def main():
    app_id = input("1. App ID (numbers only), then press Enter: ").strip()
    if not app_id.isdigit():
        stop("the App ID should be only numbers. Copy it again from App settings > Basic.")
    secret = ask_visible("2. App Secret (32 letters and numbers, from App settings > Basic > Show)")
    show_check("App Secret", secret)
    if len(secret) != 32 or any(c not in "0123456789abcdef" for c in secret.lower()):
        stop("that does not look like an App Secret (it should be exactly 32 letters a-f and numbers). "
             "Copy it again from App settings > Basic > Show.")
    SECRETS.append(secret)
    os.system("cls" if os.name == "nt" else "clear")
    print("App Secret looks right (screen cleared to hide it). Facebook will check it in a moment.")
    short = ask_visible("3. User token from the Graph API Explorer (starts with EAA)")
    show_check("token", short)
    if not short.startswith("EAA"):
        stop("that does not look like a Facebook token (it should start with EAA). "
             "Copy it again from the Access Token box in the Graph API Explorer.")
    SECRETS.append(short)
    os.system("cls" if os.name == "nt" else "clear")

    print("\nMaking a long-lasting token...")
    long_user = get("/oauth/access_token", {
        "grant_type": "fb_exchange_token", "client_id": app_id,
        "client_secret": secret, "fb_exchange_token": short,
    }).get("access_token")
    if not long_user:
        stop("Facebook did not return a long-lasting token.")
    SECRETS.append(long_user)

    print("Finding your Pages...")
    raw = get("/me/accounts", {"fields": "id,name,access_token,tasks", "access_token": long_user}).get("data", [])
    pages = [p for p in raw if p.get("access_token")]
    for p in pages:
        SECRETS.append(p["access_token"])
    print("\nYour Pages:")
    for i, p in enumerate(pages, 1):
        print(f"  {i}. {p.get('name')}")
    if not pages:
        print("  (Facebook listed none)")
    pick = input("Type the number of the MurgiRates Page.\n"
                 "If it is NOT in the list, paste its Page ID instead. Then press Enter: ").strip()
    if pick.isdigit() and 1 <= int(pick) <= len(pages):
        page = pages[int(pick) - 1]
    elif pick.isdigit() and len(pick) >= 8:
        print("Fetching that Page directly...")
        page = get("/" + pick, {"fields": "id,name,access_token", "access_token": long_user})
        if not page.get("access_token"):
            stop("Facebook did not give a key for that Page. In Facebook settings > Business integrations > "
                 "Murgi Rate Pakistan, make sure the Page is ticked, then make a new token.")
        SECRETS.append(page["access_token"])
    else:
        stop("that is not a number from the list or a Page ID.")
    if page.get("tasks") and "CREATE_CONTENT" not in page["tasks"]:
        stop(f"you cannot post on '{page.get('name')}' with this account (no content permission).")

    print("Checking the Page key...")
    info = get("/debug_token", {"input_token": page["access_token"],
                                "access_token": f"{app_id}|{secret}"}).get("data", {})
    if not info.get("is_valid"):
        stop("Facebook says the Page key is not valid.")
    missing = NEEDED - set(info.get("scopes") or [])
    if missing:
        stop("the token is missing these permissions: " + ", ".join(sorted(missing)) +
             ". In the Graph API Explorer add them, press Generate Access Token again, and rerun.")
    never = info.get("expires_at", 1) == 0
    print(f"  OK - Page: {page.get('name')}")
    print(f"  OK - can post: yes.  Expires: {'never' if never else 'yes (tell Claude)'}")

    ig_id = ""
    ig_missing = IG_NEEDED - set(info.get("scopes") or [])
    if ig_missing:
        print("  Instagram: not included (token is missing " + ", ".join(sorted(ig_missing)) + ")")
    else:
        acct = get("/" + page["id"], {"fields": "instagram_business_account{id,username}",
                                       "access_token": page["access_token"]}).get("instagram_business_account")
        if acct and acct.get("id"):
            ig_id = acct["id"]
            print(f"  OK - Instagram: @{acct.get('username', '?')} is linked to this Page")
        else:
            print("  Instagram: NO Instagram Business account is linked to this Page yet.")
            print("             Link it first (see Claude's steps), then run this again.")

    print()
    if copy_to_clipboard(page["access_token"]):
        print("DONE. The Page key is copied to your clipboard.")
    else:
        print("I could not copy it automatically. Here it is (type  cls  afterwards):")
        print(page["access_token"])
    print()
    print("Make these GitHub secrets (Settings > Secrets and variables > Actions > New repository secret):")
    print("   Name: FB_PAGE_TOKEN    Secret: press Ctrl+V")
    print(f"   Name: FB_PAGE_ID       Secret: {page['id']}")
    if ig_id:
        print(f"   Name: IG_USER_ID       Secret: {ig_id}")
        print("(If FB_PAGE_TOKEN already exists on GitHub, open it and press Update instead of making a new one.)")


if __name__ == "__main__":
    main()
