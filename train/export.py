"""Export a checkpoint as a browser deployment bundle.

  uv run python export.py runs/walk_a/latest --id walk_a_12M [--make-current]
Writes ../bundles/<id>/policy.json (+ manifest.json) and, with --make-current, ../bundles/current/.
The bundle holds the actor only: weights, observation normalisation, test vectors and provenance.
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

from zlab.actor import Actor
from zlab.core import MODEL_PATH, ROOT, SPEC_PATH, load_spec
from zlab.env import ZombieEnv

ap = argparse.ArgumentParser()
ap.add_argument("checkpoint")
ap.add_argument("--id", required=True)
ap.add_argument("--speed", type=float, default=1.0, help="approach speed request used in the browser, m/s")
ap.add_argument("--make-current", action="store_true")
ap.add_argument("--body", default=None, help="generated body this controller was trained on (model/bodies/<name>.xml)")
ap.add_argument("--label", default=None, help="short human description shown in the browser picker")
args = ap.parse_args()

actor = Actor(args.checkpoint)
spec = load_spec()
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a, dtype="<f4").tobytes()).decode()

# test vectors from a real closed-loop rollout, checked against the torch network
env = ZombieEnv("recover" if args.body == "legless" else "walk", seed=123, body=args.body)
model_file = ROOT / "model" / "bodies" / f"{args.body}.xml" if args.body else MODEL_PATH
obs, _ = env.reset()
vectors, worst = [], 0.0
for i in range(400):
    a = actor(obs)
    worst = max(worst, float(np.abs(a - actor.torch_action(obs)).max()))
    if i % 25 == 0:
        vectors.append(dict(obs=obs.astype(float).tolist(), action=a.astype(float).tolist()))
    obs, _, term, trunc, _ = env.step(a)
    if term or trunc:
        obs, _ = env.reset()
assert worst < 1e-4, f"numpy actor disagrees with torch by {worst}"

sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
cfg_path = Path(args.checkpoint).parent / "config.json"
bundle = dict(
    bundle_version=1, policy_id=args.id, body=args.body, label=args.label, spec_version=spec["spec_version"],
    obs_dim=int(actor.mean.shape[0]), act_dim=int(actor.layers[-1][0].shape[0]), activation=actor.activation,
    obs_mean=actor.mean.astype(float).tolist(), obs_std=actor.std.astype(float).tolist(), obs_clip=actor.clip,
    layers=[dict({"in": int(w.shape[1]), "out": int(w.shape[0])}, w_b64=b64(w), b_b64=b64(b)) for w, b in actor.layers],
    speed_cmd=args.speed, test_vectors=vectors,
    meta=dict(
        exported=time.strftime("%Y-%m-%dT%H:%M:%S"), checkpoint=str(args.checkpoint), train_steps=actor.steps,
        train_config=json.loads(cfg_path.read_text()) if cfg_path.exists() else None,
        model_sha256=sha(model_file), spec_sha256=sha(SPEC_PATH), mujoco=mujoco.__version__,
        params=int(sum(w.size + b.size for w, b in actor.layers)), numpy_vs_torch_max_err=worst,
    ),
)
out = ROOT / "bundles" / args.id
out.mkdir(parents=True, exist_ok=True)
(out / "policy.json").write_text(json.dumps(bundle))
shutil.copy(str(args.checkpoint).removesuffix(".zip") + ".zip", out / "checkpoint.zip")
shutil.copy(str(args.checkpoint).removesuffix(".zip") + "_vecnorm.pkl", out / "checkpoint_vecnorm.pkl")
print(f"exported {args.id}: {bundle['meta']['params']} params, {actor.steps/1e6:.1f}M steps, torch parity {worst:.2e}")
if args.make_current:
    cur = ROOT / "bundles" / "current"
    cur.mkdir(exist_ok=True)
    shutil.copy(out / "policy.json", cur / "policy.json")
    print("bundles/current updated; run `npm run build` in web/ to ship it")
