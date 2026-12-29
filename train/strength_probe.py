"""Is it strength or skill? Rises alone from the floor with a little more muscle, no training noise: python strength_probe.py ckpt body"""
import sys, numpy as np, torch
from zfast.env import BatchEnv
ck = torch.load(sys.argv[1], map_location="cpu", weights_only=False); W = {k: v.numpy() for k, v in ck["net"].items()}; mu, sd = ck["rms"]["mean"], np.sqrt(np.array(ck["rms"]["var"]) + 1e-8); idx = sorted({int(k.split(".")[1]) for k in W if k.startswith("pi.")})
for q in (dict(strength=1), dict(strength=1.15), dict(strength=1.4), dict(strength=1.8), dict(strength=1, assist=1, lev=.2), dict(strength=1, assist=1, lev=.4)):
    P = dict(ck["env_params"]); lev = q.pop("lev", 0); P.update(assist=0, push=0, chr_p=1, p_fallen=1, charge=0, p_crowd=0, episode_s=12, assist_test=0); P.update(q); e = BatchEnv([sys.argv[2]], 96, 3, 5, params=P); e.set_levels(lev); e.set_levels_chr(lev); o, _ = e.reset(); e.stats()
    for _ in range(599):
        x = np.clip((o - mu) / sd, -10, 10)
        for i in idx:
            x = x @ W[f"pi.{i}.weight"].T + W[f"pi.{i}.bias"]
            if i != idx[-1]: x = np.where(x > 0, x, np.expm1(np.minimum(x, 0)))
        o, *_ = e.step(x)
    s = e.stats()[0]; print(q, "help", lev, f"up {s['up'] / s['steps']:.0%} of the time, rose {s['ep_fallen_ok'] / max(s['ep_fallen'], 1):.0%}")
