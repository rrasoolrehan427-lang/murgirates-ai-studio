"""What each rate category looks and sounds like. Add a category by adding one block here."""
import re

CATEGORY = {
    "farm": dict(label="FARM RATES", badge="farm", background="farm",
                 intro_ur="السلام علیکم دوستو! آج کے فارم ریٹ سنیے۔"),
    "mandi": dict(label="MANDI RATES", badge="mandi", background="mandi",
                  intro_ur="السلام علیکم دوستو! آج کے منڈی ریٹ سنیے۔"),
    "city": dict(label="CITY RATES", badge="city", background="city",
                 intro_ur="السلام علیکم دوستو! آج کے شہر کے ریٹ سنیے۔"),
    "egg": dict(label="EGG RATES", badge="egg", background="egg",
                intro_ur="السلام علیکم دوستو! آج کے انڈے کے ریٹ سنیے۔"),
    "supply": dict(label="SUPPLY RATES", badge="supply", background="supply",
                   intro_ur="السلام علیکم دوستو! آج کے سپلائی ریٹ سنیے۔"),
}

OUTRO_UR = "مکمل فہرست مرغی ریٹس ڈاٹ پی کے پر دیکھیں۔"
# Spoken instead when the video shows only part of today's list.
OUTRO_MORE_UR = "باقی شہروں کے ریٹس مکمل ویڈیو میں ہیں۔ پوری فہرست مرغی ریٹس ڈاٹ پی کے پر دیکھیں۔"

URDU_RE = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")


def is_urdu(text: str) -> bool:
    """True when the text is written in Urdu (Arabic) letters."""
    return bool(URDU_RE.search(text))


def city_key(name: str) -> str:
    """One plain form of a city name for matching: lower case, letters and digits only,
    single spaces. 'D.G. Khan' and 'd g khan' both become 'd g khan'."""
    return " ".join(re.sub(r"[^a-z0-9]+", " ", name.lower()).split())


# How city names are spoken, written in Urdu so the voice reads them properly.
# Keys are in city_key() form. A city that is not in this list is LEFT OUT of the video
# (and listed in the report file) instead of being read out in English letters.
CITY_UR = {
    "rawalpindi": "راولپنڈی", "islamabad": "اسلام آباد", "lahore": "لاہور", "karachi": "کراچی",
    "multan": "ملتان", "peshawar": "پشاور", "faisalabad": "فیصل آباد", "sialkot": "سیالکوٹ",
    "gujranwala": "گوجرانوالہ", "sargodha": "سرگودھا", "hyderabad": "حیدرآباد", "quetta": "کوئٹہ",
    "bahawalpur": "بہاولپور", "sahiwal": "ساہیوال", "okara": "اوکاڑہ", "jhang": "جھنگ",
    "gujrat": "گجرات", "jhelum": "جہلم", "attock": "اٹک", "chakwal": "چکوال", "mianwali": "میانوالی",
    "murree": "مری", "talagang": "تلہ گنگ", "abbottabad": "ایبٹ آباد", "mardan": "مردان",
    "dera ismail khan": "ڈیرہ اسماعیل خان", "d i khan": "ڈیرہ اسماعیل خان",
    "di khan": "ڈیرہ اسماعیل خان",
    "rahim yar khan": "رحیم یار خان", "kasur": "قصور",
    "sheikhupura": "شیخوپورہ", "vehari": "وہاڑی", "khanewal": "خانیوال", "larkana": "لاڑکانہ",
    "sukkur": "سکھر", "mirpur": "میرپور", "swat": "سوات", "mansehra": "مانسہرہ",
    # more Punjab
    "dera ghazi khan": "ڈیرہ غازی خان", "d g khan": "ڈیرہ غازی خان", "dg khan": "ڈیرہ غازی خان",
    "toba tek singh": "ٹوبہ ٹیک سنگھ", "t t singh": "ٹوبہ ٹیک سنگھ",
    "khushab": "خوشاب", "bhakkar": "بھکر", "layyah": "لیہ", "lodhran": "لودھراں",
    "muzaffargarh": "مظفرگڑھ", "rajanpur": "راجن پور", "bahawalnagar": "بہاولنگر",
    "pakpattan": "پاکپتن", "narowal": "نارووال", "hafizabad": "حافظ آباد",
    "mandi bahauddin": "منڈی بہاؤالدین", "chiniot": "چنیوٹ", "wazirabad": "وزیر آباد",
    "daska": "ڈسکہ", "nankana sahib": "ننکانہ صاحب", "gojra": "گوجرہ", "kamoke": "کامونکی",
    "burewala": "بورے والا", "kharian": "کھاریاں", "gujar khan": "گجر خان",
    "taxila": "ٹیکسلا", "wah cantt": "واہ کینٹ", "wah": "واہ", "fateh jang": "فتح جنگ",
    "sadiqabad": "صادق آباد", "chichawatni": "چیچہ وطنی", "arifwala": "عارف والا",
    "haroonabad": "ہارون آباد", "mailsi": "میلسی",
    # KPK, Azad Kashmir
    "haripur": "ہری پور", "kohat": "کوہاٹ", "bannu": "بنوں", "nowshera": "نوشہرہ",
    "charsadda": "چارسدہ", "swabi": "صوابی", "mingora": "مینگورہ", "muzaffarabad": "مظفرآباد",
    # Sindh, Balochistan
    "nawabshah": "نواب شاہ", "mirpur khas": "میرپور خاص", "khairpur": "خیرپور",
    "jacobabad": "جیکب آباد", "dadu": "دادو", "shikarpur": "شکارپور", "sanghar": "سانگھڑ",
    "thatta": "ٹھٹھہ", "gwadar": "گوادر",
}

# Video shape
FPS = 30
WIDTH, HEIGHT = 1080, 1920
VOICE = "ur-PK-AsadNeural"
VOICE_SPEED = 1.25           # final speed after the natural reading
LEAD, GAP, TAIL = 0.45, 0.26, 0.70
