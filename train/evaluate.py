"""Unassisted native evaluation of a checkpoint, with optional video.

  uv run python evaluate.py runs/walk_a/latest --trials 20 --video ../evidence/walk_a.mp4
Scenario P1 (stationary player, 6 m, random bearing incl. behind): reach contact within 12 s.
Held-out seeds (>= 10_000); training uses seeds below that. No pushes, no assistance, full strength.
"""
import argparse
import json

import mujoco
import numpy as np

from zlab.actor import Actor
from zlab.core import Lab

ap = argparse.ArgumentParser()
ap.add_argument("checkpoint")
ap.add_argument("--trials", type=int, default=20)
ap.add_argument("--speed", type=float, default=1.0)
ap.add_argument("--seconds", type=float, default=12.0)
ap.add_argument("--video", default=None)
ap.add_argument("--json", default=None)
args = ap.parse_args()

actor = Actor(args.checkpoint)
lab = Lab()
m, d = lab.model, lab.data
head = m.site("head_ref").id
renderer = cam = None
frames = []
if args.video:
    renderer = mujoco.Renderer(m, 480, 640)
    cam = mujoco.MjvCamera()
    cam.distance, cam.elevation, cam.azimuth = 5.0, -14, 120

rows = []
for trial in range(args.trials):
    rng = np.random.default_rng(10_000 + trial)
    mujoco.mj_resetData(m, d)
    yaw = rng.uniform(-np.pi, np.pi)
    bearing = rng.uniform(-np.pi, np.pi)  # player direction relative to world, independent of facing
    d.qpos[lab.root_q + 3 : lab.root_q + 7] = [np.cos(yaw / 2), 0, 0, np.sin(yaw / 2)]
    d.qpos[lab.px_q], d.qpos[lab.py_q] = 6 * np.cos(bearing), 6 * np.sin(bearing)
    lab.prev_action[:] = 0
    mujoco.mj_forward(m, d)
    reached, fell, min_head, path = None, False, 9.0, 0.0
    start = lab.pelvis_pos()[:2].copy()
    n = int(args.seconds / lab.spec["control_dt"])
    for t in range(n):
        lab.set_action(actor(lab.observe(args.speed)))
        lab.step_control()
        pel = lab.pelvis_pos()
        dist = float(np.hypot(*(lab.player_xy() - pel[:2])))
        hz = float(d.site_xpos[head][2])
        min_head = min(min_head, hz)
        if hz < 0.8:
            fell = True
        if reached is None and dist < 0.75:
            reached = (t + 1) * lab.spec["control_dt"]
        if renderer and trial < 4 and t % 2 == 0:
            cam.lookat[:] = [pel[0], pel[1], 0.9]
            renderer.update_scene(d, cam)
            frames.append(renderer.render().copy())
    own_progress = 6.0 - float(np.hypot(*(lab.player_xy() - lab.pelvis_pos()[:2])))
    rows.append(dict(trial=trial, facing_offset_deg=float(np.degrees((bearing - yaw + np.pi) % (2 * np.pi) - np.pi)), reached_s=reached, fell=fell, min_head=round(min_head, 2), progress_m=round(own_progress, 2)))

ok = [r for r in rows if r["reached_s"] is not None]
summary = dict(
    checkpoint=args.checkpoint, train_steps=actor.steps, trials=len(rows), reached=len(ok), fell=sum(r["fell"] for r in rows),
    median_reach_s=float(np.median([r["reached_s"] for r in ok])) if ok else None,
    mean_progress_m=float(np.mean([r["progress_m"] for r in rows])),
    mean_speed_mps=float(np.mean([5.25 / r["reached_s"] for r in ok])) if ok else None,
)
print(json.dumps(summary))
for r in rows:
    print(r)
if args.json:
    open(args.json, "w").write(json.dumps(dict(summary=summary, rows=rows), indent=1))
if args.video:
    import imageio.v2 as imageio

    imageio.mimsave(args.video, frames, fps=25, quality=7)
    print("wrote", args.video, len(frames), "frames")
