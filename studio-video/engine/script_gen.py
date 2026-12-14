"""Turns the rates into the spoken lines and the board entries."""
from .config import CATEGORY, CITY_UR, OUTRO_UR, city_key
from .urdu_numbers import urdu_number


def can_speak(city: str) -> bool:
    """True when the city has an Urdu spelling, so the voice can read it properly."""
    return city_key(city) in CITY_UR


def build(category: str, rates):
    cat = CATEGORY[category]
    lines = [dict(name="intro", row=None, text=cat["intro_ur"])]
    entries = [dict(kind="title", text=f"★ {cat['label']} ★")]
    for i, r in enumerate(rates, 1):
        ur_city = CITY_UR.get(city_key(r.city), r.city)
        lines.append(dict(name=f"rate{i}", row=i, text=f"{ur_city}: {urdu_number(r.value)} روپے۔"))
        entries.append(dict(kind="rate", name=r.city, value=f"Rs. {r.value}"))
    lines.append(dict(name="outro", row=None, text=OUTRO_UR))
    entries.append(dict(kind="title", text="murgirate.pk"))
    return lines, entries
