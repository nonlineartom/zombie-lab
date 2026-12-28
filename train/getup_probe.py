"""Probe a checkpoint on fallen starts: head-height statistics and an optional video.

  uv run python getup_probe.py runs/getup_b/latest --strength 2.0 --video ../evidence/getup_probe.mp4
"""
import argparse

import mujoco
import numpy as np

from zlab.actor import Actor
from zlab.env import ZombieEnv

ap = argparse.ArgumentParser()
ap.add_argument("checkpoint")
ap.add_argument("--strength", type=float, default=1.0)
ap.add_argument("--episodes", type=int, default=20)
ap.add_argument("--video", default=None)
ap.add_argument("--body", default=None)
ap.add_argument("--stage", default="getup")
args = ap.parse_args()
actor = Actor(args.checkpoint)
env = ZombieEnv(args.stage, seed=31337, strength=args.strength, body=args.body)
lab = env.lab
frames, renderer = [], None
if args.video:
    renderer = mujoco.Renderer(lab.model, 480, 640)
    cam = mujoco.MjvCamera()
    cam.distance, cam.elevation, cam.azimuth = 4.0, -15, 110
rows = []
for ep in range(args.episodes):
    obs, _ = env.reset()
    heads, ret = [], 0.0
    for t in range(env.max_steps):
        obs, r, term, trunc, info = env.step(actor(obs))
        ret += r
        heads.append(float(lab.data.site_xpos[env.head_site][2]))
        if renderer and ep < 3 and t % 2 == 0:
            cam.lookat[:] = [*lab.pelvis_pos()[:2], 0.6]
            renderer.update_scene(lab.data, cam)
            frames.append(renderer.render().copy())
    rows.append((max(heads), float(np.mean(heads[-100:])), ret, info["zstats"]["end_up"]))
r = np.array(rows)
print(f"steps {actor.steps/1e6:.1f}M strength {args.strength}: max head mean {r[:,0].mean():.2f}  final-2s head mean {r[:,1].mean():.2f}  return {r[:,2].mean():.0f}  end upright {int(r[:,3].sum())}/{len(r)}")
if args.video:
    import imageio.v2 as imageio
    imageio.mimsave(args.video, frames, fps=25, quality=7)
