"""Film a controller with the real textured zombie: side view above, three-quarter front view below. Native physics, real time.

  uv run python clip.py BUNDLE [--body NAME] [--seconds 12] [--start 4.0] [--out ../evidence/clips/x.mp4] [--limbs 1,1,1,1 --neck .3 --lean .3 --reach .7 --vigour .35 --speed .8] [--fallen up|down]
"""
import json
import argparse
from pathlib import Path

import imageio.v2 as imageio
import mujoco
import numpy as np

from sheet import Stage
from zlab.core import ROOT
from zlab.bundle import BundleActor, body_file, set_context

ap = argparse.ArgumentParser()
ap.add_argument("bundle"); ap.add_argument("--body"); ap.add_argument("--seconds", type=float, default=12); ap.add_argument("--start", type=float, default=4.0, help="distance to the player, m")
ap.add_argument("--out"); ap.add_argument("--limbs"); ap.add_argument("--plain", action="store_true", help="the controller's defaults instead of the zombie's own character"); ap.add_argument("--seed", type=int, default=1); ap.add_argument("--fallen", choices=["up", "down"])
for k, v in (("neck", None), ("lean", None), ("reach", None), ("vigour", None), ("speed", None)):
    ap.add_argument(f"--{k}", type=float, default=v)
ap.add_argument("--fps", type=int, default=25)
a = ap.parse_args()
actor = BundleActor(a.bundle)
body = a.body or actor.bodies[0]
lab = actor.lab(body)
own = {} if a.plain else json.loads((ROOT / "model" / "characters.json").read_text()).get(body, {})  # as the page plays it, unless told otherwise
pick = lambda k, d: getattr(a, k) if getattr(a, k) is not None else own.get(k, d)
tone = actor.b.get("tone")
set_context(lab, [float(x) for x in a.limbs.split(",")] if a.limbs else [own.get(k, 1) for k in ("l_arm", "r_arm", "l_leg", "r_leg")], pick("lean", .3), pick("reach", .7), pick("vigour", .35), pick("neck", .3), own.get("spine", 1) if tone else 1, own.get("slack", 0) if tone else 0, own.get("side", 0) if tone else 0)
lab.stir_after = float(own.get("stir", 0)) if tone else 0.0
m, d = lab.model, lab.data
rng = np.random.default_rng(a.seed)
if m.nkey and not a.fallen:
    mujoco.mj_resetDataKeyframe(m, d, 0)
if a.fallen:
    d.qpos[lab.root_q + 2] = 0.4; d.qpos[lab.root_q + 3 : lab.root_q + 7] = [0.7071, 0, -0.7071 if a.fallen == "up" else 0.7071, 0]
    d.qpos[lab.jq] = np.clip(rng.normal(0.2, 0.25, lab.n_act), lab.lo, lab.hi)
d.qpos[lab.px_q] = a.start
mujoco.mj_forward(m, d)
twitch = np.random.default_rng(11)
if a.fallen:  # let it settle limp first
    full = lab.limit.copy(); lab.limit = full * 0.05; lab.set_action(np.zeros(lab.n_act))
    for _ in range(60): lab.step_control((0, 0), 320)
    lab.limit = full
lab.prev_action[:] = np.clip(d.qpos[lab.jq] / lab.scale, -1, 1)
speed = a.speed if a.speed is not None else own.get("speed", actor.speed)
poses, every = [], round(50 / a.fps)
for t in range(int(a.seconds * 50)):
    lab.set_action(lab.stir(actor(lab.observe(speed)), twitch))
    lab.step_control((0, 0), 320)
    if t % every == 0:
        poses.append(d.qpos.copy())
low = not lab.has_limb[2] and not lab.has_limb[3]
stage = Stage(body_file(body), 960, 432)
out = Path(a.out or f"../evidence/clips/{a.bundle}.mp4"); out.parent.mkdir(parents=True, exist_ok=True)
w = imageio.get_writer(out, fps=a.fps, codec="libx264", quality=8, macro_block_size=8)
look = None
h = 0.22 if low else 0.5 * float(m.qpos0[lab.root_q + 2]) + 0.35
for q in poses:
    p = np.array([q[lab.root_q] + (0.2 if low else 0), q[lab.root_q + 1], h])
    look = p if look is None else look + (p - look) * 0.12  # smooth camera
    dist = 2.0 if low else 4.2
    side = stage.shot(q, look, 90, -10, dist)[0]
    front = stage.shot(q, look, 205, -14, dist)[0]
    w.append_data(np.concatenate([side, front], 0))
w.close()
print(f"wrote {out}: {len(poses) / a.fps:.0f} s, moved {np.hypot(*(poses[-1][lab.root_q:lab.root_q+2] - poses[0][lab.root_q:lab.root_q+2])):.2f} m, speed asked {speed:.2f} m/s")
