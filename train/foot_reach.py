"""Highest place a foot can be set down in front, over every hip and knee angle, before its own body stops the leg: python foot_reach.py body ..."""
import sys, mujoco, numpy as np
from zfast.env import body_path
for b in sys.argv[1:]:
    m = mujoco.MjModel.from_xml_path(str(body_path(b))); d = mujoco.MjData(m); q = lambda n: m.joint(n).qposadr[0]; P = q("root"); leg = {m.body(f"l_{x}").id for x in ("thigh", "shin", "foot")}; res = {}
    for out in (0, .3, .6, .85):
        best = (0, 0, 0)
        for h in np.arange(.2, 2.01, .1):
            for k in np.arange(.2, 2.31, .1):
                mujoco.mj_resetData(m, d); d.qpos[0] = 8; d.qpos[q("l_hip_y")] = h; d.qpos[q("l_knee")] = k; d.qpos[q("l_hip_x")] = out; d.qpos[q("l_ankle_y")] = np.clip(k - h, *m.joint("l_ankle_y").range); mujoco.mj_fwdPosition(m, d)
                if any(c.dist < -.01 and ({m.geom_bodyid[c.geom1], m.geom_bodyid[c.geom2]} & leg) and 0 not in (m.geom_bodyid[c.geom1], m.geom_bodyid[c.geom2]) for c in d.contact[: d.ncon]): continue
                f = d.xpos[m.body("l_foot").id]; z = min(d.site("l_heel_touch").xpos[2], d.site("l_toe_touch").xpos[2])
                if f[0] > d.qpos[P] + .05 and z > best[0]: best = (z, h, k)
        res[out] = best[0]
    print(f"{b:14s} foot up to " + ", ".join(f"{v:.2f} m with the leg {np.degrees(o):.0f} deg out" for o, v in res.items()) + f"; tallest at 80% {.496 * m.qpos0[P + 2]:.2f}, typical {.496 * m.qpos0[P + 2] * .39:.2f}")
