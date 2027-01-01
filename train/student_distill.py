"""Distil a student MLP on teacher + student physical state distributions (DAgger).
Supports both exported bundle JSONs and zfast .pt checkpoints, optional terrain=True,
PyTorch MPS/CPU training, ridge-pruning init, and preserving p_bear/feeble/body metadata.
"""
import os
for k in ["VECLIB_MAXIMUM_THREADS", "OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"]:
    os.environ[k] = "1"
import argparse, base64, hashlib, json, time
from datetime import datetime, timezone
from pathlib import Path
import numpy as np
import torch
import torch.nn as nn
from zlab.bundle import BundleActor, bundle_path
from zfast.env import BatchEnv, ROOT

parser = argparse.ArgumentParser()
parser.add_argument("--name", default="lite")
parser.add_argument("--teacher", default="family_preview", help="bundle id/json or .pt checkpoint path")
parser.add_argument("--out", default=None, help="output directory (default: evidence/student/<name>)")
parser.add_argument("--hidden", default="176,128")
parser.add_argument("--seed", type=int, default=791)
parser.add_argument("--passes", type=int, default=8)
parser.add_argument("--steps", type=int, default=512)
parser.add_argument("--envs", type=int, default=256)
parser.add_argument("--threads", type=int, default=2)
parser.add_argument("--epochs", type=int, default=10)
parser.add_argument("--batch", type=int, default=2048)
parser.add_argument("--lr", type=float, default=0.0018)
parser.add_argument("--device", default="mps", help="mps or cpu")
parser.add_argument("--terrain", action="store_true", help="enable terrain=True DAgger rollout")
parser.add_argument("--tlev", type=float, default=None, help="override terrain level during DAgger")
parser.add_argument("--resume", default=None)
parser.add_argument("--walk-focus", action="store_true")
parser.add_argument("--clip-loss", type=float, default=0.5)
parser.add_argument("--export-pt", action="store_true", help="also save student.pt compatible with reach.py/recover.py")
args = parser.parse_args()

torch.manual_seed(args.seed)
torch.set_num_threads(1)
rng = np.random.default_rng(args.seed)
device = torch.device(args.device if (args.device != "mps" or torch.backends.mps.is_available()) else "cpu")

out = Path(args.out) if args.out else (ROOT / "evidence" / "student" / args.name)
out.mkdir(exist_ok=True, parents=True)

is_pt = args.teacher.endswith(".pt")
teacher_path = Path(args.teacher) if is_pt else bundle_path(args.teacher)
if not teacher_path.exists() and is_pt:
    teacher_path = ROOT / "train" / args.teacher

if is_pt:
    ck = torch.load(teacher_path, map_location="cpu", weights_only=False)
    sd = ck["net"]
    W = []
    n = 0
    while f"pi.{n}.weight" in sd:
        W.append(sd[f"pi.{n}.weight"].numpy().astype(np.float32).T.copy())
        W.append(sd[f"pi.{n}.bias"].numpy().astype(np.float32).copy())
        n += 2
    t_mean = np.asarray(ck["rms"]["mean"], dtype=np.float32)
    t_var = np.asarray(ck["rms"]["var"], dtype=np.float32)
    t_std = np.sqrt(t_var + 1e-8).astype(np.float32)
    t_clip = 10.0
    t_bodies = list(ck["bodies"])
    t_env_params = dict(ck["env_params"])
    t_act_dim = int(W[-1].shape[0])
    t_extra = ck.get("extra") or {}
    t_terrain = bool(args.terrain or t_extra.get("terrain", 0))
    t_tlk = t_extra.get("tlk")
    t_tlev = float(args.tlev if args.tlev is not None else t_extra.get("tlev", 0.5))
    t_bundle_base = {
        "bundle_version": 2,
        "policy_id": args.name,
        "bodies": t_bodies,
        "obs_version": 2,
        "obs_dim": int(len(t_mean)),
        "act_dim": t_act_dim,
        "terrain": 51 if t_terrain else 0,
        "activation": "elu",
        "obs_mean": t_mean.astype(float).tolist(),
        "obs_std": t_std.astype(float).tolist(),
        "obs_clip": t_clip,
        "action_filter": float(t_env_params.get("act_filter", 0.4)),
        "tone": float(t_env_params.get("tone", 0.0)),
        "stoop": float(t_env_params.get("stoop", 0.0)),
        "stun": float(t_env_params.get("stun", 0.0)),
        "feeble": float(t_env_params.get("feeble", 0.0)),
        "vig_muscle": float(t_env_params.get("vig_muscle", 0.0)),
        "limp_flex": float(t_env_params.get("limp_flex", 0.0)),
        "meta": {
            "checkpoint": str(teacher_path),
            "exported": datetime.now(timezone.utc).isoformat(),
            "env_params": t_env_params,
        },
        "test_vectors": [],
    }
    t_ck_meta = ck
