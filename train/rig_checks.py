"""Passive rig checks (handover step 1-2): stand, motors-off drops, single-motor sweeps, player ram.

Run:  uv run python rig_checks.py            (writes ../evidence/rig_checks.json)
No policy involved. The ram test drives the player only through its capped motors.
"""
import json
from pathlib import Path

import mujoco
import numpy as np

from zlab.core import Lab, ROOT

out = {}
lab = Lab()
m, d = lab.model, lab.data


def reset(player_xy=(6.0, 0.0)):
    mujoco.mj_resetData(m, d)
    d.qpos[lab.px_q], d.qpos[lab.py_q] = player_xy
    lab.prev_action[:] = 0
    mujoco.mj_forward(m, d)


def motors_off(off=True):
    m.actuator_gainprm[: lab.n_act, 0] = 0 if off else KP
    m.actuator_biasprm[: lab.n_act, 1] = 0 if off else -KP
    m.actuator_biasprm[: lab.n_act, 2] = 0 if off else -KV


KP = m.actuator_gainprm[: lab.n_act, 0].copy()
KV = -m.actuator_biasprm[: lab.n_act, 2].copy()

# 1. initial contacts ------------------------------------------------------
reset()
pairs = []
for i in range(d.ncon):
    c = d.contact[i]
    pairs.append((m.geom(c.geom1).name, m.geom(c.geom2).name, round(float(c.dist), 4)))
out["initial_contacts"] = pairs
non_floor = [p for p in pairs if "floor" not in p]
print("initial contacts:", len(pairs), "non-floor:", non_floor)
print("worst initial penetration (m):", min(p[2] for p in pairs))

# 2. motors-off drops --------------------------------------------------------
drops = {}
quats = {
    "upright": [1, 0, 0, 0],
    "prone": [0.7071, 0, 0.7071, 0],
    "supine": [0.7071, 0, -0.7071, 0],
    "left_side": [0.7071, 0.7071, 0, 0],
    "right_side": [0.7071, -0.7071, 0, 0],
    "head_first": [0, 0, 1, 0],
}
motors_off(True)
for name, q in quats.items():
    reset()
    d.qpos[lab.root_q + 2] = 1.0 if name == "upright" else 0.6
    if name == "head_first":
        d.qpos[lab.root_q + 2] = 1.3
    d.qpos[lab.root_q + 3 : lab.root_q + 7] = q
    mujoco.mj_forward(m, d)
    peak_v, peak_z, min_z = 0.0, 0.0, 9.0
    for k in range(int(4 / m.opt.timestep)):
        mujoco.mj_step(m, d)
        if d.time > 1.0:
            peak_v = max(peak_v, float(np.abs(d.qvel[lab.root_v : lab.root_v + 3]).max()))
        peak_z = max(peak_z, float(d.subtree_com[lab.pelvis][2]))
        min_z = min(min_z, float(d.xpos[lab.zombie_bodies, 2].min()))
    rest_speed = float(np.abs(d.qvel).max())
    drops[name] = dict(
        com_z_final=round(float(d.subtree_com[lab.pelvis][2]), 3),
        peak_root_speed_after_1s=round(peak_v, 2),
        max_abs_qvel_at_4s=round(rest_speed, 3),
        lowest_body_origin_z=round(min_z, 3),
        warnings=int(sum(w.number for w in d.warning)),
    )
    print(f"drop {name:11s}", drops[name])
out["motors_off_drops"] = drops
motors_off(False)

# 3. one motor at a time (body pinned in the air by turning gravity off) -------
sweeps = {}
g = m.opt.gravity.copy()
m.opt.gravity[:] = 0
for i in range(lab.n_act):
    reset()
    d.qpos[lab.root_q + 2] = 2.0
    a = np.zeros(lab.n_act)
    a[i] = 0.5
    lab.set_action(a)
    for _ in range(200):
        mujoco.mj_step(m, d)
    target = d.ctrl[i]
    reached = d.qpos[lab.jq[i]]
    others = np.abs(np.delete(d.qpos[lab.jq], i)).max()
    sweeps[m.actuator(i).name] = dict(target=round(float(target), 3), reached=round(float(reached), 3), max_other_joint=round(float(others), 3))
