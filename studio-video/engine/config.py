"""What each rate category looks and sounds like. Add a category by adding one block here."""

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

# How city names are spoken. A city not in this list is spoken as written.
CITY_UR = {
    "rawalpindi": "راولپنڈی", "islamabad": "اسلام آباد", "lahore": "لاہور", "karachi": "کراچی",
    "multan": "ملتان", "peshawar": "پشاور", "faisalabad": "فیصل آباد", "sialkot": "سیالکوٹ",
    "gujranwala": "گوجرانوالہ", "sargodha": "سرگودھا", "hyderabad": "حیدرآباد", "quetta": "کوئٹہ",
    "bahawalpur": "بہاولپور", "sahiwal": "ساہیوال", "okara": "اوکاڑہ", "jhang": "جھنگ",
    "gujrat": "گجرات", "jhelum": "جہلم", "attock": "اٹک", "chakwal": "چکوال", "mianwali": "میانوالی",
    "murree": "مری", "talagang": "تلہ گنگ", "abbottabad": "ایبٹ آباد", "mardan": "مردان",
    "dera ismail khan": "ڈیرہ اسماعیل خان", "rahim yar khan": "رحیم یار خان", "kasur": "قصور",
    "sheikhupura": "شیخوپورہ", "vehari": "وہاڑی", "khanewal": "خانیوال", "larkana": "لاڑکانہ",
    "sukkur": "سکھر", "mirpur": "میرپور", "swat": "سوات", "mansehra": "مانسہرہ",
}

# Video shape
FPS = 30
WIDTH, HEIGHT = 1080, 1920
VOICE = "ur-PK-AsadNeural"
VOICE_SPEED = 1.25           # final speed after the natural reading
LEAD, GAP, TAIL = 0.45, 0.26, 0.70
