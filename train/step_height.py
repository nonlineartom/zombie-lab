"""How high a step the leg can make: python step_height.py body ...
clear: highest ground the lead foot can be set on with hip and knee bent as far as they go (hip flexion limit, sole level). push: highest step the lead leg alone can lift the body from, at half muscle speed and full strength."""
import sys, json, mujoco, numpy as np
from zfast.env import body_path
C = json.load(open("../model/characters.json"))
for b in sys.argv[1:]:
    m = mujoco.MjModel.from_xml_path(str(body_path(b))); lim = {m.actuator(i).name: m.actuator_forcerange[i, 1] for i in range(m.nu)}; M = m.body_subtreemass[m.body("pelvis").id]; out = []
    for s, k in (("l", "l_leg"), ("r", "r_leg")):
        th, sh = abs(m.body(f"{s}_shin").pos[2]), abs(m.body(f"{s}_foot").pos[2]); hipmax = m.joint(f"{s}_hip_y").range[1]; st = C[b][k]
        def rise(kn): return th + sh - np.sqrt(th * th + sh * sh + 2 * th * sh * np.cos(kn))   # hip height lost with the knee bent this far
        ks = np.linspace(.1, 2.3, 200); need = np.array([M * 9.81 * 1.0 * th * np.sin(x / 2) for x in ks]); ok = ks[need < st * lim[f"a_{s}_knee"] * .75]; push = rise(ok.max()) if len(ok) else 0
        out.append((push, th + sh))
    leg = np.mean([o[1] for o in out]); D8 = .62 * m.qpos0[m.joint("root").qposadr[0] + 2] * .8
    print(f"{b:14s} leg {leg:.2f} m; can push up from a step of L {out[0][0]:.2f} R {out[1][0]:.2f} m; tallest block at 80 % ground {D8:.2f} m, typical {D8 * .575 * .675:.2f} m")
