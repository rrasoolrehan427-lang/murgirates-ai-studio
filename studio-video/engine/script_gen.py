"""Turns the rates into the spoken lines and the board entries."""
import re

from .config import CATEGORY, CITY_UR, INTRO_SPEED, OUTRO_MORE_UR, OUTRO_UR, city_key, is_urdu
from .urdu_numbers import urdu_number

MAX_PER_GROUP = 4   # at most this many cities in one spoken line / board entry


def can_speak(city: str) -> bool:
    """True when the voice can read the city properly: the name is already written in
    Urdu letters, or it is an English name with a known Urdu spelling."""
    return is_urdu(city) or city_key(city) in CITY_UR


def _ur(city):
    """The spoken form of a city. A slash is not read aloud: "A / B" becomes "A، B"."""
    name = city if is_urdu(city) else CITY_UR.get(city_key(city), city)
    return re.sub(r"\s*[/\\]\s*", "، ", name).strip("، ")


def _join_ur(names):
    if len(names) == 1:
        return names[0]
    return "، ".join(names[:-1]) + " اور " + names[-1]


def _groups(rates):
    """Cities with the same rate together, in the order the first of each rate appears.
    Big groups are cut into pieces of MAX_PER_GROUP so the board stays readable."""
    by_value = {}
    for r in rates:
        by_value.setdefault(r.value, []).append(r)
    out = []
    for value, rs in by_value.items():
        for i in range(0, len(rs), MAX_PER_GROUP):
            out.append((value, rs[i:i + MAX_PER_GROUP], i > 0))
    return out


def build(category: str, rates, truncated=False):
    """truncated=True means today's list has more rates than this video shows, so the
    closing line invites people to the full video."""
    cat = CATEGORY[category]
    unit = cat.get("unit_ur", "")
    tail = f" روپے {unit}۔" if unit else " روپے۔"
    lines = [dict(name="intro", row=None, text=cat["intro_ur"], speed=INTRO_SPEED)]
    entries = [dict(kind="title", text=f"★ {cat['label']} ★")]
    if cat.get("group"):
        for i, (value, rs, more) in enumerate(_groups(rates), 1):
            names = [_ur(r.city) for r in rs]
            if more:
                spoken = f"{_join_ur(names)} میں بھی یہی ریٹ ہے: {urdu_number(value)}{tail}"
            elif len(rs) == 1:
                spoken = f"{names[0]}: {urdu_number(value)}{tail}"
            else:
                both = "دونوں میں" if len(rs) == 2 else "ان سب میں"
                spoken = f"{_join_ur(names)}، {both} ایک ہی ریٹ ہے: {urdu_number(value)}{tail}"
            lines.append(dict(name=f"rate{i}", row=i, text=spoken))
            shown = [r.city for r in rs]
            sep = "، " if all(is_urdu(s) for s in shown) else " / "
            entries.append(dict(kind="rate", name=sep.join(shown), value=f"Rs. {value}"))
    else:
        for i, r in enumerate(rates, 1):
            lines.append(dict(name=f"rate{i}", row=i, text=f"{_ur(r.city)}: {urdu_number(r.value)}{tail}"))
            entries.append(dict(kind="rate", name=r.city, value=f"Rs. {r.value}"))
    lines.append(dict(name="outro", row=None, text=OUTRO_MORE_UR if truncated else OUTRO_UR))
    entries.append(dict(kind="title", text="murgirate.pk"))
    return lines, entries
