"""PPO for the batched C environment.

  uv run python -m zfast.ppo --run NAME --bodies office_worker,nurse --envs 1024 --threads 12 --env '{"assist":1,"p_fallen":0.5}'

Continue from a checkpoint with --init runs/OTHER/latest.pt (new run) or --resume (same run).
Writes runs/NAME/{latest.pt, ckpt_XXXXM.pt, progress.jsonl, config.json}. While it runs, writing
runs/NAME/control.json, for example {"env": {"charge": 0.5}, "lr_max": 5e-4, "stop": false}, changes it live.
The actor sees only what the browser can compute; the critic also sees privileged state (zenv.c: privileged()).
"""
from __future__ import annotations

import argparse
import json
import math
import os
import signal
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn

from .env import BatchEnv, body_path
from .mirror import mirror_tables

RUNS = Path(__file__).resolve().parents[1] / "runs"


class RMS:
    def __init__(self, n):
        self.mean, self.var, self.count = np.zeros(n), np.ones(n), 1e-4

    def update(self, x):
        x = x.reshape(-1, x.shape[-1]).astype(np.float64)
        m, v, c = x.mean(0), x.var(0), len(x)
        d, t = m - self.mean, self.count + c
        self.var = (self.var * self.count + v * c + d * d * self.count * c / t) / t
        self.mean += d * c / t
        self.count = min(t, 5e7)  # keep adapting slowly as the curriculum moves

    def norm(self, x):
        return np.clip((x - self.mean.astype(np.float32)) / np.sqrt(self.var + 1e-8).astype(np.float32), -10, 10).astype(np.float32)


def mlp(sizes, out_gain):
    layers = []
    for i in range(len(sizes) - 1):
        l = nn.Linear(sizes[i], sizes[i + 1])
        nn.init.orthogonal_(l.weight, out_gain if i == len(sizes) - 2 else math.sqrt(2))
        nn.init.zeros_(l.bias)
        layers.append(l)
        if i < len(sizes) - 2:
            layers.append(nn.ELU())
    return nn.Sequential(*layers)


class ActorCritic(nn.Module):
    def __init__(self, nobs, npriv, nact, hidden_pi, hidden_v, std0):
        super().__init__()
        self.pi = mlp([nobs, *hidden_pi, nact], 0.01)
        self.v = mlp([nobs + npriv, *hidden_v, 1], 1.0)
        self.log_std = nn.Parameter(torch.full((nact,), math.log(std0)))


def logp(mu, log_std, a):
    return (-0.5 * ((a - mu) / log_std.exp()) ** 2 - log_std - 0.9189385332).sum(-1)


def save(path, net, opt, rms, prms, ret_rms, args, env, steps, extra=None):
    torch.save(dict(net=net.state_dict(), opt=opt.state_dict(), rms=vars(rms), prms=vars(prms), ret=vars(ret_rms), args=vars(args),
                    env_params=env.params, bodies=env.bodies, steps=steps, levels=env.levels(), extra=dict(extra or {}, level_chr=env.level_chr(), tlev=env.tlev(), tlk=env.tlk() if args.terrain else None, terrain=int(args.terrain))), str(path) + ".tmp")
    os.replace(str(path) + ".tmp", path)


