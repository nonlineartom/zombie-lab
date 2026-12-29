"""How much strength each body has to spare: motor limit over the static moment it must hold. python margins.py body ...
hip: both hips unfolding a level trunk. spine: the same at the lumbar joint. knee: standing up from a right-angled crouch. shoulder: one arm held straight out."""
import sys, mujoco, numpy as np
from zfast.env import body_path
for b in sys.argv[1:]:
    m = mujoco.MjModel.from_xml_path(str(body_path(b))); d = mujoco.MjData(m); mujoco.mj_forward(m, d); ids = {m.body(i).name: i for i in range(m.nbody)}
    lim = {m.actuator(i).name: m.actuator_forcerange[i, 1] for i in range(m.nu)}; M = m.body_subtreemass[ids["pelvis"]]; legs = [s for s in "lr" if f"{s}_thigh" in ids]
    def mom(root, piv, ax=2):
        kids = [i for i in range(m.nbody) if any(j == root for j in chain(i))]; return 9.81 * sum(m.body_mass[i] * abs(d.xipos[i][ax] - piv) for i in kids)
    def chain(i):
        while i: yield i; i = m.body_parentid[i]
    out = {}
    if legs:
        hz = np.mean([d.xpos[ids[f"{s}_thigh"]][2] for s in legs]); th = np.mean([abs(m.body_pos[ids[f"{s}_shin"]][2]) for s in legs]); ml = sum(m.body_subtreemass[ids[f"{s}_thigh"]] for s in legs)
        out["hip"] = sum(lim[f"a_{s}_hip_y"] for s in legs) / mom(ids["chest"], hz); out["knee"] = sum(lim[f"a_{s}_knee"] for s in legs) / (9.81 * (M - 0.6 * ml) * th * 0.7)
    out["spine"] = lim["a_lumbar_y"] / mom(ids["chest"], d.xpos[ids["chest"]][2])
    for s in "lr":
        if f"{s}_upper_arm" in ids: r = ids[f"{s}_upper_arm"]; out[f"{s}_shoulder"] = lim[f"a_{s}_shoulder_y"] / (9.81 * sum(m.body_mass[i] * np.linalg.norm(d.xipos[i] - d.xpos[r]) for i in range(m.nbody) if r in chain(i)))
    print(f"{b:15s} {M:6.1f} kg  " + "  ".join(f"{k} {v:5.2f}" for k, v in out.items()))
