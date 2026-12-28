"""Start a body's controller from another body's trained one, matching motors and touch sensors by name.

  uv run python -m zfast.port runs/t1_family/latest.pt one_arm runs/seed/one_arm_from_family.pt [--from-body office_worker]

Inputs and motors the new body lacks are dropped; any it has and the source lacks start at zero. Weights only: no motion is copied.
"""
import argparse

import mujoco
import numpy as np
import torch

from .env import body_path

ap = argparse.ArgumentParser()
ap.add_argument("src"); ap.add_argument("body"); ap.add_argument("dst"); ap.add_argument("--from-body", default=None)
a = ap.parse_args()
ck = torch.load(a.src, map_location="cpu", weights_only=False)


def names(body):
    m = mujoco.MjModel.from_xml_path(str(body_path(body)))
    act = [m.actuator(i).name for i in range(m.nu - 2)]
    obs = [f"base{i}" for i in range(10)] + [f"{k}:{n}" for k in ("q", "qd", "prev") for n in act] + [m.sensor(i).name for i in range(m.nsensor)]
    return act, obs + [f"task{i}" for i in range(8)] + [f"ctx{i}" for i in range(11)]


(sa, so), (da, do) = names(a.from_body or ck["bodies"][0]), names(a.body)
assert len(so) == len(ck["rms"]["mean"]), "source checkpoint does not match its body file"
npriv = len(ck["prms"]["mean"])


def take(v, src, dst, axis, fill=0.0):
    v = np.asarray(v)
    out = np.full([len(dst) if i == axis else s for i, s in enumerate(v.shape)], fill, v.dtype)
    for i, n in enumerate(dst):
        if n in src:
            out[(slice(None),) * axis + (i,)] = v[(slice(None),) * axis + (src.index(n),)]
    return out


net, last = ck["net"], max(int(k.split(".")[1]) for k in ck["net"] if k.startswith("pi."))
pv = [f"priv{i}" for i in range(npriv)]
t = lambda x: torch.from_numpy(np.ascontiguousarray(x))
net["pi.0.weight"] = t(take(net["pi.0.weight"], so, do, 1))
net["v.0.weight"] = t(take(net["v.0.weight"], so + pv, do + pv, 1))
net[f"pi.{last}.weight"], net[f"pi.{last}.bias"] = t(take(net[f"pi.{last}.weight"], sa, da, 0)), t(take(net[f"pi.{last}.bias"], sa, da, 0))
net["log_std"] = t(take(net["log_std"], sa, da, 0, float(net["log_std"].mean())))
ck["rms"]["mean"], ck["rms"]["var"] = take(ck["rms"]["mean"], so, do, 0), take(ck["rms"]["var"], so, do, 0, 1.0)
ck["bodies"], ck["opt"] = [a.body], None
torch.save(ck, a.dst)
print(f"ported {sum(n in so for n in do)}/{len(do)} inputs and {sum(n in sa for n in da)}/{len(da)} motors to {a.body}")
