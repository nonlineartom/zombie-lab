"""Adds a millimetre ruler to a picture from face_grid.py: python face_axes.py DIR NAME [x0,x1,y0,y1 mm] -> NAME_grid.png. Optional marks from web/src/gaze.ts style lists via --fit JSON."""
import json, sys
from PIL import Image, ImageDraw
d, n = sys.argv[1:3]; j = json.load(open(f"{d}/{n}.json")); im = Image.open(f"{d}/{n}.png").convert("RGB"); S = im.width; k = j["mm_per_px"]
px = lambda x, y: (S / 2 + (x - j["cx"]) / k, S / 2 - (y - j["cy"]) / k)
box = [float(v) for v in sys.argv[3].split(",")] if len(sys.argv) > 3 and not sys.argv[3].startswith("--") else [j["cx"] - S / 2 * k, j["cx"] + S / 2 * k, j["cy"] - S / 2 * k, j["cy"] + S / 2 * k]
(a, b), (c, e) = px(box[0], box[3]), px(box[1], box[2]); W = 1200; f = W / (c - a); im = im.crop((int(a), int(b), int(c), int(e))).resize((W, int((e - b) * f)), 3); q = ImageDraw.Draw(im)
P = lambda x, y: ((px(x, y)[0] - a) * f, (px(x, y)[1] - b) * f)
if "--fit" in sys.argv:
    F = json.loads(sys.argv[sys.argv.index("--fit") + 1]); u = F.get("unit", 1)
    for cx, cy, w, h, t in (F["right"], F["left"]):
        top = [P(u * (cx + i / 20 * w), u * (cy + i / 20 * t + 1.45 * h * (1 - (i / 20) ** 2) ** .72)) for i in range(-20, 21)]
        bot = [P(u * (cx + i / 20 * w), u * (cy + i / 20 * t - 1.26 * h * (1 - (i / 20) ** 2) ** .72)) for i in range(-20, 21)]
        q.line(top, fill=(0, 255, 0), width=2); q.line(bot, fill=(0, 255, 0), width=2)
step = next(s for s in (1, 2, 5, 10, 20, 50) if (box[1] - box[0]) / s <= 26)
for ax in (0, 1):
    v = -(-box[2 * ax] // step) * step
    while v <= box[2 * ax + 1]:
        p0, p1 = (P(v, box[2]), P(v, box[3])) if ax == 0 else (P(box[0], v), P(box[1], v))
        if "--fit" not in sys.argv: q.line([p0, p1], fill=(255, 255, 0) if round(v / step) % 5 == 0 else (90, 160, 255), width=1)
        q.text((p1[0] + 2, 2) if ax == 0 else (2, p0[1] - 11), f"{v:g}", fill=(255, 60, 60)); v += step
im.save(f"{d}/{n}_grid.png")
