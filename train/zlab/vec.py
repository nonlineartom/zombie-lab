"""Chunked vector env: each worker process steps several environments per message.

SubprocVecEnv pays one pipe round trip per environment per step, which dominates for a
sub-millisecond simulator. Here the cost is one round trip per worker.
"""
from __future__ import annotations

import multiprocessing as mp

import numpy as np
from stable_baselines3.common.vec_env.base_vec_env import VecEnv


def _worker(conn, stage, seeds, strength, overrides, body=None):
    from .env import ZombieEnv

    envs = [ZombieEnv(stage=stage, seed=s, strength=strength, overrides=overrides, body=body) for s in seeds]
    k = len(envs)
    obs = np.zeros((k, envs[0].observation_space.shape[0]), np.float32)
    rew = np.zeros(k, np.float32)
    done = np.zeros(k, bool)
    try:
        while True:
            cmd, arg = conn.recv()
            if cmd == "step":
                infos = []
                for i, e in enumerate(envs):
                    o, r, term, trunc, info = e.step(arg[i])
                    if term or trunc:
                        info["terminal_observation"] = o
                        info["TimeLimit.truncated"] = bool(trunc and not term)
                        o, _ = e.reset()
                    obs[i], rew[i], done[i] = o, r, term or trunc
                    infos.append(info)
                conn.send((obs.copy(), rew.copy(), done.copy(), infos))
            elif cmd == "reset":
                for i, e in enumerate(envs):
                    obs[i], _ = e.reset()
                conn.send(obs.copy())
            elif cmd == "strength":
                for e in envs:
                    e.set_strength(arg)
                conn.send(True)
            elif cmd == "close":
                break
    finally:
        conn.close()


class ChunkedVecEnv(VecEnv):
    def __init__(self, stage: str, n_workers: int, envs_per_worker: int, seed: int = 0, strength: float = 1.0, overrides: dict | None = None, body: str | None = None):
        from .env import ZombieEnv

        probe = ZombieEnv(stage=stage, body=body)
        self.k = envs_per_worker
        super().__init__(n_workers * envs_per_worker, probe.observation_space, probe.action_space)
        ctx = mp.get_context("spawn")
        self.conns, self.procs = [], []
        for w in range(n_workers):
            a, b = ctx.Pipe()
            seeds = [seed * 100_000 + w * 1000 + i for i in range(envs_per_worker)]
            p = ctx.Process(target=_worker, args=(b, stage, seeds, strength, overrides, body), daemon=True)
            p.start()
            b.close()
            self.conns.append(a)
            self.procs.append(p)

    def step_async(self, actions):
        for w, c in enumerate(self.conns):
            c.send(("step", actions[w * self.k : (w + 1) * self.k]))

    def step_wait(self):
        res = [c.recv() for c in self.conns]
        obs = np.concatenate([r[0] for r in res])
        rew = np.concatenate([r[1] for r in res])
        done = np.concatenate([r[2] for r in res])
        infos = [i for r in res for i in r[3]]
        return obs, rew, done, infos

    def reset(self):
        for c in self.conns:
            c.send(("reset", None))
        return np.concatenate([c.recv() for c in self.conns])

    def set_strength(self, s: float):
        for c in self.conns:
            c.send(("strength", s))
        [c.recv() for c in self.conns]

    def close(self):
        for c in self.conns:
            try:
                c.send(("close", None))
            except Exception:
                pass
        for p in self.procs:
            p.join(timeout=2)

    # minimal VecEnv plumbing
    def get_attr(self, attr_name, indices=None):
        return [None] * self.num_envs

    def set_attr(self, attr_name, value, indices=None):
        pass

    def env_method(self, method_name, *method_args, indices=None, **method_kwargs):
        return [None] * self.num_envs

    def env_is_wrapped(self, wrapper_class, indices=None):
        return [False] * self.num_envs

    def seed(self, seed=None):
        return [None] * self.num_envs
