"""Browser code against the C training environment itself (train/zfast/zenv.c), not against core.py: what a policy sees in training is what it
sees in the page. Limb strengths, vigour, floor friction, overall strength, fallen starts and speed surges are the trainer's own random draws.

  cd train && .venv/bin/python ../web/tests/parity_trainer.py [body ...] [--bundle policy.json]      (seconds; needs zsh zfast/build.sh after a change to zenv.c)

Bodies move on swinging motor targets; with --bundle (obs v2, same layout as zenv.c) its bodies are driven by that network on both sides.
"""
import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import mujoco
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "train"))
from zfast.env import BatchEnv, body_path  # noqa: E402
from zlab.bundle import BundleActor  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("bodies", nargs="*", default=["mutant_arm", "bloated_giant", "legless", "lanky_stalker", "office_worker", "one_arm"])
ap.add_argument("--bundle")
ap.add_argument("--ticks", type=int, default=300)
args = ap.parse_args()
actor = BundleActor(args.bundle) if args.bundle else None
cases = []
for body, net in [(b, None) for b in args.bodies] + [(b, actor) for b in (actor.bodies if actor else [])]:
    n, watch = 8, [0, 3, 5]
    e = BatchEnv([body], n, 2, seed=11, params=dict(charge=0.8, p_fallen=0.4, trait_p=1.0, trait_switch_s=1e9, assist=0, push=0, episode_s=1e4, strength=0.9, lurch=1.0, vig_muscle=0.5, limp_flex=2.0, tone=1, stun=1, stoop=1, feeble=0.3, chr_p=0 if body == "legless" else 0.5))
    e.reset()
    m = mujoco.MjModel.from_xml_path(str(body_path(body)))
    rng = np.random.default_rng(3)
    amp, hz, phase = rng.uniform(0.1, 1.4, (n, e.nact)), rng.uniform(0.3, 2.5, (n, e.nact)), rng.uniform(0, 6.28, (n, e.nact))  # beyond +-1 at times: the clamp is part of the convention
    peek = lambda i: {k: v.tolist() for k, v in e.peek(i, m.nq, m.nv).items()}
    runs = {i: dict(start=peek(i), obs0=e.obs[i].astype(float).tolist(), ticks=[]) for i in watch}
    for t in range(args.ticks):
        act = np.stack([net(o) for o in e.obs]) if net else (amp * np.sin(6.28 * hz * t * 0.02 + phase)).astype(np.float32)
        obs, _, _, done = e.step(act)
        assert not done[watch].any(), f"{body}: an episode ended during the recording"
        for i in watch:
            runs[i]["ticks"].append(dict(act=act[i].astype(float).tolist(), obs=obs[i].astype(float).tolist(), **peek(i)))
    cases += [dict(body=body, net=bool(net), act_filter=e.params["act_filter"], vig_muscle=e.params["vig_muscle"], limp_flex=e.params["limp_flex"], stun=e.params["stun"], feeble=e.params["feeble"], speed=[e.params["speed_lo"], e.params["speed_hi"]], xml=str(body_path(body)), **runs[i]) for i in watch]
    e.close()
with tempfile.TemporaryDirectory() as td:
    f = Path(td) / "trainer.json"
    f.write_text(json.dumps(dict(bundle=str(Path(args.bundle).resolve()) if args.bundle else None, cases=cases)))
    sys.exit(subprocess.run(["node", str(Path(__file__).with_suffix(".mjs")), str(f)], cwd=ROOT / "web").returncode)
