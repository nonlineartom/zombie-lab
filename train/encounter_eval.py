"""Scripted player encounters (acceptance scenarios C1/C2/C3/R1/R2), native MuJoCo, no assistance.

  uv run python encounter_eval.py runs/recover_b/latest --trials 20 [--json ../evidence/x.json] [--video ../evidence/x.mp4]
The player is driven only through its capped motors (same law as the browser). Per trial: the zombie
pursues, the player charges, keeps pressing for 0.25 s after first contact, runs clear and stands still.
Held-out seeds start at 20_000.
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
ap.add_argument("--json", default=None)
ap.add_argument("--video", default=None)
ap.add_argument("--passive", action="store_true", help="motors off: integrity control")
args = ap.parse_args()

actor = Actor(args.checkpoint)
lab = Lab()
m, d = lab.model, lab.data
P = lab.spec["player"]
head = m.site("head_ref").id
DT = lab.spec["control_dt"]
if args.passive:
    m.actuator_gainprm[: lab.n_act, 0] = 0
    m.actuator_biasprm[: lab.n_act, 1:3] = 0
renderer = cam = None
frames = []
if args.video:
    renderer = mujoco.Renderer(m, 480, 640)
    cam = mujoco.MjvCamera()
    cam.distance, cam.elevation, cam.azimuth = 6.0, -16, 100

CONDITIONS = [("walk_frontal", False, 0.0), ("run_frontal", True, 0.0), ("run_offset", True, 0.22), ("run_graze", True, 0.42)]
rows = []
for cname, run, offset in CONDITIONS:
    for trial in range(args.trials):
        rng = np.random.default_rng(20_000 + trial)
        mujoco.mj_resetData(m, d)
        ang = rng.uniform(-np.pi, np.pi)
        d.qpos[lab.px_q], d.qpos[lab.py_q] = 6 * np.cos(ang), 6 * np.sin(ang)
        yaw = ang + rng.uniform(-0.4, 0.4)
        d.qpos[lab.root_q + 3 : lab.root_q + 7] = [np.cos(yaw / 2), 0, 0, np.sin(yaw / 2)]
        lab.prev_action[:] = 0
        mujoco.mj_forward(m, d)
        side = rng.choice([-1.0, 1.0]) * offset
        wait = rng.uniform(1.0, 2.5)  # varies which foot is loaded at impact
        speed, cap = (P["run_speed"], P["run_force_cap"]) if run else (P["walk_speed"], P["walk_force_cap"])
        phase, t_contact, t_release = "wait", None, None
        hit_dir = None
        com0 = v_pre = None
        impulse = np.zeros(3)
        max_back, fell, t_up, t_pursue, min_head = 0.0, False, None, None, 9.0
        up_run, pos_at_release, retreat_v = 0, None, np.zeros(2)
        vcom = np.zeros(2)
        prev_com = lab.zombie_com()[:2]
        for step in range(int(22 / DT)):
            t = step * DT
            pel = lab.pelvis_pos()
            to_z = pel[:2] - lab.player_xy()
            dist = float(np.linalg.norm(to_z))
            if phase == "wait":
                v = np.zeros(2)
                if t >= wait:
                    phase = "charge"
            if phase == "charge":
                dn = to_z / dist
                aim = dn + side * np.array([-dn[1], dn[0]]) / max(dist, 1.0)
                v = speed * aim / np.linalg.norm(aim)
                if t - wait > 6:
                    break  # never made contact
            elif phase == "press":
                if t - t_contact >= 0.25:
                    phase, t_release = "retreat", t
                    a = np.arctan2(-to_z[1], -to_z[0]) + rng.uniform(-1.0, 1.0)
                    retreat_v = P["run_speed"] * np.array([np.cos(a), np.sin(a)])
            if phase == "retreat":
                v = retreat_v if t - t_release < 1.1 else np.zeros(2)
                if t - t_release >= 1.1 and pos_at_release is None:
                    pos_at_release = (lab.zombie_com()[:2].copy(), lab.player_xy().copy())
            a = np.zeros(lab.n_act) if args.passive else actor(lab.observe(args.speed))
            lab.set_action(a)
            for _ in range(lab.substeps):
                lab.drive_player(v, cap)
                mujoco.mj_step(m, d)
                f = lab.pair_force_on_zombie()
                if t_contact is not None:
                    impulse += f * m.opt.timestep
                elif np.any(f):
                    t_contact, phase = t, "press"
                    hit_dir = to_z / dist
                    com0, v_pre = lab.zombie_com()[:2].copy(), float(vcom @ hit_dir)
                    impulse += f * m.opt.timestep
            com = lab.zombie_com()[:2]
            vcom = (com - prev_com) / DT
            prev_com = com.copy()
            hz = float(d.site_xpos[head][2])
            if t_contact is not None:
                min_head = min(min_head, hz)
                if t - t_contact < 1.5:
                    max_back = max(max_back, float((com - com0) @ hit_dir))
                if hz < 0.8:
                    fell = True
                if t_release is not None and t - t_release >= 1.1:
                    upright = hz > 1.25 and lab.pelvis_R()[2, 2] > 0.75
                    up_run = up_run + 1 if upright else 0
                    if t_up is None and up_run >= int(0.5 / DT):
                        t_up = t - t_release - 1.1 - 0.5
                    if t_pursue is None and t_up is not None and pos_at_release is not None:
                        d0 = float(np.linalg.norm(pos_at_release[1] - pos_at_release[0]))
                        d1 = float(np.linalg.norm(lab.player_xy() - com))
                        if d0 - d1 >= 1.0 or d1 < 0.75:
                            t_pursue = t - t_release - 1.1
                    if t - t_release - 1.1 > 12 or t_pursue is not None:
                        if not renderer or trial > 0 or t_pursue is None or t - t_release - 1.1 > t_pursue + 1.5:
                            break
            if renderer and trial == 0 and step % 2 == 0:
                cam.lookat[:] = [pel[0], pel[1], 0.8]
                renderer.update_scene(d, cam)
                frames.append(renderer.render().copy())
        rows.append(dict(
            condition=cname, trial=trial, contact=t_contact is not None,
            impulse_along_hit=round(float(impulse[:2] @ hit_dir), 1) if hit_dir is not None else None,
            v_pre_along_hit=None if v_pre is None else round(v_pre, 2), knockback_m=round(max_back, 2), fell=fell, min_head=round(min_head, 2),
            upright_after_s=None if t_up is None else round(max(t_up, 0.0), 2), pursuit_after_s=None if t_pursue is None else round(t_pursue, 2),
        ))

summary = {}
for cname, _, _ in CONDITIONS:
    r = [x for x in rows if x["condition"] == cname and x["contact"]]
    rec = [x["pursuit_after_s"] for x in r if x["pursuit_after_s"] is not None]
    falls = [x for x in r if x["fell"]]
    summary[cname] = dict(
        contacts=len(r), falls=len(falls), saves=len(r) - len(falls),
        rose_after_fall=sum(x["pursuit_after_s"] is not None for x in falls),
        renewed_pursuit=len(rec), timeouts=len(r) - len(rec),
        median_pursuit_s=round(float(np.median(rec)), 2) if rec else None, p95_pursuit_s=round(float(np.percentile(rec, 95)), 2) if rec else None,
        median_knockback_m=round(float(np.median([x["knockback_m"] for x in r])), 2) if r else None,
        median_impulse_Ns=round(float(np.median([x["impulse_along_hit"] for x in r])), 1) if r else None,
    )
    print(cname, summary[cname])
if args.json:
    json.dump(dict(checkpoint=args.checkpoint, train_steps=actor.steps, passive=args.passive, speed_cmd=args.speed, summary=summary, rows=rows,
                   definitions="pursuit_after_s: seconds from the player standing clear (1.1 s after pressure ends) until the zombie, upright for 0.5 s, has closed 1 m or reached contact; 12 s timeout. knockback_m: peak centre-of-mass travel along the fixed player-to-zombie direction in the 1.5 s after first contact."), open(args.json, "w"), indent=1)
if args.video:
    import imageio.v2 as imageio

    imageio.mimsave(args.video, frames, fps=25, quality=7)
