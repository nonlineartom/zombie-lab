"""Write a closed-loop fixture from native MuJoCo for web/tests/parity_v2.mjs: controller, body, weak limbs and player, tick by tick.

  .venv/bin/python make_parity_fixture_v2.py [--id ID ...] [--ticks 300] [--out FILE]

Each case embeds the exact policy.json and body XML it used, so a later export or a regenerated body cannot make it stale.
The player is scripted here from the live state and its commands are stored: wait, run in, press, back off, strafe, walk in.
Limb strengths, lean, reach and speed are not the defaults, and change once half way, as the browser sliders do.
"""
import argparse
import json
from pathlib import Path

import mujoco
import numpy as np

from zlab.bundle import BundleActor, body_file, bundle_path, set_context
from zlab.core import ROOT

ap = argparse.ArgumentParser()
ap.add_argument("--id", nargs="+", default=["dev_one_arm", "combo_e_132M", "wild_legless"], help="bundle ids or policy.json paths; v1 and v2 both work")
ap.add_argument("--ticks", type=int, default=300)
ap.add_argument("--out", default=str(ROOT / "web" / "tests" / "fixtures" / "parity_v2.json"))
args = ap.parse_args()

SETUPS = [  # left arm, right arm, left leg, right leg; lean; reach; speed
    dict(limbs=[0.35, 0.8, 1.0, 0.55], lean=0.42, reach=0.9, speed=0.8),
    dict(limbs=[1.0, 0.0, 0.75, 1.0], lean=0.15, reach=0.2, speed=1.1),
]


def player(t, lab, p):
    """Velocity request (m/s) and force cap (N) for tick t."""
    to = lab.pelvis_pos()[:2] - lab.player_xy()
    u = to / max(float(np.linalg.norm(to)), 1e-9)
    side = np.array([-u[1], u[0]])
    s = t * lab.spec["control_dt"]
    walk, run = (p["walk_speed"], p["walk_force_cap"]), (p["run_speed"], p["run_force_cap"])
    if s < 0.8:
        return np.zeros(2), walk[1]
    if s < 2.2:
        return u * run[0], run[1]
    if s < 3.0:
        return -u * run[0], run[1]
    if s < 4.0:
        return side * walk[0], walk[1]
    return u * walk[0], walk[1]


cases = []
for ref in args.id:
    actor = BundleActor(ref)
    for body in actor.bodies:
        lab = actor.lab(body)
        m, d, p = lab.model, lab.data, lab.spec["player"]
        start = [2.6, 0.35]
        mujoco.mj_resetData(m, d)
        d.qpos[lab.px_q], d.qpos[lab.py_q] = start
        lab.prev_action[:] = 0
        mujoco.mj_forward(m, d)
        ticks, peak = [], 0.0
        for t in range(args.ticks):
            k = 0 if t < args.ticks // 2 else 1
            setup = SETUPS[k] if actor.obs_version == 2 else dict(limbs=[1, 1, 1, 1], lean=0, reach=0, speed=actor.speed)
            set_context(lab, setup["limbs"], setup["lean"], setup["reach"])
            row = dict(setup=k, qpos=d.qpos.tolist(), qvel=d.qvel.tolist(), warm=d.qacc_warmstart.tolist(), touch=d.sensordata.tolist(), prev=np.asarray(lab.prev_action).tolist())
            obs = lab.observe(setup["speed"])
            act = actor(obs)
            v, cap = player(t, lab, p)
            lab.set_action(act)
            row.update(obs=obs.astype(float).tolist(), action=act.astype(float).tolist(), ctrl=d.ctrl[: lab.n_act].tolist(), v_des=[float(v[0]), float(v[1])], cap=float(cap))
            lab.step_control(v, cap)
            f = lab.pair_force_on_zombie()
            peak = max(peak, float(np.linalg.norm(f)))
            ticks.append(dict(row, pair_force=f.tolist()))
        cases.append(dict(
            policy=actor.id, body=body, obs_version=actor.obs_version, start=start, speed_v1=actor.speed, setups=SETUPS if actor.obs_version == 2 else None,
            forcerange=m.actuator_forcerange[: lab.n_act].tolist(), ctx=lab.ctx.tolist() if actor.obs_version == 2 else None,
            bundle=bundle_path(ref).read_text(), xml=body_file(body).read_text(), ticks=ticks, end=dict(qpos=d.qpos.tolist()),
        ))
        print(f"{actor.id:22s} {body or 'mannequin':14s} obs v{actor.obs_version}  {len(ticks)} ticks, peak player force {peak:.0f} N, pelvis at end {lab.pelvis_pos().round(2)}")

out = Path(args.out)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(dict(mujoco=mujoco.__version__, cases=cases)))
print(f"wrote {out} ({out.stat().st_size / 1e6:.1f} MB)")
