"""Write an open-loop fixture from native MuJoCo for web/tests/parity.mjs to replay in WASM.

Run:  uv run python make_parity_fixture.py     (writes ../evidence/parity_fixture.json)
Smooth random motor targets while the player runs into the zombie: contact-rich on purpose.
"""
import json

import mujoco
import numpy as np

from zlab.core import Lab, ROOT

lab = Lab()
m, d = lab.model, lab.data
rng = np.random.default_rng(7)
mujoco.mj_resetData(m, d)
d.qpos[lab.px_q], d.qpos[lab.py_q] = 3.0, 0.1
mujoco.mj_forward(m, d)
p = lab.spec["player"]
a = np.zeros(lab.n_act)
ticks = []
for t in range(200):
    obs = lab.observe(1.0)
    a = 0.9 * a + 0.1 * rng.normal(0, 0.8, lab.n_act)
    v_des = (-p["run_speed"], 0.0) if 0.4 < t * 0.02 < 1.6 else (0.0, 0.0)
    lab.set_action(a)
    lab.step_control(v_des, p["run_force_cap"])
    ticks.append(
        dict(action=a.tolist(), v_des=v_des, cap=p["run_force_cap"], obs=obs.astype(float).tolist(), qpos=d.qpos.tolist(), qvel=d.qvel.tolist(), touch=d.sensordata.tolist(), pair_force=lab.pair_force_on_zombie().tolist())
    )
out = dict(mujoco=mujoco.__version__, player_start=[3.0, 0.1], speed_cmd=1.0, ticks=ticks)
(ROOT / "evidence" / "parity_fixture.json").write_text(json.dumps(out))
print("wrote fixture:", len(ticks), "ticks; final pelvis", d.qpos[lab.root_q : lab.root_q + 3].round(3), "peak pair force", max(np.linalg.norm(t["pair_force"]) for t in ticks).round(1))
