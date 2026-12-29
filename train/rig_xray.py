"""Skeleton over skin, front and side, coloured by the bone that owns each vertex: python rig_xray.py OUT.png a.glb b.glb ..."""
import sys, colorsys
import numpy as np
from PIL import Image, ImageDraw
from bodygen import bind_pose
PAR = dict(Spine02="Hips", Spine01="Spine02", Spine="Spine01", neck="Spine", Head="neck", head_end="Head", neck2="Spine", Head2="neck2", head2_end="Head2")
for S in ("Left", "Right"):
    PAR.update({f"{S}Shoulder": "Spine", f"{S}Arm": f"{S}Shoulder", f"{S}ForeArm": f"{S}Arm", f"{S}Hand": f"{S}ForeArm", f"{S}UpLeg": "Hips", f"{S}Leg": f"{S}UpLeg", f"{S}Foot": f"{S}Leg", f"{S}ToeBase": f"{S}Foot"})
C = {n: tuple(int(255 * c) for c in colorsys.hsv_to_rgb((i * .381) % 1, .75, .95)) for i, n in enumerate(PAR)}
W, H = 420, 420; fs = sys.argv[2:]; cols = 4; rows = -(-len(fs) // cols)
im = Image.new("RGB", (cols * (W + 160), rows * H), (20, 20, 24)); q = ImageDraw.Draw(im)
for k, f in enumerate(fs):
    B, V, dom, vol = bind_pose(f); lo, hi = V.min(0), V.max(0); s = 0.9 * min(W / (hi[1] - lo[1]), H / (hi[2] - lo[2]))
    ox, oy = k % cols * (W + 160), k // cols * H
    for ax, cx in ((1, ox + W / 2), (0, ox + W + 80)):
        sg = 1; mid = (lo[ax] + hi[ax]) / 2
        P = lambda p: (cx + sg * (p[ax] - mid) * s, oy + H - 8 - (p[2] - lo[2]) * s)
        for v, d in zip(V[::3], dom[::3]): q.point(P(v), fill=C.get(d, (120, 120, 120)))
        for a, b in PAR.items():
            if a in B and b in B: q.line([P(B[b]), P(B[a])], fill="white", width=2)
        for a in B: x, y = P(B[a]); q.ellipse((x - 3, y - 3, x + 3, y + 3), outline="white", fill="red")
    q.text((ox + 5, oy + 4), f"{f.split('/')[-1].replace('.glb','')} h {hi[2]-lo[2]:.2f} m  {len(B)} joints  {len(V)} verts", fill="white")
im.save(sys.argv[1])