m.opt.gravity[:] = g
bad = {k: v for k, v in sweeps.items() if abs(v["target"] - v["reached"]) > 0.05}
print("single-motor sweeps: %d ok, %d off-target" % (len(sweeps) - len(bad), len(bad)), bad)
out["single_motor_sweeps"] = sweeps

# 4. player ram against a motors-holding and a motors-off mannequin -----------
p = lab.spec["player"]
rams = {}
for label, off, speed, cap, offset in [
    ("walk_frontal_holding", False, p["walk_speed"], p["walk_force_cap"], 0.0),
    ("run_frontal_holding", False, p["run_speed"], p["run_force_cap"], 0.0),
    ("run_frontal_motors_off", True, p["run_speed"], p["run_force_cap"], 0.0),
    ("run_offset_left_holding", False, p["run_speed"], p["run_force_cap"], 0.2),
    ("run_near_miss_holding", False, p["run_speed"], p["run_force_cap"], 0.75),
]:
    motors_off(off)
    reset(player_xy=(4.0, offset))
    lab.set_action(np.zeros(lab.n_act))
    com0 = lab.zombie_com()
    impulse = np.zeros(3)
    drive_impulse = 0.0
    first_contact_t, v_player_before, v_player_min = None, 0.0, 0.0
    min_gap = 9.0
    trace = []
    yaw_rate_peak = 0.0
    for k in range(int(3.0 / m.opt.timestep)):
        # player charges toward -x until 0.25 s after first contact, then releases the key
        go = first_contact_t is None or d.time - first_contact_t < 0.25
        f = lab.drive_player((-speed, 0.0) if go else (0.0, 0.0), cap)
        mujoco.mj_step(m, d)
        fz = lab.pair_force_on_zombie()
        impulse += fz * m.opt.timestep
        drive_impulse += f[0] * m.opt.timestep
        if first_contact_t is None:
            if np.linalg.norm(fz) > 0:
                first_contact_t = d.time
            else:
                v_player_before = d.qvel[lab.px_v]
        else:
            v_player_min = max(v_player_min, d.qvel[lab.px_v] - v_player_before)
        yaw_rate_peak = max(yaw_rate_peak, abs(float(d.cvel[lab.pelvis][2])))
        gap = np.hypot(d.qpos[lab.px_q] - d.xpos[lab.pelvis][0], d.qpos[lab.py_q] - d.xpos[lab.pelvis][1])
        min_gap = min(min_gap, gap)
        if k % 20 == 0:
            trace.append([round(d.time, 3), round(float(d.qpos[lab.px_q]), 3), round(float(lab.zombie_com()[0]), 3), round(float(lab.zombie_com()[2]), 3), round(float(fz[0]), 1)])
    com1 = lab.zombie_com()
    rams[label] = dict(
        first_contact_t=None if first_contact_t is None else round(first_contact_t, 3),
        player_speed_before=round(float(-v_player_before), 2),
        player_speed_lost=round(float(v_player_min), 2),
        impulse_on_zombie_Ns=[round(float(x), 1) for x in impulse],
        zombie_com_shift_m=[round(float(x), 2) for x in (com1 - com0)],
        zombie_com_z_final=round(float(com1[2]), 2),
        peak_pelvis_yaw_rate=round(yaw_rate_peak, 2),
        min_centre_distance=round(float(min_gap), 3),
        warnings=int(sum(w.number for w in d.warning)),
        trace_t_px_zx_zz_fx=trace,
    )
    print(f"ram {label:26s}", {k: v for k, v in rams[label].items() if k != "trace_t_px_zx_zz_fx"})
motors_off(False)
out["player_rams"] = rams

Path(ROOT / "evidence").mkdir(exist_ok=True)
(ROOT / "evidence" / "rig_checks.json").write_text(json.dumps(out, indent=1))
print("wrote evidence/rig_checks.json")
