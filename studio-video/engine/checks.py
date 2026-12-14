"""Checks the finished file before it is accepted: every spoken line must be audible
in the final video, the sound must match the voice track, and nothing may clip."""
import json
import os
import subprocess
import wave

import numpy as np


def verify(out_path, voice_wav, n_lines):
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                            "-of", "csv=p=0", out_path], capture_output=True, text=True)
    dur = float(probe.stdout.strip())
    a = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", out_path, "-vn", "-ac", "1", "-ar", "24000",
                        "-f", "s16le", "-"], capture_output=True).stdout
    yv = np.frombuffer(a, np.int16).astype(np.float32) / 32768
    w = wave.open(voice_wav)
    y0 = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    hop = 240
    env = lambda s: np.array([np.sqrt((s[i*hop:(i+1)*hop] ** 2).mean()) for i in range(len(s) // hop)])
    ea, eb = env(yv), env(y0)
    n = min(len(ea), len(eb)); ea, eb = ea[:n], eb[:n]
    corr = max(float(np.corrcoef(ea[max(0,l):n+min(0,l)], eb[max(0,-l):n-max(0,l)])[0, 1]) for l in range(-6, 7))
    # every line of the script must be audible inside its own time window
    tl = json.load(open(os.path.join(os.path.dirname(voice_wav), "voice.json")))
    voiced = ea[ea > 0.004]
    floor = max(0.004, 0.2 * float(np.median(voiced))) if len(voiced) else 0.004
    audible = 0
    for line in tl["lines"]:
        seg = ea[int(line["start"] * 100):int(line["end"] * 100)]
        if len(seg) and float(np.mean(seg > floor)) > 0.4:
            audible += 1
    clipped = int((np.abs(yv) > 0.999).sum())
    ok = corr > 0.9 and audible == n_lines and clipped == 0 and dur > 3
    print(f"check: duration {dur:.1f}s  sound-match {corr:.3f}  audible lines {audible}/{n_lines}  clipped {clipped}  -> {'PASS' if ok else 'FAIL'}")
    return ok