def widen(ck, nobs):
    """Room for the 35 felt ground heights in a checkpoint that never had them: same behaviour until it learns to use them."""
    old = len(ck["rms"]["mean"])
    if old == nobs:
        return
    add = nobs - old
    ck["rms"]["mean"] = np.concatenate([ck["rms"]["mean"], np.zeros(add)]); ck["rms"]["var"] = np.concatenate([ck["rms"]["var"], np.full(add, 0.04)])
    w = ck["net"]["pi.0.weight"]; ck["net"]["pi.0.weight"] = torch.cat([w, torch.zeros(w.shape[0], add)], 1)
    w = ck["net"]["v.0.weight"]; ck["net"]["v.0.weight"] = torch.cat([w[:, :old], torch.zeros(w.shape[0], add), w[:, old:]], 1)  # the critic's private inputs come after


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    ap.add_argument("--bodies", default="office_worker")
    ap.add_argument("--envs", type=int, default=1024)
    ap.add_argument("--threads", type=int, default=12)
    ap.add_argument("--torch-threads", type=int, default=2)
    ap.add_argument("--horizon", type=int, default=32)
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--minibatches", type=int, default=4)
    ap.add_argument("--gamma", type=float, default=0.99)
    ap.add_argument("--lam", type=float, default=0.95)
    ap.add_argument("--clip", type=float, default=0.2)
    ap.add_argument("--ent", type=float, default=0.002)
    ap.add_argument("--kl", type=float, default=0.012)
    ap.add_argument("--lr", type=float, default=5e-4)
    ap.add_argument("--lr-max", type=float, default=1e-3)
    ap.add_argument("--lr-min", type=float, default=2e-5)
    ap.add_argument("--std0", type=float, default=0.5)
    ap.add_argument("--std-min", type=float, default=0.12)
    ap.add_argument("--hidden", default="256,256")
    ap.add_argument("--hidden-v", default="384,256")
    ap.add_argument("--steps", type=float, default=2e9)
    ap.add_argument("--save-every", type=float, default=10e6)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--init", default=None)
    ap.add_argument("--reset-std", type=float, default=None)
    ap.add_argument("--level", type=float, default=None, help="start assist level")
    ap.add_argument("--level-chr", type=float, default=None, help="start harness level for episodes as its own character")
    ap.add_argument("--terrain", type=int, default=0, help="1: uneven, climbable, changing ground, and 35 felt heights after the usual inputs. A flat-floor checkpoint is widened and starts blind to them")
    ap.add_argument("--tlev", type=float, default=None, help="start difficulty of the ground, 0 to 1; it then follows each world's success")
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--mirror", type=int, default=0, help="1: left-right data augmentation (symmetric bodies only)")
    ap.add_argument("--env", default="{}")
    ap.add_argument("--anneal", default="{}", help='settings that move in a straight line while training: {"cr_press": [0, 0.7, 5, 25]} goes from 0 to 0.7 between 5 and 25 million steps of this run')
    ap.add_argument("--keep", type=int, default=5, help="keep every Nth save as ckpt_XXXXXM.pt")
    ap.add_argument("--device", default="mps" if torch.backends.mps.is_available() else "cpu", help="network updates; rollouts always run on the CPU")
    args = ap.parse_args()

    run = RUNS / args.run
    run.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(args.torch_threads)
    torch.manual_seed(args.seed)
    dev = torch.device(args.device)
    bodies = args.bodies.split(",")
    ck = None
    if args.resume and (run / "latest.pt").exists():
        args.init = str(run / "latest.pt")
    if args.init:
        ck = torch.load(args.init if args.init.endswith(".pt") else args.init + ".pt", map_location="cpu", weights_only=False)
    params = dict(ck["env_params"]) if ck else {}
    params.update(json.loads(args.env))
    env = BatchEnv(bodies, args.envs, args.threads, seed=args.seed, params={k: v for k, v in params.items() if k in BatchEnvParams()}, terrain=bool(args.terrain))
    N, T = args.envs, args.horizon
    hp, hv = [int(x) for x in args.hidden.split(",")], [int(x) for x in args.hidden_v.split(",")]
    if ck:
        hp = [int(x) for x in ck["args"]["hidden"].split(",")]; hv = [int(x) for x in ck["args"]["hidden_v"].split(",")]
        args.hidden, args.hidden_v = ck["args"]["hidden"], ck["args"]["hidden_v"]
    net = ActorCritic(env.nobs, env.npriv, env.nact, hp, hv, args.std0).to(dev)
    opt = torch.optim.Adam(net.parameters(), lr=args.lr, eps=1e-5)
    rms, prms, ret_rms = RMS(env.nobs), RMS(env.npriv), RMS(1)
    steps = 0
    if ck:
        widen(ck, env.nobs)
        net.load_state_dict(ck["net"])
        for r, k in ((rms, "rms"), (prms, "prms"), (ret_rms, "ret")):
            r.__dict__.update(ck[k])
        env.set_levels(float(np.mean(ck["levels"])))
        if args.resume:
            opt.load_state_dict(ck["opt"]); steps = ck["steps"]
        else:
            rms.count = min(rms.count, 5e6); ret_rms.count = min(ret_rms.count, 5e6); prms.count = min(prms.count, 5e6)
        if args.reset_std:
            with torch.no_grad():
                net.log_std.fill_(math.log(args.reset_std))
    if args.level is not None:
        env.set_levels(args.level)
    env.set_levels_chr(args.level_chr if args.level_chr is not None else (ck or {}).get("extra", {}).get("level_chr", float(env.levels().mean())))
    if args.terrain:
        env.set_tlev(args.tlev if args.tlev is not None else (ck or {}).get("extra", {}).get("tlev", 0.1))
        old_k = (ck or {}).get("extra", {}).get("tlk")
        if args.tlev is None and ck:
            t_ = ck["extra"].get("tlev", 0.1); env.tlk(old_k or [t_, 0.6 * t_, t_, 0.7 * t_, 0.85 * t_])
    mt = [torch.as_tensor(x) for x in mirror_tables(body_path(bodies[0]))] if args.mirror else None
    (run / "config.json").write_text(json.dumps(dict(vars(args), env_params=env.params), indent=1))
    lr = args.lr
    anneal = json.loads(args.anneal)

    def on_schedule(done):  # done: steps of this run
        for k, (v0, v1, a, b) in anneal.items():
            x = min(max((done / 1e6 - a) / max(b - a, 1e-9), 0.0), 1.0)
            env.set(**{k: v0 + (v1 - v0) * x})

    run0 = steps
    on_schedule(0)
    obs, priv = env.reset()
    ret_acc = np.zeros(N)
    O = np.zeros((T, N, env.nobs), np.float32); PV = np.zeros((T, N, env.npriv), np.float32)
    A = np.zeros((T, N, env.nact), np.float32); LP = np.zeros((T, N), np.float32); MU = np.zeros((T, N, env.nact), np.float32)
    RW = np.zeros((T, N), np.float32); DN = np.zeros((T, N), np.uint8); V = np.zeros((T + 1, N), np.float32); TV = np.zeros((T, N), np.float32)
    t0, s0, last_save, it, tsim = time.time(), steps, steps, 0, 0.0
    agg = []
    cpu = torch.device("cpu")
    control = run / "control.json"
    ctl_seen = control.stat().st_mtime if control.exists() else 0

    import copy
    cnet = copy.deepcopy(net).to("cpu")

    def value(o, p):
        with torch.no_grad():
            return cnet.v(torch.cat([torch.from_numpy(o), torch.from_numpy(p)], -1))[..., 0].numpy()

    if ck is None:
        rms.update(obs); prms.update(priv)
    asked = []  # kill PID saves first, so stopping a run never loses work
    signal.signal(signal.SIGTERM, lambda *_: asked.append(1))
    while steps < args.steps and not asked:
        ts = time.time()
        with torch.no_grad():
            for a_, b_ in zip(cnet.parameters(), net.parameters()):
                a_.copy_(b_)
        std = cnet.log_std.detach().exp().numpy()
        for t in range(T):
            on, pn = rms.norm(obs), prms.norm(priv)
            with torch.no_grad():
                mu = cnet.pi(torch.from_numpy(on)).numpy()
            V[t] = value(on, pn)
            a = mu + std * np.random.standard_normal(mu.shape).astype(np.float32)
            O[t], PV[t], A[t], MU[t] = obs, priv, a, mu
            LP[t] = (-0.5 * ((a - mu) / std) ** 2 - np.log(std) - 0.9189385332).sum(-1)
            obs, priv, r, d = env.step(a)
            RW[t], DN[t] = r, d
            ret_acc = ret_acc * args.gamma + r
            ret_rms.update(ret_acc[:, None])
            ret_acc[d > 0] = 0
            tr = np.nonzero(d == 2)[0]
            TV[t] = 0
            if len(tr):
                TV[t, tr] = value(rms.norm(env.tobs[tr]), prms.norm(env.tpriv[tr]))
        V[T] = value(rms.norm(obs), prms.norm(priv))
        tsim += time.time() - ts
        steps += N * T
        rs = 1.0 / math.sqrt(ret_rms.var[0] + 1e-8)
        # value targets are in units of the running return std
        adv, last = np.zeros((T, N), np.float32), np.zeros(N, np.float32)
        for t in reversed(range(T)):
            nd = (DN[t] == 0).astype(np.float32)
            nxt = V[t + 1] * nd + TV[t]
            delta = RW[t] * rs + args.gamma * nxt - V[t]
            last = delta + args.gamma * args.lam * nd * last
            adv[t] = last
        R = adv + V[:T]
        on, pn = rms.norm(O).reshape(N * T, -1), prms.norm(PV).reshape(N * T, -1)
        bo, bp, ba, blp, bmu = (torch.from_numpy(x.reshape(N * T, *x.shape[2:]) if x.ndim > 2 or x.shape[0] == T else x) for x in (on, pn, A, LP, MU))
        badv, bR, bV = torch.from_numpy(adv.reshape(-1)), torch.from_numpy(R.reshape(-1)), torch.from_numpy(V[:T].reshape(-1).copy())
        badv = (badv - badv.mean()) / (badv.std() + 1e-8)
        if mt is not None:  # mirrored copies of every sample: raw observations are mirrored, then normalised
            oi, os_, ai, as_, pi_, ps = mt
            Om = O.reshape(N * T, -1)[:, oi.numpy()] * os_.numpy()
            bom = torch.from_numpy(rms.norm(Om)); bam = ba[:, ai] * as_
            bpm = torch.from_numpy(prms.norm(PV.reshape(N * T, -1)[:, pi_.numpy()] * ps.numpy()))
        old_ls = torch.from_numpy(np.log(std)).to(dev)
        bo, bp, ba, blp, bmu, badv, bR, bV = (x.to(dev) for x in (bo, bp, ba, blp, bmu, badv, bR, bV))
        if mt is not None:
            bom, bam, bpm = bom.to(dev), bam.to(dev), bpm.to(dev)
        n = N * T
        mb = n // args.minibatches
        kls, vls, stop = [], [], False
        for ep in range(args.epochs):
            perm = torch.randperm(n, device=dev)
            for k in range(args.minibatches):
                ix = perm[k * mb : (k + 1) * mb]
                o, p, a, lp0, ad, rt, v0, m0 = bo[ix], bp[ix], ba[ix], blp[ix], badv[ix], bR[ix], bV[ix], bmu[ix]
                if mt is not None:
                    o, p, a = torch.cat([o, bom[ix]]), torch.cat([p, bpm[ix]]), torch.cat([a, bam[ix]])
                    lp0, ad, rt, v0 = lp0.repeat(2), ad.repeat(2), rt.repeat(2), v0.repeat(2)
                mu, ls = net.pi(o), net.log_std
                ratio = (logp(mu, ls, a) - lp0).clamp(-20, 20).exp()
                pl = -torch.min(ratio * ad, ratio.clamp(1 - args.clip, 1 + args.clip) * ad).mean()
                v = net.v(torch.cat([o, p], -1))[..., 0]
                vc = v0 + (v - v0).clamp(-args.clip * 5, args.clip * 5)
                vl = torch.max((v - rt) ** 2, (vc - rt) ** 2).mean()
                bound = ((mu.abs() - 1.0).clamp(min=0) ** 2).mean()  # keep means inside the motor range
                loss = pl + 0.5 * vl - args.ent * ls.sum() + 0.5 * bound
                opt.zero_grad(set_to_none=True)
                loss.backward()
                nn.utils.clip_grad_norm_(net.parameters(), 1.0)
                with torch.no_grad():
                    mm, ols = mu[: len(m0)], old_ls
                    kl = (ls - ols + (ols.exp() ** 2 + (m0 - mm) ** 2) / (2 * ls.exp() ** 2) - 0.5).sum(-1).mean().item()
                kls.append(kl); vls.append(vl.item())
                if kl > args.kl * 2.0:
                    lr = max(lr / 1.5, args.lr_min)
                elif 0 < kl < args.kl * 0.5:
                    lr = min(lr * 1.3, args.lr_max)
                for g in opt.param_groups:
                    g["lr"] = lr
                opt.step()
                with torch.no_grad():
                    net.log_std.clamp_(math.log(args.std_min), math.log(1.0))
        rms.update(O[::4]); prms.update(PV[::4])
        it += 1
        agg.append((np.mean(kls), np.mean(vls)))
        if it % 20 == 0:
            rows = env.stats()
            wall = time.time() - t0
            out = dict(steps=steps, sps=(steps - s0) / wall, wall_s=round(wall), lr=lr, std=float(std.mean()), kl=float(np.mean([x[0] for x in agg])),
                       vloss=float(np.mean([x[1] for x in agg])), level=float(env.levels().mean()), sim_frac=tsim / wall, bodies={})
            agg = []
            for b, s in zip(bodies, rows):
                q = lambda a, c: float(a / c) if c else None
                n_ = max(s["steps"], 1)
                lv = env.levels()[env.which == bodies.index(b)].mean()
                e = dict(level=float(lv), up=q(s["up"], n_), gate=q(s["gate"], n_), v=q(s["v_toward"], n_), cmd=q(s["cmd"], n_), touch=q(s["touch"], n_), rew=q(s["rew"], n_),
                         stand_ok=q(s["ep_stand_ok"], s["ep_stand"]), rise_ok=q(s["ep_fallen_ok"], s["ep_fallen"]), rise0=q(s["ep_test_ok"], s["ep_test"]), n0=s["ep_test"], own=q(s["ep_chr_ok"], s["ep_chr"]), n_own=s["ep_chr"], l_own=q(s["ep_lchr"], s["eps"]),
                         falls=q(s["ep_falls"], s["eps"]), tlev=q(s["tlev"], s["eps"]), t_ok=q(s["ep_t_ok"], s["ep_t"]), tmax=q(s["tmax"], s["eps"]), wkg=q(s["pwr"], n_), burst=q(s["pwr_hi"], n_), rise_t=q(s["rise_t"], s["rise_n"]), bad=s["bad"],
                         cad_l=q(s["steps_l"], n_ * 0.02), cad_r=q(s["steps_r"], n_ * 0.02), knee_l=q(s["knee_l"], s["steps_l"]), knee_r=q(s["knee_r"], s["steps_r"]),
                         air_l=q(s["air_l"], s["steps_l"]), air_r=q(s["air_r"], s["steps_r"]), **{k: q(s[k], n_) for k in s if k.startswith("r_")})
                out["bodies"][b] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in e.items()}
                z = lambda x, f="{:.2f}": "  - " if x is None else f.format(x)
                print(f"{steps/1e6:7.1f}M {b[:12]:12s} L {z(e['level'])} up {z(e['up'])} rise {z(e['rise_ok'])} rise0 {z(e['rise0'])} ({int(e['n0'])}) own {z(e['own'])} ({int(e['n_own'])}) Lo {z(e['l_own'])} stand {z(e['stand_ok'])} v {z(e['v'])}/{z(e['cmd'])} falls {z(e['falls'])} T {z(e['tlev'])} t_ok {z(e['t_ok'])} hi {z(e['tmax'])} t_up {z(e['rise_t'],'{:.1f}')} knee {z(e['knee_l'])}/{z(e['knee_r'])} cad {z(e['cad_l'])}/{z(e['cad_r'])} W/kg {z(e['wkg'],'{:.1f}')} burst {z(e['burst'],'{:.3f}')} rew {z(e['rew'])} | std {out['std']:.2f} kl {out['kl']:.3f} lr {lr:.0e} {out['sps']/1e3:.0f}k sps", flush=True)
            if args.terrain and it % 200 == 0:
                print("ground (broken, blocks, rubble, walls, mixed):", env.tlk(), flush=True)
            with open(run / "progress.jsonl", "a") as f:
                f.write(json.dumps(out) + "\n")
            on_schedule(steps - run0)
            if control.exists() and control.stat().st_mtime != ctl_seen:
                ctl_seen = control.stat().st_mtime
                try:
                    c = json.loads(control.read_text())
                    env.set(**c.get("env", {}))
                    for k in c.get("env", {}):
                        anneal.pop(k, None)  # a live change wins over the schedule
                    for k in ("lr_max", "lr_min", "kl", "ent", "std_min", "epochs"):
                        if k in c:
                            setattr(args, k, c[k])
                    if "level" in c:
                        env.set_levels(float(c["level"]))
                    print("control:", json.dumps(c), flush=True)
                    if c.get("stop"):
                        break
                except Exception as ex:  # a half-written file must not kill a long run
                    print("control.json ignored:", ex, flush=True)
        if steps - last_save >= args.save_every:
            last_save = steps
            save(run / "latest.pt", net, opt, rms, prms, ret_rms, args, env, steps)
            if (steps // int(args.save_every)) % args.keep == 0:
                save(run / f"ckpt_{steps // 1_000_000:05d}M.pt", net, opt, rms, prms, ret_rms, args, env, steps)
    save(run / "latest.pt", net, opt, rms, prms, ret_rms, args, env, steps)
    env.close()


def BatchEnvParams():
    from .env import lib
    L = lib()
    return {L.zs_param_name(i).decode() for i in range(L.zs_nparam())}


if __name__ == "__main__":
    main()
