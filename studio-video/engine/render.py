"""Puts the whole scene together and writes the MP4."""
import json
import math
import os
import subprocess

import cv2
import numpy as np

from .config import FPS, WIDTH as W, HEIGHT as H
from .textgfx import entry_image, glow_text
from . import puppet

CX, CY, S0 = 520, 1846, 0.80            # where the chicken stands and how big it is


def _over(dst, im):
    a = im[..., 3:4].astype(np.float32) / 255.0
    dst[:] = (im[..., :3].astype(np.float32) * a + dst.astype(np.float32) * (1 - a) + 0.5).astype(np.uint8)


def _ease(u):
    u = min(max(u, 0.0), 1.0)
    return u * u * (3 - 2 * u)


def _rgba(p):
    return cv2.imread(p, cv2.IMREAD_UNCHANGED)


def _pill(text, size, fg, bg):
    """A small rounded label, drawn with code."""
    from PIL import Image, ImageDraw, ImageFont
    font = ImageFont.truetype("assets/fonts/FredokaOne-Regular.ttf", size)
    box = font.getbbox(text)
    tw, th = box[2] - box[0], box[3] - box[1]
    w, h = tw + 44, th + 26
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=h // 2, fill=(bg[2], bg[1], bg[0], 235))
    d.text((22 - box[0], 13 - box[1]), text, font=font, fill=(fg[2], fg[1], fg[0], 255))
    return cv2.cvtColor(np.array(img), cv2.COLOR_RGBA2BGRA)


def _verified_banner(date_str, width=1044):
    """A low one-row strip under the chicken's feet, built from the user's banner design:
    [tick + Verified Rates] [calendar + the rate date] [from MurgiRate.pk]."""
    from PIL import Image, ImageDraw, ImageFont
    img = _rgba("assets/boards/verified.png")
    rib = img[0:272, 130:1470].copy()                 # the red Verified Rates ribbon band
    bar = img[306:535, 103:1497].copy()               # the blue date bar
    b, g, r = bar[..., 0].astype(int), bar[..., 1].astype(int), bar[..., 2].astype(int)
    red = (r > 135) & (g < 85) & (b < 85)             # ribbon fringes caught in the crop
    cal = np.zeros(red.shape, bool)
    cal[:, 40:280] = True                             # but the calendar icon keeps its red
    bar[..., 3][red & ~cal] = 0
    bar = bar[:, np.r_[0:470, 790:bar.shape[1]]]      # shorten the plain blue middle
    pill = img[533:710, 146:1452].copy()              # the yellow MurgiRate.pk pill

    pil = Image.fromarray(cv2.cvtColor(bar, cv2.COLOR_BGRA2RGBA))
    d = ImageDraw.Draw(pil)
    font = ImageFont.truetype("assets/fonts/FredokaOne-Regular.ttf", 112)
    x0, x1 = 300, bar.shape[1] - 70
    w = d.textlength(date_str, font=font)
    d.text((x0 + (x1 - x0 - w) / 2, 112), date_str, font=font, fill=(255, 214, 40, 255),
           anchor="lm", stroke_width=5, stroke_fill=(10, 16, 70, 255))
    bar = cv2.cvtColor(np.array(pil), cv2.COLOR_RGBA2BGRA)

    pieces, gap = [rib, bar, pill], 26
    hh = max(p.shape[0] for p in pieces)
    ww = sum(p.shape[1] for p in pieces) + gap * 2
    strip = np.zeros((hh, ww, 4), np.uint8)
    x = 0
    for p in pieces:
        y = (hh - p.shape[0]) // 2
        strip[y:y + p.shape[0], x:x + p.shape[1]] = p
        x += p.shape[1] + gap
    return cv2.resize(strip, (width, int(hh * width / ww)), interpolation=cv2.INTER_AREA)


