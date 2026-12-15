"""Checks that a place name is real before the chicken may speak it.

A name passes when it is on the approved list (names/approved.txt), or when every part
of it (split on / brackets and commas) is approved or found on the OpenStreetMap world
map inside Pakistan. Map answers are saved in names/map-cache.json, so each name is
only looked up once, ever. If the map cannot be reached, the name is simply left out
of today's video and tried again next time - never guessed."""
import json
import os
import re
import time
import unicodedata
import urllib.parse
import urllib.request

from .config import CITY_UR, city_key, is_urdu

APPROVED_PATH = os.path.join("names", "approved.txt")
CACHE_PATH = os.path.join("names", "map-cache.json")
MAP_URL = os.environ.get("NAME_MAP_URL", "https://nominatim.openstreetmap.org/search")
USER_AGENT = "MurgiRatesStudio/1.0 (contact: rehanrasool951@gmail.com)"


def norm(s: str) -> str:
    """One plain form of a name for matching: Arabic-typed letters become their Urdu
    twins, extra spaces collapse. Only used for comparing, never for display."""
    s = unicodedata.normalize("NFC", s)
    s = s.replace("ي", "ی").replace("ى", "ی")   # Arabic yeh -> Urdu yeh
    s = s.replace("ك", "ک")                               # Arabic kaf -> Urdu kaf
    s = s.replace("ه", "ہ")                               # Arabic heh -> Urdu heh
    return " ".join(s.split()).strip(" ۔.-").lower()


class Checker:
    def __init__(self, base="."):
        self.base = base
        self.approved = set()
        ap = os.path.join(base, APPROVED_PATH)
        if os.path.exists(ap):
            for line in open(ap, encoding="utf-8"):
                line = line.split("#", 1)[0].strip()
                if line:
                    self.approved.add(norm(line))
        cp = os.path.join(base, CACHE_PATH)
        self.cache = json.load(open(cp, encoding="utf-8")) if os.path.exists(cp) else {}
        self.unverified = []      # names left out this run, in the order seen
        self.map_trouble = False  # True when the map service could not be reached
        self._dirty = False
        self._last_ask = 0.0

    def _map_found(self, part):
        """True/False from the map (cached forever), or None when the map is unreachable."""
        key = norm(part)
        if key in self.cache:
            return bool(self.cache[key].get("found"))
        wait = 1.1 - (time.time() - self._last_ask)   # polite: one question per second
        if wait > 0:
            time.sleep(wait)
        q = urllib.parse.urlencode({"q": part, "countrycodes": "pk", "format": "jsonv2", "limit": "3"})
        req = urllib.request.Request(MAP_URL + "?" + q, headers={"User-Agent": USER_AGENT})
        found = None
        for attempt in (1, 2):                      # one polite retry on a hiccup
            self._last_ask = time.time()
            try:
                with urllib.request.urlopen(req, timeout=20) as r:
                    found = bool(json.load(r))
                break
            except Exception:
                if attempt == 1:
                    time.sleep(3)
        if found is None:
            self.map_trouble = True
            return None
        self.cache[key] = {"found": found, "checked": time.strftime("%Y-%m-%d"), "asked": part.strip()}
        self._dirty = True
        return found

    def ok(self, name: str) -> bool:
        if norm(name) in self.approved or city_key(name) in CITY_UR:
            return True
        parts = [p.strip() for p in re.split(r"[/\\,،()\[\]]+", name) if p.strip()]
        good = bool(parts)
        for p in parts:
            v = True if (norm(p) in self.approved or city_key(p) in CITY_UR) else self._map_found(p)
            if v is not True:
                good = False
        if not good:
            self.unverified.append(name.strip())
        return good

    def save(self):
        if self._dirty:
            cp = os.path.join(self.base, CACHE_PATH)
            os.makedirs(os.path.dirname(cp), exist_ok=True)
            json.dump(self.cache, open(cp, "w", encoding="utf-8"),
                      ensure_ascii=False, indent=1, sort_keys=True)
