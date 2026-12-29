"""Run an exported controller (bundles/<id>/policy.json) natively: the same file, observation and maths as the browser."""
from __future__ import annotations

import base64
import json
from pathlib import Path

import numpy as np

from .core import ROOT, Lab


def bundle_path(ref: str) -> Path:
    p = Path(ref)
    return p if p.suffix == ".json" else ROOT / "bundles" / ref / "policy.json"


def body_file(body: str | None) -> Path:
    return ROOT / "model" / "lab.xml" if body in (None, "v1") else ROOT / "model" / "bodies" / f"{body}.xml"


class BundleActor:
    def __init__(self, ref: str):
        self.b = b = json.loads(bundle_path(ref).read_text())
        f = lambda s, shape: np.frombuffer(base64.b64decode(s), "<f4").reshape(shape)
        self.layers = [(f(l["w_b64"], (l["out"], l["in"])), f(l["b_b64"], (l["out"],))) for l in b["layers"]]
        self.mean, self.std = np.array(b["obs_mean"], np.float32), np.array(b["obs_std"], np.float32)
        self.clip, self.activation = b["obs_clip"], b["activation"]
        self.obs_version = b.get("obs_version", 1)
        self.bodies = b.get("bodies") or [b.get("body")]
        self.id, self.speed = b["policy_id"], b["speed_cmd"]

    def __call__(self, obs):
        x = np.clip((obs.astype(np.float32) - self.mean) / self.std, -self.clip, self.clip).astype(np.float32)
        for i, (w, b) in enumerate(self.layers):
            x = w @ x + b
            if i < len(self.layers) - 1:
                x = np.where(x > 0, x, np.expm1(x)) if self.activation == "elu" else np.tanh(x) if self.activation == "tanh" else np.maximum(x, 0)
        return x

    def lab(self, body: str | None = None) -> Lab:
        """A fresh world for this controller, with its action filter set."""
        body = body if body is not None else self.bodies[0]
        lab = Lab(body_file(body), obs_version=self.obs_version)
        lab.action_filter = float(self.b.get("action_filter", 0.0))
        lab.vig_muscle = float(self.b.get("vig_muscle", 0.0))
        lab.limp_flex = float(self.b.get("limp_flex", 0.0))
        lab.stun = float(self.b.get("stun", 0.0))
        lab.feeble = float(self.b.get("feeble", 0.0))
        lab.stoop_share = float(self.b.get("stoop", 0.0))
        if self.b.get("terrain"):
            lab.feels = 35 if self.b["terrain"] is True else int(self.b["terrain"]); lab.obs_dim += lab.feels
        if lab.obs_dim != self.b["obs_dim"]:
            raise ValueError(f"{self.id} does not fit body {body}")
        return lab


def set_context(lab: Lab, limbs=(1, 1, 1, 1), lean=0.3, reach=0.5, vigour=0.5, neck=0.3, spine=1.0, slack=0.0, side=0.0) -> None:
    """Limb strengths (left arm, right arm, left leg, right leg) and neck strength 0..1, lean in rad, reach and vigour 0..1. obs v2 controllers only."""
    if lab.obs_version != 2:
        return
    s = [float(v) if lab.has_limb[k] else 0.0 for k, v in enumerate(limbs)]
    lab.ctx[:8] = [*s, neck, lean, reach, vigour]
    lab.set_strengths([*s, neck])
    share = getattr(lab, "stoop_share", 0.0)
    lab.stoop, lab.side = share * lean, float(side) if share > 0 else 0.0
    lab.spine, lab.slack = float(spine), float(slack)  # dead weight: only for controllers trained with it (bundle field "tone")
