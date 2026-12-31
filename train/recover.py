"""Thrown down in a limp heap: how soon is it up (or, for a crawler, back on its belly)? python recover.py ckpt body [level]   share within 5, 10, 20 s; no help."""
import sys, numpy as np, torch, mujoco
from zfast.env import BatchEnv, compile_model, body_path
from zfast.ppo import widen
ck = torch.load(sys.argv[1], map_location="cpu", weights_only=False); b = sys.argv[2]; L = float(sys.argv[3]) if len(sys.argv) > 3 else 0
P = dict(ck["env_params"]); P.update(dr_mass=0, dr_pd=0, dr_damp=0, dr_sol=0, dr_touch=0, dr_delay=0, fric_lo=0.7, fric_hi=1.2, assist=0, push=0, chr_p=1, p_crouch=0, p_bear=0, p_fallen=1, charge=0, p_crowd=0, t_flat=0 if L else 1, t_up=0, t_dn=0, episode_s=30, bot_still=1, t_tough=0)
N = 160; e = BatchEnv([b], N, 2, 9, params=P, terrain=True); e.set_tlev(L); o, _ = e.reset()
if len(ck["rms"]["mean"]) != e.nobs: widen(ck, e.nobs)
W = {k: v.numpy() for k, v in ck["net"].items()}; mu, sd = ck["rms"]["mean"], np.sqrt(np.array(ck["rms"]["var"]) + 1e-8); idx = sorted({int(k.split(".")[1]) for k in W if k.startswith("pi.")})
m = compile_model(body_path(b), True); d = mujoco.MjData(m); pq = m.joint("root").qposadr[0]; ch, he = m.body("chest").id, m.site("head_ref").id; mujoco.mj_forward(m, d); hr, pr = d.site_xpos[he][2], m.qpos0[pq + 2]; crawl = not any(m.actuator(i).name.endswith("_knee") for i in range(m.nu)); hit = np.full(N, np.inf); start = [[0] * N]
for t in range(1000):
    if t % 25 == 0:
        for i in np.where(np.isinf(hit))[0]:
            s = e.peek(i, m.nq, m.nv); d.qpos[:] = s["qpos"]; mujoco.mj_kinematics(m, d); gz = e.terrain(i)[2][0]; R = d.xmat[ch]
            ok = R[6] < -.75 if crawl else (d.site_xpos[he][2] - gz) / hr > .72 and (d.qpos[pq + 2] - gz) / pr > .72
            if ok: hit[i] = t / 50
    x = np.clip((o - mu) / sd, -10, 10)
    for i in idx:
        x = x @ W[f"pi.{i}.weight"].T + W[f"pi.{i}.bias"]; x = x if i == idx[-1] else np.where(x > 0, x, np.expm1(np.minimum(x, 0)))
    o, *_ = e.step(x)
print(f"{b:13s} ground {L:g}: within 5 s {(hit < 5).mean():.0%}, 10 s {(hit < 10).mean():.0%}, 20 s {(hit < 20).mean():.0%}")
