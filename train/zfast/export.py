"""Export a zfast checkpoint as a browser bundle: bundles/<id>/policy.json plus the checkpoint it came from.

  uv run python -m zfast.export runs/NAME/latest.pt --id ID [--label "text"] [--make-current]
"""
import argparse
import base64
import hashlib
import json
import shutil
import time
from pathlib import Path

import mujoco
import numpy as np
import torch

from zlab.core import Lab

from zlab.bundle import BundleActor, body_file, set_context
from zlab.core import ROOT

ap = argparse.ArgumentParser()
ap.add_argument("checkpoint")
ap.add_argument("--id", required=True)
ap.add_argument("--label", default=None)
ap.add_argument("--out", type=Path, help="output directory for a standalone policy outside the solo catalogue")
ap.add_argument("--speed", type=float, default=0.9)
ap.add_argument("--lean", type=float, default=0.3)
ap.add_argument("--reach", type=float, default=0.7)
ap.add_argument("--vigour", type=float, default=0.35)
ap.add_argument("--neck", type=float, default=0.25, help="neck strength 0..1: low is a floppy rubber neck")
ap.add_argument("--lurch", type=float, default=0.6, help="how strongly the speed request surges and pauses in the browser, 0..1")
ap.add_argument("--make-current", action="store_true")
ap.add_argument("--set", default="{}", help='bundle fields to change, e.g. {"stoop": 1.5}')
args = ap.parse_args()

ck = torch.load(args.checkpoint, map_location="cpu", weights_only=False)
P, bodies = ck["env_params"], ck["bodies"]
sd, n = ck["net"], 0
layers = []
while f"pi.{n}.weight" in sd:
    layers.append((sd[f"pi.{n}.weight"].numpy().astype("<f4"), sd[f"pi.{n}.bias"].numpy().astype("<f4")))
    n += 2
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a, "<f4").tobytes()).decode()
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
speed = args.speed
lab_dim = lambda b: Lab(body_file(b), obs_version=2).obs_dim
bundle = dict(
    bundle_version=2, obs_version=2, policy_id=args.id, body=bodies[0], bodies=bodies, label=args.label, spec_version=1,
    obs_dim=len(ck["rms"]["mean"]), act_dim=layers[-1][0].shape[0], activation="elu", action_filter=P["act_filter"], vig_muscle=P.get("vig_muscle", 0.0), limp_flex=P.get("limp_flex", 0.0), stun=P.get("stun", 0.0), tone=P.get("tone", 0) > 0, stoop=P.get("stoop", 0.0), feeble=P.get("feeble", 0.0),
    obs_mean=ck["rms"]["mean"].astype(float).tolist(), obs_std=np.sqrt(ck["rms"]["var"] + 1e-8).astype(float).tolist(), obs_clip=10.0,
    layers=[dict({"in": int(w.shape[1]), "out": int(w.shape[0])}, w_b64=b64(w), b_b64=b64(b)) for w, b in layers],
    speed_cmd=speed,
    # appended context: limb strengths scale the real motor torque limits; the last three are read from the body
    context=dict(layout=["l_arm", "r_arm", "l_leg", "r_leg", "neck", "lean", "reach", "vigour", "rest_pelvis_z", "rest_head_z", "log_mass_over_70"],
                 defaults=dict(l_arm=1, r_arm=1, l_leg=1, r_leg=1, neck=args.neck, lean=args.lean, reach=args.reach, vigour=args.vigour, lurch=args.lurch),
                 trained=dict(speed=[P["speed_lo"], P["speed_hi"]], lean=[P["lean_lo"], P["lean_hi"]], reach=[P["reach_lo"], P["reach_hi"]], vigour=[P["vig_lo"], P["vig_hi"]],
                              limbs=P["trait_p"] > 0, neck=[P["neck_lo"], P["neck_hi"]], min_arm=P["trait_min_arm"], min_leg=P["trait_min_leg"])),
    test_vectors=[], terrain=(len(ck["rms"]["mean"]) - lab_dim(bodies[0])) if ck.get("extra", {}).get("terrain") else 0,  # how many of the last inputs are ground heights, 35 or 51: see Lab.feel
    meta=dict(exported=time.strftime("%Y-%m-%dT%H:%M:%S"), checkpoint=str(args.checkpoint), train_steps=ck["steps"], train_config=ck["args"], env_params=P,
              assist_level=float(np.mean(ck["levels"])), model_sha256={b: sha(body_file(b)) for b in bodies}, mujoco=mujoco.__version__,
              params=int(sum(w.size + b.size for w, b in layers))),
)
bundle.update(json.loads(args.set))
out = args.out or ROOT / "bundles" / args.id
out.mkdir(parents=True, exist_ok=True)
(out / "policy.json").write_text(json.dumps(bundle))
# test vectors from a real closed-loop rollout through the file just written
actor = BundleActor(str(out / "policy.json"))
for body in bodies:
    lab = actor.lab(body)
    set_context(lab, lean=args.lean, reach=args.reach, vigour=args.vigour, neck=args.neck)
    mujoco.mj_resetData(lab.model, lab.data)
    lab.data.qpos[lab.px_q] = 3.0
    lab.prev_action[:] = 0
    mujoco.mj_forward(lab.model, lab.data)
    for i in range(120):
        o = lab.observe(speed)
        a = actor(o)
        if i % 30 == 0:
            bundle["test_vectors"].append(dict(body=body, obs=o.astype(float).tolist(), action=a.astype(float).tolist()))
        lab.set_action(a)
        lab.step_control()
(out / "policy.json").write_text(json.dumps(bundle))
shutil.copy(args.checkpoint, out / "checkpoint.pt")
print(f"exported {args.id}: bodies {bodies}, {bundle['meta']['params']} parameters, {ck['steps']/1e6:.0f}M steps, assist level at export {bundle['meta']['assist_level']:.2f}")
if args.make_current:
    (ROOT / "bundles" / "current").mkdir(exist_ok=True)
    shutil.copy(out / "policy.json", ROOT / "bundles" / "current" / "policy.json")
    print("bundles/current updated")
