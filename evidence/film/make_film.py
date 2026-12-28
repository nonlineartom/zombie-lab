"""Cuts the one-minute film from takes/ (made by web/tests/live/shots.mjs on the real page): ../../train/.venv/bin/python make_film.py
Real footage at real speed with the page's own sound; the only additions are captions, fades and a low synthesised drone."""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = Path(__file__).parent; T = HERE / "takes"; W = HERE / "work"; W.mkdir(exist_ok=True)
FPS, SZ, SR = 30, (1920, 1080), 48000
F = "/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf"
CUT = json.loads((HERE / "cut.json").read_text())  # [{take, in, len, text, zoom, gain}], take null: black
def sh(*a): subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, a)], check=True)
def caption(text, path, big=False):
    im = Image.new("RGBA", SZ, (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    lines = text.split("\n"); sizes = [150 if big and i == 0 else (76 if big else 100) for i in range(len(lines))]; fonts = [ImageFont.truetype(F, s) for s in sizes]
    heights = [int(s * 1.25) for s in sizes]; y = (SZ[1] - sum(heights)) // 2 if big else SZ[1] - 80 - sum(heights)
    if not big:
        g = Image.new("L", (1, SZ[1]), 0)
        for k in range(SZ[1]): g.putpixel((0, k), int(150 * max(0, (k - SZ[1] * 0.68) / (SZ[1] * 0.32)) ** 1.3))
        im.paste(Image.new("RGBA", SZ, (0, 0, 0, 255)), (0, 0), g.resize(SZ)); d = ImageDraw.Draw(im)
    for l, f, h in zip(lines, fonts, heights):
        w = d.textlength(l, font=f); d.text(((SZ[0] - w) / 2, y), l, font=f, fill=(236, 232, 222, 255)); y += h
    im.save(path)
parts = []
for i, c in enumerate(CUT):
    n, out = c["len"], W / f"{i:02d}.mp4"; vf = []; inp = []
    if c.get("take"):
        inp = ["-ss", c["in"], "-t", n, "-i", T / f"{c['take']}.mp4"]; z = c.get("zoom", 1)
        base = f"[0:v]fps={FPS},scale={int(SZ[0]*z)//2*2}:{int(SZ[1]*z)//2*2}:force_original_aspect_ratio=increase,crop={SZ[0]}:{SZ[1]}:(iw-ow)/2:(ih-oh)*{c.get('high', 0.5)},setsar=1"
        audio = f"[0:a]aresample={SR},volume={c.get('gain', 1.0)},afade=t=in:d=0.06,afade=t=out:st={n-0.12}:d=0.12,apad,atrim=0:{n}[a]"
    else:
        inp = ["-f", "lavfi", "-t", n, "-i", f"color=black:s={SZ[0]}x{SZ[1]}:r={FPS}", "-f", "lavfi", "-t", n, "-i", f"anullsrc=r={SR}:cl=stereo"]
        base = "[0:v]setsar=1"; audio = f"[1:a]atrim=0:{n}[a]"
    if c.get("text"):
        png = W / f"{i:02d}.png"; caption(c["text"], png, c.get("big", False)); k = 1 if c.get("take") else 2
        a0, a1 = c.get("text_in", 0.5), c.get("text_out", n - 0.5)
        fc = f"{base}[b];[{k}:v]format=rgba,fade=t=in:st={a0}:d=0.35:alpha=1,fade=t=out:st={a1}:d=0.35:alpha=1[t];[b][t]overlay=0:0[v0]"; inp += ["-loop", 1, "-t", n, "-i", png]
    else: fc = f"{base}[v0]"
    fades = ",".join(x for x in (f"fade=t=in:d={c['fade_in']}" if c.get("fade_in") else "", f"fade=t=out:st={n-c['fade_out']}:d={c['fade_out']}" if c.get("fade_out") else "") if x) or "null"
    sh(*inp, "-filter_complex", f"{fc};[v0]{fades},format=yuv420p[v];{audio}", "-map", "[v]", "-map", "[a]", "-t", n, "-r", FPS, "-c:v", "libx264", "-crf", 16, "-preset", "fast", "-c:a", "pcm_s16le", out.with_suffix(".mov"))
    parts.append(out.with_suffix(".mov"))
(W / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in parts)); total = sum(c["len"] for c in CUT); print("length", total)
# the drone: three detuned low tones and breathing noise, swelling toward the end; a soft thud on the cuts marked "hit"
t = np.arange(int(total * SR)) / SR; rng = np.random.default_rng(1)
swell = 0.35 + 0.65 * (t / total) ** 1.5; breath = 0.5 + 0.5 * np.sin(2 * np.pi * t / 7.5 - 1.5)
n = np.cumsum(rng.standard_normal(len(t))); n = n - np.convolve(n, np.ones(2400) / 2400, "same"); n /= np.abs(n).max()
x = (0.5 * np.sin(2 * np.pi * 41 * t) + 0.35 * np.sin(2 * np.pi * 41.35 * t + 1) + 0.22 * np.sin(2 * np.pi * 61.7 * t) * breath + 0.5 * n * breath) * swell
at = 0.0
for c in CUT:
    if c.get("hit"):
        k = t >= at; u = t[k] - at; x[k] += 1.6 * np.exp(-u / 0.45) * np.sin(2 * np.pi * (52 * u - 14 * u * np.minimum(u, 0.6)))
    at += c["len"]
x *= np.minimum(1, t / 1.5) * np.minimum(1, (total - t) / 1.2); x = np.tanh(x * 0.9); (W / "drone.raw").write_bytes((np.stack([x, x], 1) * 0.30 * 32767).astype("<i2").tobytes())
sh("-f", "concat", "-safe", 0, "-i", W / "list.txt", "-f", "s16le", "-ar", SR, "-ac", 2, "-i", W / "drone.raw", "-filter_complex", "[0:a]volume=1.5[s];[s][1:a]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.84,loudnorm=I=-18:TP=-2:LRA=14[a]", "-map", "0:v", "-map", "[a]",
   "-c:v", "libx264", "-crf", 18, "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", SR, "-movflags", "+faststart", HERE / "zombie_lab_film_1080p.mp4")
sh("-i", HERE / "zombie_lab_film_1080p.mp4", "-vf", "scale=960:-2", "-c:v", "libx264", "-profile:v", "main", "-crf", 28, "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "112k", "-movflags", "+faststart", HERE / "zombie_lab_film_phone.mp4")
