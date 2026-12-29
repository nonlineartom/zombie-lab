"""Compare zenv.c with the reference implementation (zlab/core.py) step by step from the same state."""
import re
import sys

import mujoco
import numpy as np

from zfast.env import BatchEnv, body_path
from zlab.core import Lab

bodies = sys.argv[1:] or ["office_worker", "one_arm", "legless"]
for body, stand in [(b, k) for b in bodies for k in (0, 1)]:
    # stand 0: knocked over by random targets first, so mostly on the floor. stand 1: compared from the first moments on its feet with one weak leg,
    # because the stiff leg (limp_flex) only exists there: without this pass a wrong twin still read OK.
    n, warm = (24, 40) if not stand else (8, 2)
    if stand and "legless" in body:
        continue
    worst_o = worst_q = 0.0
    for seed in [5] if not stand else range(5, 9):
        e = BatchEnv([body], n, 4, seed=seed, params=dict(charge=0.6 * (1 - stand), p_fallen=0.5 * (1 - stand), p_crouch=0.1 * (1 - stand), trait_p=1.0 if stand else 0.5, trait_switch_s=1e9, assist=0, push=0, episode_s=60, vig_muscle=0.5, limp_flex=2.0, tone=1, stun=1, stoop=1, feeble=0.3, chr_p=0.5))
        e.reset()
        lab = Lab(body_path(body), obs_version=2)
        m, d = lab.model, lab.data
        rng = np.random.default_rng(seed)
        amp = 0.6 if stand else 0.3
        for _ in range(warm):
            e.step(np.clip(rng.normal(0, amp, (n, e.nact)), -1, 1))
        ff0, fr0 = m.actuator_forcerange.copy(), m.geom_friction[:, 0].copy()
        weakest = min(range(n), key=lambda i: min(e.peek(i, m.nq, m.nv)["ctx"][2:4]))
        for i in range(0, n, 3) if not stand else [weakest]:
            # each environment: copy the C state into the reference world, then advance both with the same actions
            seq = np.clip(rng.normal(0, amp, (60, e.nact)), -1, 1).astype(np.float32)
            s = e.peek(i, m.nq, m.nv)
            mujoco.mj_resetData(m, d)
            d.qpos[:], d.qvel[:], d.qacc_warmstart[:] = s["qpos"], s["qvel"], s["warm"]
            for g in range(m.ngeom):  # floor and zombie share one friction scale per episode
                if g == m.geom("floor").id or m.body_rootid[m.geom_bodyid[g]] == m.body("pelvis").id:
                    m.geom_friction[g, 0] = fr0[g] * s["misc"][4] / fr0[m.geom("floor").id]
            lab.ctx = s["ctx"].copy()
            lab.set_strengths(s["ctx"][:5], s["misc"][5], ff0)
            lab.prev_action = s["prev"].copy()
            lab.action_filter = e.params["act_filter"]; lab.vig_muscle = e.params["vig_muscle"]; lab.limp_flex = e.params["limp_flex"]
            lab.take_tone(s["misc"])
            for k in range(60):
                act = np.zeros((n, e.nact), np.float32); act[i] = seq[k]
                if e.step(act)[3][i]:  # its episode ended here and a new one began: nothing left to compare
                    break
                p = e.peek(i, m.nq, m.nv)
                lab.set_action(seq[k])
                lab.step_control(p["misc"][1:3], p["misc"][3])
                o = lab.observe(float(p["misc"][0]))  # the request may surge or pause mid-run
                eo, eq = float(np.abs(o - e.obs[i]).max()), float(np.abs(d.qpos - p["qpos"]).max())
                if k < (10 if stand else 20):  # on its feet a foot touching down a rounding error earlier grows fast
                    worst_o, worst_q = max(worst_o, eo), max(worst_q, eq)
            m.actuator_forcerange[:] = ff0
        e.close()
    print(f"{body:14s} {'standing, weak leg' if stand else 'mostly on the floor'}: max |obs| difference over {10 if stand else 20} steps {worst_o:.2e}   max |qpos| difference {worst_q:.2e}   {'OK' if worst_o < 1e-3 else 'MISMATCH'}")
