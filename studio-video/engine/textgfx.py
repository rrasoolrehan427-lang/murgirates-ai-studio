"""Glowing board text drawn with code (no browser needed on GitHub)."""
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

FONT_PATH = "assets/fonts/FredokaOne-Regular.ttf"
AMBER = (77, 193, 255)      # BGR
AMBER_GLOW = (20, 140, 255)
GREEN = (138, 255, 125)
GREEN_GLOW = (70, 220, 40)
CREAM = (168, 233, 255)
CREAM_GLOW = (20, 160, 255)


def _text_rgba(text, size, bgr):
    font = ImageFont.truetype(FONT_PATH, size)
    pad = size
    box = font.getbbox(text)
    w, h = box[2] - box[0] + 2 * pad, box[3] - box[1] + 2 * pad
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(img).text((pad - box[0], pad - box[1]), text, font=font, fill=(bgr[2], bgr[1], bgr[0], 255))
    a = np.array(img)
    return cv2.cvtColor(a, cv2.COLOR_RGBA2BGRA), pad


def glow_text(text, size, bgr, glow_bgr):
    """Text with a soft light around it, premultiplied-looking BGRA uint8, tightly cropped."""
    t, pad = _text_rgba(text, size, bgr)
    alpha = t[..., 3].astype(np.float32) / 255.0
    g1 = cv2.GaussianBlur(alpha, (0, 0), size * 0.055)
    g2 = cv2.GaussianBlur(alpha, (0, 0), size * 0.16)
    glow = np.clip(g1 * 1.1 + g2 * 0.9, 0, 1)
    out_a = np.clip(glow * 0.85 + alpha, 0, 1)
    col = np.zeros(t.shape[:2] + (3,), np.float32)
    for c in range(3):
        col[..., c] = glow * 0.85 * glow_bgr[c]
        col[..., c] = col[..., c] * (1 - alpha) + alpha * t[..., c]
    out = np.dstack([np.clip(col, 0, 255), out_a * 255]).astype(np.uint8)
    ys, xs = np.where(out[..., 3] > 8)
    return out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def hstack_rgba(parts, gap):
    h = max(p.shape[0] for p in parts)
    w = sum(p.shape[1] for p in parts) + gap * (len(parts) - 1)
    out = np.zeros((h, w, 4), np.uint8)
    x = 0
    for p in parts:
        y = (h - p.shape[0]) // 2
        out[y:y + p.shape[0], x:x + p.shape[1]] = p
        x += p.shape[1] + gap
    return out


def entry_image(entry):
    if entry["kind"] == "title":
        return glow_text(entry["text"], 72, CREAM, CREAM_GLOW)
    name = glow_text(entry["name"], 76, AMBER, AMBER_GLOW)
    value = glow_text(entry["value"], 76, GREEN, GREEN_GLOW)
    return hstack_rgba([name, value], 34)
