"""The test course: as itself, no help, no training noise, starts on its feet or on the floor, ground at fixed difficulties with collapses on.
  python terrain_eval.py ckpt.pt[,ckpt2.pt] body[,body] [--n 128] [--levels 0,.25,.5,.75,1]
came: within reach of the player at some point or 60 % of the way it was asked to go. up: share of the time on its feet (belly down for a crawler). Same worlds for every controller."""
import argparse, json
import numpy as np, torch
from zfast.env import BatchEnv
from zfast.ppo import widen
ap = argparse.ArgumentParser(); ap.add_argument("cks"); ap.add_argument("bodies"); ap.add_argument("--n", type=int, default=128); ap.add_argument("--levels", default="0,.25,.5,.75,1"); ap.add_argument("--set", default="{}"); ap.add_argument("--threads", type=int, default=3); a = ap.parse_args()
for ckf in a.cks.split(","):
    ck = torch.load(ckf, map_location="cpu", weights_only=False); flat = len(ck["rms"]["mean"])
    for b in a.bodies.split(","):
        out = []
        for L in [float(x) for x in a.levels.split(",")]:
            P = dict(ck["env_params"]); P.update(dr_mass=0, dr_pd=0, dr_damp=0, dr_sol=0, dr_touch=0, dr_delay=0, fric_lo=0.7, fric_hi=1.2, assist=0, push=0, chr_p=1, p_crouch=0, p_bear=0, p_fallen=0.3, charge=0, p_crowd=0, t_flat=0 if L else 1, t_up=0, t_dn=0, t_event=.35, t_loose=.25, episode_s=15, t_high=.62, t_tilt=.24); P.update(json.loads(a.set))
            e = BatchEnv([b], a.n, a.threads, 77, params=P, terrain=True)
            if not hasattr(e, "nobs"): raise SystemExit
            if flat != e.nobs and "w" not in ck: widen(ck, e.nobs)
            W = {k: v.numpy() for k, v in ck["net"].items()}; mu, sd = ck["rms"]["mean"], np.sqrt(np.array(ck["rms"]["var"]) + 1e-8); idx = sorted({int(k.split(".")[1]) for k in W if k.startswith("pi.")})
            e.set_tlev(L); e.set_tlev(L); o, _ = e.reset(); e.stats()
            for _ in range(750):
                x = np.clip((o - mu) / sd, -10, 10)
                for i in idx:
                    x = x @ W[f"pi.{i}.weight"].T + W[f"pi.{i}.bias"]
                    if i != idx[-1]: x = np.where(x > 0, x, np.expm1(np.minimum(x, 0)))
                o, *_ = e.step(x)
            s = e.stats()[0]; n = max(s["steps"], 1); t = s["ep_t"] or s["eps"]; ok = s["ep_t_ok"] if L else s["ep_dist_ok"]
            out.append(f"{L:4.2f}: came {ok / max(t, 1):4.0%} up {s['up'] / n:4.0%} falls {s['ep_falls'] / max(s['eps'], 1):.1f} v {s['v_toward'] / n:.2f}/{s['cmd'] / n:.2f}"); e.close()
        print(f"{b:14s} {ckf.split('runs/')[-1][:34]:34s} " + " | ".join(out), flush=True)