def render(category, cat_cfg, timed, duration, entries, voice_wav, out_path, work, sample, date_str):
    N = int(math.ceil(duration * FPS))
    # ----- voice-driven movement -----
    import wave
    wv = wave.open(voice_wav)
    sr = wv.getframerate()
    y = np.frombuffer(wv.readframes(wv.getnframes()), np.int16).astype(np.float32) / 32768
    def env_at(t, half=0.02):
        a, b = int(max(0, (t - half) * sr)), int(min(len(y), (t + half) * sr))
        return float(np.sqrt(np.mean(y[a:b] ** 2))) if b > a else 0.0
    raw = np.array([env_at(f / FPS + 1.0 / FPS) for f in range(N)])
    ref = np.percentile(raw[raw > 0.01], 90)
    e = raw / max(ref, 1e-6)
    state, hold, mouth = 0, 9, []
    for f in range(N):
        v = e[f]
        if state == 0:   tgt = 0 if v < 0.20 else (2 if v >= 0.66 else 1)
        elif state == 1: tgt = 0 if v < 0.14 else (2 if v >= 0.66 else 1)
        else:            tgt = 2 if v >= 0.52 else (0 if v < 0.14 else 1)
        two = abs(tgt - state) == 2
        if two: tgt = 1
        if tgt != state and hold >= 2:
            state, hold = tgt, (1 if two else 0)
        hold += 1
        mouth.append(state)
    mouth = np.array(mouth)
    es = np.zeros(N); acc = 0.0
    for f in range(N):
        acc += (min(e[f], 1.2) / 1.2 - acc) * (1 - math.exp(-1 / FPS / 0.10)); es[f] = acc
    rng = np.random.default_rng(7)
    eyes = np.zeros(N)
    t = 1.2
    while t < duration - 0.8:
        f0 = int(t * FPS)
        for k, v in enumerate((0.5, 1.0, 1.0, 0.5)):
            if f0 + k < N: eyes[f0 + k] = v
        t += rng.uniform(2.3, 3.6)
    rows = [l for l in timed if l["row"]]
    def hop(t):
        s = 0.0
        for l in rows:
            d = t - l["start"]
            if d > 0: s += (d / 0.09) * math.exp(1 - d / 0.09)
        return s

    # ----- the chicken -----
    stack, (AX0, AY0) = puppet.build()
    sh0, sw0 = stack.shape[2:4]
    sw, sh = int(round(sw0 * S0)), int(round(sh0 * S0))
    V = [[np.clip(cv2.resize(stack[m, k].astype(np.float32), (sw, sh), interpolation=cv2.INTER_AREA) * 255 + 0.5, 0, 255).astype(np.uint8)
          for k in range(2)] for m in range(3)]
    AX, AY = AX0 * S0, AY0 * S0
    WX, WY = max(CX - int(AX) - 90, 0), max(CY - int(AY) - 90, 0)
    WW, WH = min(sw + 180, W - WX), min(sh + 150, H - WY)

    # ----- the stage -----
    bg = cv2.imread(f"assets/backgrounds/{cat_cfg['background']}.jpg")
    bg = cv2.resize(bg, (W, H), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    sh_m = np.zeros((H, W), np.float32)
    cv2.ellipse(sh_m, (CX, CY + 2), (250, 34), 0, 0, 360, 1.0, -1)
    sh_m = cv2.GaussianBlur(sh_m, (0, 0), 20) * 0.5
    bg *= (1 - sh_m)[..., None]
    base = np.clip(bg, 0, 255).astype(np.uint8)
    led = _rgba("assets/boards/led.png")
    s = 1020 / led.shape[1]
    led = cv2.resize(led, (1020, int(led.shape[0] * s)), interpolation=cv2.INTER_AREA)
    LX, LY = 30, 386
    IN_X0, IN_X1 = LX + int(90 * s), LX + int(1510 * s)
    IN_YC = LY + int(s * (75 + 345) / 2)
    _over(base[LY:LY + led.shape[0], LX:LX + 1020], led)
    medal = cv2.resize(_rgba("assets/boards/logo.png"), (350, 350), interpolation=cv2.INTER_AREA)
    MX = (W - 350) // 2
    badge = _rgba(f"assets/badges/{cat_cfg['badge']}.png")
    badge = cv2.resize(badge, (250, int(badge.shape[0] * 250 / badge.shape[1])), interpolation=cv2.INTER_AREA)
    _over(base[700:700 + badge.shape[0], 46:46 + badge.shape[1]], badge)
    imgs = []
    maxh = int(s * 250)   # the board's inner height; Urdu letters can be tall
    for en in entries:
        img = entry_image(en)
        maxw = IN_X1 - IN_X0 - 60
        if img.shape[1] > maxw:
            img = cv2.resize(img, (maxw, int(img.shape[0] * maxw / img.shape[1])), interpolation=cv2.INTER_AREA)
        if img.shape[0] > maxh:
            img = cv2.resize(img, (int(img.shape[1] * maxh / img.shape[0]), maxh), interpolation=cv2.INTER_AREA)
        imgs.append(img)
    if cat_cfg.get("part"):
        # "PART 1 OF 2" in the top right corner, drawn once on the background
        part = _pill(cat_cfg["part"], 38, (255, 255, 255), (20, 110, 30))
        px, py = W - 28 - part.shape[1], 40
        _over(base[py:py + part.shape[0], px:px + part.shape[1]], part)
    TK_T = [l["start"] for l in timed]
    if sample:
        tag = _pill("SAMPLE RATES - TEST VIDEO", 32, (255, 255, 255), (30, 38, 215))
        foot = _pill("sample numbers for testing - not today's real rates", 24, (235, 235, 235), (8, 18, 30))
        banner = None
    else:
        tag = None
        foot = None
        banner = _verified_banner(date_str)

    def frame_at(f):
        t = f / FPS
        frame = base.copy()
        SLIDE = 0.30
        for i, img in enumerate(imgs):
            a = TK_T[i] - 0.35
            b = (TK_T[i + 1] - 0.35) if i + 1 < len(TK_T) else duration
            if not (a <= t <= b): continue
            ew, eh = img.shape[1], img.shape[0]
            cx = IN_X0 + (IN_X1 - IN_X0 - ew) // 2
            if t < a + SLIDE:   x = int(cx + (1 - _ease((t - a) / SLIDE)) * (IN_X1 - cx + 20))
            elif t > b - SLIDE: x = int(cx - _ease((t - (b - SLIDE)) / SLIDE) * (cx - IN_X0 + ew + 20))
            else:               x = cx
            y0 = IN_YC - eh // 2
            x0, x1 = max(IN_X0, x), min(IN_X1, x + ew)
            if x1 <= x0: continue
            sl = img[:, x0 - x:x1 - x].astype(np.float32).copy()
            xs = np.arange(x0, x1)
            fade = np.clip((xs - IN_X0) / 26.0, 0, 1) * np.clip((IN_X1 - xs) / 26.0, 0, 1)
            sl[..., 3] *= fade[None, :]
            _over(frame[y0:y0 + eh, x0:x1], np.clip(sl + 0.5, 0, 255).astype(np.uint8))
        my = int(4 * math.sin(2 * math.pi * 0.4 * t))
        _over(frame[28 + my:28 + my + 350, MX:MX + 350], medal)
        m, te = int(mouth[f]), float(eyes[f])
        spr = V[m][0] if te <= 0 else (V[m][1] if te >= 1 else cv2.addWeighted(V[m][0], 1 - te, V[m][1], te, 0))
        sy = 1 + 0.004 * math.sin(2 * math.pi * 0.45 * t) + 0.009 * es[f] + 0.014 * hop(t)
        sx = 1 - 0.35 * (sy - 1)
        th = math.radians(0.9 * math.sin(2 * math.pi * 0.5 * t + 0.6) + 0.5 * es[f])
        c2, s2 = math.cos(th), math.sin(th)
        A = np.array([[c2 * sx, -s2 * sy], [s2 * sx, c2 * sy]])
        b2 = np.array([CX, CY]) - A @ np.array([AX, AY]) - np.array([WX, WY])
        fg = cv2.warpAffine(spr, np.hstack([A, b2[:, None]]), (WW, WH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        a2 = fg[..., 3]
        col = cv2.min(fg[..., :3], cv2.merge([a2, a2, a2]))
        dst = frame[WY:WY + WH, WX:WX + WW]
        cv2.add(cv2.multiply(dst, cv2.merge([255 - a2] * 3), scale=1 / 255.0), col, dst=dst)
        if tag is not None:
            _over(frame[20:20 + tag.shape[0], (W - tag.shape[1]) // 2:(W + tag.shape[1]) // 2], tag)
        if foot is not None:
            _over(frame[H - 26 - foot.shape[0]:H - 26, (W - foot.shape[1]) // 2:(W + foot.shape[1]) // 2], foot)
        if banner is not None:
            _over(frame[H - 20 - banner.shape[0]:H - 20, (W - banner.shape[1]) // 2:(W + banner.shape[1]) // 2], banner)
        return frame

    raw_path = os.path.join(work, "raw.mp4")
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
                           "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                           "-g", str(FPS * 2), "-keyint_min", str(FPS * 2), "-sc_threshold", "0", raw_path],
                          stdin=subprocess.PIPE)
    for f in range(N):
        ff.stdin.write(frame_at(f).tobytes())
    ff.stdin.close()
    ff.wait()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw_path, "-i", voice_wav,
                    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
                    "-af", "pan=stereo|c0=c0|c1=c0,volume=7dB,alimiter=limit=0.89:level=false",
                    "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out_path], check=True)
    json.dump(dict(fps=FPS, frames=N, duration=duration), open(os.path.join(work, "render.json"), "w"))
    return out_path
