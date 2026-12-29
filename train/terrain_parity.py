"""Replays web/tests/terrain_parity.mjs's case with the Python twin and compares: python terrain_parity.py case.json"""
import json, sys, tempfile
import mujoco, numpy as np
from zlab.core import Lab
from zlab.bundle import BundleActor, set_context
c = json.load(open(sys.argv[1])); a = BundleActor(c["bundle"])
f = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False); f.write(c["xml"]); f.close()
lab = Lab(f.name, obs_version=2)
for k in ("action_filter", "vig_muscle", "limp_flex", "stun", "feeble"): setattr(lab, k, float(a.b.get(k, 0)))
lab.stoop_share = 0.0; set_context(lab); lab.feels = int(a.b["terrain"]) if a.b["terrain"] is not True else 35; lab.obs_dim += lab.feels
m, d = lab.model, lab.data; P = np.array(c["pieces"]); n = len(P); R = np.zeros((n, 9)); S = np.array([m.geom(f"t{i}").size for i in range(n)])
for i in range(n): mujoco.mju_quat2Mat(R[i], P[i, 3:7])
def ground(x, y):
    X, Y = x - P[:, 0] - R[:, 2] * S[:, 2], y - P[:, 1] - R[:, 5] * S[:, 2]; Z = -(R[:, 2] * X + R[:, 5] * Y) / R[:, 8]
    ok = (abs(R[:, 0] * X + R[:, 3] * Y + R[:, 6] * Z) <= S[:, 0]) & (abs(R[:, 1] * X + R[:, 4] * Y + R[:, 7] * Z) <= S[:, 1])
    return max(0.0, float((P[:, 2] + R[:, 8] * S[:, 2] + Z)[ok].max(initial=0)))
lab.ground = ground
if m.nkey: mujoco.mj_resetDataKeyframe(m, d, 0)
d.qpos[lab.px_q], d.qpos[lab.py_q] = 4, 0; d.mocap_pos[:] = P[:, :3]; d.mocap_quat[:] = P[:, 3:]; mujoco.mj_forward(m, d)
if m.nkey: lab.prev_action[:] = np.clip(d.qpos[lab.jq] / lab.scale, -1, 1)
eo = eq = 0; first = None
for t in range(len(c["obs"])):
    o = lab.observe(0.6); e = np.abs(o - np.array(c["obs"][t])).max()
    if first is None and e > 1e-3: first = t; k = int(np.abs(o - np.array(c["obs"][t])).argmax()); print("first difference at step", t, "input", k, "of", len(o), o[k], c["obs"][t][k])
    lab.set_action(a(o)); m.body("player").pos[2] = lab.gp; lab.step_control((0, 0), 320)
    if t < 60: eo, eq = max(eo, e), max(eq, np.abs(d.qpos - np.array(c["q"][t])).max())
print(f"{c['body']}: first 60 decisions: inputs within {eo:.1e}, positions within {eq:.1e} m; after {len(c['obs'])}: {np.abs(d.qpos - np.array(c['q'][-1])).max():.2e}", "OK" if eo < 1e-2 and eq < 1e-2 else "DIFFERENT")