else:
    teacher = BundleActor(args.teacher)
    assert teacher.activation == "elu"
    W = [a for w, b in teacher.layers for a in (w.T.copy(), b.copy())]
    t_mean = np.asarray(teacher.mean, dtype=np.float32)
    t_std = np.asarray(teacher.std, dtype=np.float32)
    t_var = (t_std ** 2).astype(np.float32)
    t_clip = float(teacher.clip)
    t_bodies = list(teacher.bodies)
    t_env_params = dict(teacher.b["meta"]["env_params"])
    t_act_dim = int(teacher.b["act_dim"])
    t_terrain = bool(args.terrain or int(teacher.b.get("terrain", 0) or 0) > 0)
    t_tlk = None
    t_tlev = float(args.tlev if args.tlev is not None else 0.5)
    t_bundle_base = teacher.b.copy()
    t_ck_meta = None

tic = time.monotonic()
def log(*a):
    print("%7.1fs" % (time.monotonic() - tic), *a, flush=True)

def elu(v):
    return v + np.expm1(np.minimum(v, 0)) - np.minimum(v, 0)

def act(weights, x):
    h1 = elu(x @ weights[0] + weights[1])
    h2 = elu(h1 @ weights[2] + weights[3])
    return h1, h2, h2 @ weights[4] + weights[5]

def prune_init(x, w1, w2):
    """Structured pruning + ridge least-squares refits (terrain-aware samples)."""
    def retained(act_m, w, n):
        h = act_m.astype(np.float64); h -= h.mean(0)
        cov = h.T @ h / len(h)
        weights = w.astype(np.float64)
        base = cov @ weights
        mask = np.ones(len(h[0]), bool); kept = []
        for _ in range(n):
            diag = np.maximum(np.diag(cov), 1e-10)
            k = int(np.argmax((base ** 2).sum(1) / diag * mask))
            col = cov[:, k].copy() / diag[k]
            base -= np.outer(col, base[k])
            cov -= np.outer(col, cov[k])
            kept.append(k); mask[k] = False
        return kept
    def fit(h, y):
        a = np.concatenate([h, np.ones((len(h), 1))], axis=1)
        u = np.linalg.solve(a.T @ a + np.eye(a.shape[1]) * 0.001 * len(a), a.T @ y)
        return u[:-1].astype(np.float32), u[-1].astype(np.float32)
    a, b, y = act(W, x)
    j = retained(a, W[2], w1); k = retained(b, W[4], w2)
    wa, ba = W[0][:, j].copy(), W[1][j].copy()
    ap = a[:, j]; wb, bb = fit(ap, a @ W[2][:, k] + W[3][k])
    wc, bc = fit(elu(ap @ wb + bb), y)
    return [wa, ba, wb, bb, wc, bc]

def encode(x):
    return base64.b64encode(np.ascontiguousarray(x, dtype="<f4").tobytes()).decode()

