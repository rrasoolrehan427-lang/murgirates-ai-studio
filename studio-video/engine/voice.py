"""Makes the voice. Microsoft's free Asad voice (edge-tts) by default; a robot voice
(espeak) as offline fallback for testing. Every line is cached by its text, so a line
that was spoken before is never generated twice."""
import hashlib
import json
import os
import subprocess
import wave

import numpy as np

from .config import VOICE, VOICE_SPEED, LEAD, GAP, TAIL

CACHE_DIR = "cache/voice"
SR = 24000


def _cache_path(text, engine):
    h = hashlib.sha1(f"{engine}|{VOICE}|{text}".encode()).hexdigest()[:20]
    return os.path.join(CACHE_DIR, h + ".mp3")


def _generate(text, path, engine):
    if engine == "edge":
        import asyncio
        import edge_tts
        asyncio.run(edge_tts.Communicate(text, VOICE).save(path))
    elif engine == "espeak":
        import ctypes
        import espeakng_loader
        lib = ctypes.CDLL(espeakng_loader.get_library_path())
        sr = lib.espeak_Initialize(1, 0, espeakng_loader.get_data_path().encode(), 0)
        chunks = []
        CB = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.c_void_p)
        def cb(wav, n, ev):
            if wav and n > 0:
                chunks.append(np.ctypeslib.as_array(wav, shape=(n,)).copy())
            return 0
        cb_c = CB(cb)
        lib.espeak_SetSynthCallback(cb_c)
        lib.espeak_SetVoiceByName(b"ur")
        lib.espeak_SetParameter(1, 150, 0)
        b = text.encode("utf-8")
        lib.espeak_Synth(b, len(b) + 1, 0, 0, 0, 1, None, None)
        lib.espeak_Synchronize()
        y = (np.concatenate(chunks) if chunks else np.zeros(2400, np.int16))
        tmp = path + ".wav"
        with wave.open(tmp, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
            w.writeframes(y.tobytes())
        os.replace(tmp, path)          # a .wav inside a .mp3 name; ffmpeg reads it by content
    else:
        raise SystemExit(f"unknown voice engine: {engine}")


def line_audio(text, engine):
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = _cache_path(text, engine)
    if not os.path.exists(path):
        _generate(text, path, engine)
    return path


def _load_fast_wav(mp3_path, work, speed=None):
    speed = speed or VOICE_SPEED
    out = os.path.join(work, hashlib.sha1(f"{mp3_path}|{speed}".encode()).hexdigest()[:12] + ".wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mp3_path,
                    "-af", f"atempo={speed}", "-ac", "1", "-ar", str(SR), out], check=True)
    w = wave.open(out)
    y = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    return y


def assemble(lines, work, engine="edge"):
    """Speaks every line, trims silence, joins with short gaps.
    Writes work/voice.wav and returns the timed lines."""
    os.makedirs(work, exist_ok=True)
    pieces, timed, t = [np.zeros(int(LEAD * SR), np.float32)], [], LEAD
    for i, line in enumerate(lines):
        y = _load_fast_wav(line_audio(line["text"], engine), work, line.get("speed"))
        k = SR // 100
        e = np.array([np.abs(y[j * k:(j + 1) * k]).max() for j in range(len(y) // k)])
        nz = np.where(e > 0.0015)[0]
        if len(nz) == 0:
            raise SystemExit(f"voice line came back silent: {line['text'][:40]}")
        y = y[max(0, nz[0] * k - int(0.07 * SR)): min(len(y), (nz[-1] + 1) * k + int(0.12 * SR))]
        timed.append(dict(name=line["name"], row=line["row"], start=t, end=t + len(y) / SR))
        pieces.append(y)
        t += len(y) / SR
        g = TAIL if i == len(lines) - 1 else GAP
        pieces.append(np.zeros(int(g * SR), np.float32))
        t += g
    y = np.concatenate(pieces)
    path = os.path.join(work, "voice.wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())
    json.dump(dict(sr=SR, duration=len(y) / SR, lines=timed), open(os.path.join(work, "voice.json"), "w"), ensure_ascii=False, indent=1)
    return timed, len(y) / SR, path
