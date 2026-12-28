"""Load a trained checkpoint as a plain deterministic actor (numpy float32), as the browser runs it."""
from __future__ import annotations

import pickle
from pathlib import Path

import numpy as np
import torch
from stable_baselines3 import PPO


class Actor:
    def __init__(self, prefix: str):
        prefix = str(prefix).removesuffix(".zip")
        model = PPO.load(prefix + ".zip", device="cpu")
        with open(prefix + "_vecnorm.pkl", "rb") as f:
            vn = pickle.load(f)
        self.mean = vn.obs_rms.mean.astype(np.float32)
        self.std = np.sqrt(vn.obs_rms.var + vn.epsilon).astype(np.float32)
        self.clip = float(vn.clip_obs)
        pol = model.policy
        linears = [l for l in pol.mlp_extractor.policy_net if isinstance(l, torch.nn.Linear)] + [pol.action_net]
        self.layers = [(l.weight.detach().numpy().astype(np.float32), l.bias.detach().numpy().astype(np.float32)) for l in linears]
        act = pol.mlp_extractor.policy_net[1].__class__.__name__.lower()
        assert act in ("elu", "tanh", "relu"), act
        self.activation = act
        self.steps = int(model.num_timesteps)
        self.prefix = prefix
        self._torch = pol

    def __call__(self, obs: np.ndarray) -> np.ndarray:
        x = np.clip((obs.astype(np.float32) - self.mean) / self.std, -self.clip, self.clip).astype(np.float32)
        for i, (w, b) in enumerate(self.layers):
            x = w @ x + b
            if i < len(self.layers) - 1:
                x = np.tanh(x) if self.activation == "tanh" else np.maximum(x, 0) if self.activation == "relu" else np.where(x > 0, x, np.expm1(x))
        return x

    def torch_action(self, obs: np.ndarray) -> np.ndarray:
        x = np.clip((obs.astype(np.float32) - self.mean) / self.std, -self.clip, self.clip)
        with torch.no_grad():
            return self._torch.get_distribution(torch.as_tensor(x[None])).distribution.mean[0].numpy()
