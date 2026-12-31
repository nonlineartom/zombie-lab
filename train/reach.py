"""If you stand still 3 to 6 m away, does it get to you? python reach.py ckpt[,ckpt] body[,body] [--levels .4,.8] [--kinds 2,4,0] [--n 96] [--threads 2]
Per kind of ground (1 broken 2 blocks 3 rubble 4 walls 5 mixed 0 any): share that have reached arm's length within 15 and 30 s, and the median time. Falls included; no help, collapses on."""
import argparse, json, mujoco, numpy as np, torch
from zfast.env import BatchEnv, compile_model, body_path
from zfast.ppo import widen
ap = argparse.ArgumentParser(); ap.add_argument("cks"); ap.add_argument("bodies"); ap.add_argument("--levels", default=".4,.8"); ap.add_argument("--kinds", default="2,4,0"); ap.add_argument("--n", type=int, default=96); ap.add_argument("--threads", type=int, default=2); ap.add_argument("--set", default="{}"); a = ap.parse_args()
NAME = ["any", "broken", "blocks", "rubble", "walls", "mixed"]
for f in a.cks.split(","):
    ck = torch.load(f, map_location="cpu", weights_only=False); W = {k: v.numpy() for k, v in ck["net"].items()}; mu, sd = ck["rms"]["mean"], np.sqrt(np.array(ck["rms"]["var"]) + 1e-8); idx = sorted({int(k.split(".")[1]) for k in W if k.startswith("pi.")})
    for b in a.bodies.split(","):
        out = []
        for k in [int(x) for x in a.kinds.split(",")]:
            for L in [float(x) for x in a.levels.split(",")]:
                P = dict(ck["env_params"]); P.update(dr_mass=0, dr_pd=0, dr_damp=0, dr_sol=0, dr_touch=0, dr_delay=0, fric_lo=0.7, fric_hi=1.2, assist=0, push=0, chr_p=1, p_crouch=0, p_bear=0, p_fallen=0, charge=0, p_crowd=0, t_flat=0, t_up=0, t_dn=0, episode_s=40, t_kind=k, bot_still=1, t_event=.35, t_loose=.25, t_tough=0); P.update(json.loads(a.set))
                e = BatchEnv([b], a.n, a.threads, 41, params=P, terrain=True); e.set_tlev(L); e.set_tlev(L); o, _ = e.reset()
                if len(mu) != e.nobs: widen(ck, e.nobs); W = {k_: v.numpy() for k_, v in ck["net"].items()}; mu, sd = ck["rms"]["mean"], np.sqrt(np.array(ck["rms"]["var"]) + 1e-8)
                m = e_m = compile_model(body_path(b), True); g = m.geom("abdomen").id; arm = max([abs(m.body(f'{q}_forearm').pos[2]) + abs(m.body(f'{q}_hand').pos[2]) + .1 for q in 'lr' if mujoco.mj_name2id(m, 1, f'{q}_forearm') >= 0] or [0]); near = max(max(.75, m.geom_size[g][0] + .42) + .1, .9 * arm + .22);  # arm's length from his skin
                nT = e.nobs - 51 - 11 - 1 - 3 - 1; hit = np.full(a.n, np.inf); live = np.ones(a.n, bool)
                far0 = o[:, nT] * 8 + .45
                for t in range(1500):
                    x = np.clip((o - mu) / sd, -10, 10)
                    for i in idx:
                        x = x @ W[f"pi.{i}.weight"].T + W[f"pi.{i}.bias"]; x = x if i == idx[-1] else np.where(x > 0, x, np.expm1(np.minimum(x, 0)))
                    o, _, _, dn = e.step(x); live &= dn == 0; dist = o[:, nT] * 8 + .45; hit = np.where(live & (dist < near) & np.isinf(hit), t / 50, hit)
                ok = (far0 > 3) & (far0 < 6.5); h = hit[ok]; med = np.median(h) if np.isfinite(np.median(h)) else np.nan
                out.append(f"{NAME[k]} {L:g}: {(h < 15).mean():.0%}/{(h < 30).mean():.0%} {med:.0f}s"); e.close()
        print(f"{b:13s} {f.split('runs/')[-1][:30]:30s} n~{ok.sum()} | " + " | ".join(out), flush=True)
