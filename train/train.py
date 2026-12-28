"""PPO training for the zombie motor controller.

  uv run python train.py --run walk01 --stage walk --steps 30e6
  uv run python train.py --run rec01 --stage recover --init runs/walk01/latest --steps 100e6
Resume the same run by passing --init runs/<run>/latest and the same --run.
Writes runs/<run>/{latest.zip, latest_vecnorm.pkl, ckpt_*.zip, progress.jsonl, config.json}.
"""
import argparse
import json
import os
import time
from pathlib import Path

import numpy as np
import torch
from stable_baselines3 import PPO
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.vec_env import VecNormalize

from zlab.vec import ChunkedVecEnv

ap = argparse.ArgumentParser()
ap.add_argument("--run", required=True)
ap.add_argument("--stage", default="walk")
ap.add_argument("--steps", type=float, default=30e6)
ap.add_argument("--workers", type=int, default=max(2, (os.cpu_count() or 4) - 2))
ap.add_argument("--per-worker", type=int, default=8)
ap.add_argument("--init", default=None, help="path prefix of a checkpoint (without .zip) to continue from")
ap.add_argument("--seed", type=int, default=1)
ap.add_argument("--body", default=None, help="generated body name in model/bodies (default: the v1 mannequin)")
ap.add_argument("--strength", type=float, default=1.0)
ap.add_argument("--strength-final", type=float, default=None, help="anneal motor strength toward this as fallen starts succeed")
ap.add_argument("--anneal-at", type=float, default=0.6, help="rise rate from fallen starts that triggers a strength step")
ap.add_argument("--lr", type=float, default=3e-4)
ap.add_argument("--save-every", type=float, default=2e6)
ap.add_argument("--env", default="{}", help="JSON overrides for the stage config, e.g. '{\"p_fallen_start\":0.3}'")
ap.add_argument("--log-std", type=float, default=None, help="reset exploration noise when continuing from --init")
args = ap.parse_args()

run = Path("runs") / args.run
run.mkdir(parents=True, exist_ok=True)
torch.set_num_threads(6)


class Progress(BaseCallback):
    def __init__(self):
        super().__init__()
        self.buf, self.t0, self.last_save, self.n0 = [], time.time(), 0, None
        self.strength, self.rise = args.strength, []

    def _save(self, tag):
        self.model.save(run / f"{tag}.zip")
        self.model.get_vec_normalize_env().save(str(run / f"{tag}_vecnorm.pkl"))

    def _on_step(self):
        for info in self.locals["infos"]:
            if "zstats" in info:
                self.buf.append(info["zstats"])
        return True

    def _on_rollout_end(self):
        n = self.num_timesteps
        if self.n0 is None:
            self.n0 = n - self.model.n_steps * self.model.n_envs
        if n - self.last_save >= args.save_every:
            self.last_save = n
            self._save("latest")
            self._save(f"ckpt_{n // 1_000_000:04d}M")
        if self.buf:
            row = {k: float(np.mean([b[k] for b in self.buf])) for k in self.buf[0]}
            self.rise += [b["end_up"] for b in self.buf if b["start_fallen"] > 0.5]
            rise_rate = float(np.mean(self.rise[-400:])) if self.rise else 0.0
            if args.strength_final is not None and len(self.rise) >= 400 and rise_rate > args.anneal_at and self.strength > args.strength_final:
                self.strength = max(args.strength_final, round(self.strength - 0.05, 3))
                self.training_env.venv.set_strength(self.strength)
                self.rise = []
                (run / "strength.txt").write_text(str(self.strength))
            row.update(strength=self.strength, rise_rate=rise_rate)
            row.update(steps=n, episodes=len(self.buf), sps=(n - self.n0) / (time.time() - self.t0), wall_s=time.time() - self.t0,
                       std=float(self.model.policy.log_std.exp().mean()))
            with open(run / "progress.jsonl", "a") as f:
                f.write(json.dumps(row) + "\n")
            print(f"{n/1e6:7.2f}M  len {row['length_s']:5.1f}s  up {row['up_frac']:.2f}  v_toward {row['v_toward']:+.2f}  touch {row['touch_frac']:.2f}  falls {row['falls']:.2f}  rise {row['rise_rate']:.2f}  str {row['strength']:.2f}  std {row['std']:.2f}  {row['sps']:.0f} sps", flush=True)
            self.buf = []


if __name__ == "__main__":
    venv = ChunkedVecEnv(args.stage, args.workers, args.per_worker, seed=args.seed, strength=args.strength, overrides=json.loads(args.env), body=args.body)
    n_steps = 256
    if args.init:
        venv = VecNormalize.load(args.init + "_vecnorm.pkl", venv)
        model = PPO.load(args.init + ".zip", env=venv, device="cpu", learning_rate=args.lr)
        reset = not Path(args.init).resolve().parent.samefile(run.resolve())
        if args.log_std is not None:
            with torch.no_grad():
                model.policy.log_std.fill_(args.log_std)
    else:
        venv = VecNormalize(venv, norm_obs=True, norm_reward=True, clip_obs=10.0, gamma=0.99)
        model = PPO(
            "MlpPolicy", venv, device="cpu", seed=args.seed, verbose=0,
            n_steps=n_steps, batch_size=4096, n_epochs=5, learning_rate=args.lr, gamma=0.99, gae_lambda=0.95,
            clip_range=0.2, ent_coef=0.0, vf_coef=0.5, max_grad_norm=0.5, target_kl=0.03,
            policy_kwargs=dict(net_arch=dict(pi=[256, 256], vf=[256, 256]), activation_fn=torch.nn.ELU, log_std_init=-1.0),
        )
        reset = True
    (run / "config.json").write_text(json.dumps(dict(vars(args), n_steps=model.n_steps, torch=torch.__version__), indent=1))
    cb = Progress()
    try:
        model.learn(total_timesteps=int(args.steps), callback=cb, reset_num_timesteps=reset)
    finally:
        cb.model = model
        cb._save("latest")
        venv.close()