def save(s, stage, states, ref_obs):
    b = dict(t_bundle_base)
    b.update(policy_id=args.name, label=f"Compressed {args.hidden}")
    b["meta"] = dict(
        b.get("meta", {}),
        exported=datetime.now(timezone.utc).isoformat(),
        teacher=str(teacher_path),
        teacher_sha256=hashlib.sha256(teacher_path.read_bytes()).hexdigest(),
        distillation=vars(args),
        train_steps=states,
        params=int(sum(p.size for p in s)),
        round=stage,
    )
    b["layers"] = [
        {"w_b64": encode(w.T), "b_b64": encode(bias), "in": int(len(w)), "out": int(len(bias))}
        for w, bias in zip(s[::2], s[1::2])
    ]
    # Use teacher test_vectors obs if present, else deterministic ref_obs from validation rollout
    if t_bundle_base.get("test_vectors"):
        xs_tv = np.asarray([v["obs"] for v in t_bundle_base["test_vectors"]], dtype=np.float32)
        b["test_vectors"] = [
            {**v, "action": act(s, np.clip((np.asarray(v["obs"], np.float32) - t_mean) / t_std, -t_clip, t_clip))[-1].tolist()}
            for v in t_bundle_base["test_vectors"]
        ]
    else:
        b["test_vectors"] = [
            {"obs": o.astype(float).tolist(), "action": act(s, np.clip((o - t_mean) / t_std, -t_clip, t_clip))[-1].tolist()}
            for o in ref_obs
        ]
    dest = out / "policy.json"
    tmp = out / "policy.json.tmp"
    tmp.write_text(json.dumps(b, separators=(",", ":")))
    tmp.replace(dest)
    if args.export_pt:
        net_sd = {}
        for li, (w, bias) in enumerate(zip(s[::2], s[1::2])):
            net_sd[f"pi.{li * 2}.weight"] = torch.from_numpy(w.T.copy())
            net_sd[f"pi.{li * 2}.bias"] = torch.from_numpy(bias.copy())
        pt_ck = {
            "net": net_sd,
            "rms": {"mean": t_mean.copy(), "var": t_var.copy(), "count": 1.0},
            "env_params": dict(t_env_params),
            "bodies": list(t_bodies),
            "steps": states,
            "extra": {"terrain": int(t_terrain), "tlev": t_tlev, "tlk": t_tlk},
        }
        torch.save(pt_ck, str(out / "student.pt.tmp"))
        os.replace(str(out / "student.pt.tmp"), str(out / "student.pt"))
    log("exported round", stage, "params", b["meta"]["params"])

def collect(p, s, n):
    params = dict(t_env_params)
    # Zero DR during distillation; preserve p_bear, feeble, cr_*, body-specific shaping.
    params.update(
        dr_mass=0.0, dr_pd=0.0, dr_damp=0.0, dr_sol=0.0, dr_touch=0.0, dr_delay=0.0,
        fric_lo=0.7, fric_hi=1.2,
        assist=0.0, push=0.0, chr_p=0.90, episode_s=14.0, trait_switch_s=99.0,
        t_up=0.0, t_dn=0.0, t_tough=0.25 if t_terrain else 0.0,
    )
    if params.get("p_fallen", 0.0) < 0.25:
        params["p_fallen"] = 0.25
    if args.walk_focus:
        params.update(p_fallen=0.07, p_crouch=0.02, chr_p=0.98, episode_s=9.0, charge=0.10)
    # Preserve p_bear strictly for crawlers/quadrupeds (only clamp if absent).
    if "p_bear" in t_env_params:
        params["p_bear"] = float(t_env_params["p_bear"])
    if t_terrain:
        params["t_flat"] = 0.20
    env = BatchEnv(t_bodies, args.envs, args.threads, args.seed + 1901 * (p + 3), params=params, terrain=t_terrain)
    if t_terrain:
        if t_tlk and len(t_tlk) == 5 and args.tlev is None:
            env.tlk(list(t_tlk))
        else:
            lv = t_tlev
            env.set_tlev(lv)
            env.set_tlev(lv)
    obs, _ = env.reset()
    # Keep raw obs snapshots from round -1 for test_vectors
    raw_snaps = []
    xs = np.empty((n, args.envs, len(t_mean)), np.float32)
    ys = np.empty((n, args.envs, t_act_dim), np.float32)
    schedule = [0.0, 0.35, 0.60, 0.80, 0.95, 1.0, 1.0, 1.0]
    beta = schedule[min(len(schedule) - 1, max(0, p))] if s is not None else 0.0
    jitter = 0.050 if p < 2 else 0.022
    if args.walk_focus:
        jitter *= 0.57
    try:
        for t in range(n):
            if p == -1 and t % max(1, n // 16) == 0 and len(raw_snaps) < 16:
                raw_snaps.append(obs[t % args.envs].copy())
            x = xs[t]
            np.clip((obs - t_mean) / t_std, -t_clip, t_clip, out=x)
            y = ys[t]; y[:] = act(W, x)[2]
            if beta > 0.0:
                learner = act(s, x)[2]
                u = learner if beta == 1.0 else (1.0 - beta) * y + beta * learner
            else:
                u = y
            obs, *_ = env.step(u + jitter * rng.standard_normal(y.shape, dtype=np.float32))
        stats = env.stats()
        log("round", p, "states", n * args.envs, "beta", beta,
            "rises", int(sum(d["ep_fallen_ok"] for d in stats)), "/", int(sum(d["ep_fallen"] for d in stats)))
    finally:
        env.close()
    return xs.reshape(-1, xs.shape[-1]), ys.reshape(-1, ys.shape[-1]), raw_snaps

def check(x, y, s):
    pred = act(s, x)[2]
    return "raw MAE %.5f  motor MAE %.5f  p99 %.4f" % (
        np.abs(y - pred).mean(),
        np.abs(np.clip(y, -1, 1) - np.clip(pred, -1, 1)).mean(),
        np.quantile(np.abs(pred - y), 0.99),
    )

def train_torch(x, y, valid, s, epochs, base_lr):
    w1, b1, w2, b2, w3, b3 = s
    net = nn.Sequential(
        nn.Linear(w1.shape[0], w1.shape[1]),
        nn.ELU(),
        nn.Linear(w2.shape[0], w2.shape[1]),
        nn.ELU(),
        nn.Linear(w3.shape[0], w3.shape[1]),
    ).to(device)
    with torch.no_grad():
        net[0].weight.copy_(torch.from_numpy(w1.T))
        net[0].bias.copy_(torch.from_numpy(b1))
        net[2].weight.copy_(torch.from_numpy(w2.T))
        net[2].bias.copy_(torch.from_numpy(b2))
        net[4].weight.copy_(torch.from_numpy(w3.T))
        net[4].bias.copy_(torch.from_numpy(b3))
    opt = torch.optim.AdamW(net.parameters(), lr=base_lr, weight_decay=0.0)
    xt = torch.from_numpy(x).to(device)
    yt = torch.from_numpy(y).to(device)
    n = len(xt)
    bs = min(args.batch, n)
    for e in range(epochs):
        lr = base_lr * (0.08 + 0.92 * 0.5 * (1.0 + np.cos(np.pi * e / max(1, epochs))))
        for pg in opt.param_groups:
            pg["lr"] = lr
        perm = torch.randperm(n, device=device)
        for j in range(0, n - bs + 1, bs):
            ii = perm[j:j + bs]
            u, v = xt[ii], yt[ii]
            pred = net(u)
            wt = 1.0 + args.clip_loss * (v.abs() < 1.0).float()
            loss = ((pred - v) ** 2 * wt).mean()
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
        if e in {0, epochs // 2, epochs - 1}:
            with torch.no_grad():
                s[0] = net[0].weight.detach().cpu().numpy().T.copy()
                s[1] = net[0].bias.detach().cpu().numpy().copy()
                s[2] = net[2].weight.detach().cpu().numpy().T.copy()
                s[3] = net[2].bias.detach().cpu().numpy().copy()
                s[4] = net[4].weight.detach().cpu().numpy().T.copy()
                s[5] = net[4].bias.detach().cpu().numpy().copy()
            log("epoch", e, check(*valid, s))

def main():
    vx, vy, ref_obs = collect(-1, None, min(args.steps, 224))
    valid = (vx[::4].copy(), vy[::4].copy())
    pool = []
    s = None
    if args.resume:
        m = BundleActor(args.resume)
        s = [a for w, b in m.layers for a in (w.T.copy(), b.copy())]
    states = 0
    for p in range(args.passes):
        x, y, _ = collect(p, s, args.steps)
        states += len(x)
        if s is None:
            idx = rng.integers(0, len(x), size=min(24000, len(x)))
            s = prune_init(x[idx], *map(int, args.hidden.split(",")))
            log("pruned", check(*valid, s))
        if p > 0:
            log("student dist", check(x[::12], y[::12], s))
        pool.append((x, y))
        if len(pool) > 4:
            pool.pop(1)
        xx, yy = map(np.concatenate, zip(*pool))
        train_torch(xx, yy, valid, s, args.epochs * (2 if p == 0 else 1), args.lr / (1.0 + 0.65 * p))
    save(s, args.passes - 1, states, ref_obs)

if __name__ == "__main__":
    main()
