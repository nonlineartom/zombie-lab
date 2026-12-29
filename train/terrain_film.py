"""Pictures of one kind of ground going wrong: python terrain_film.py ckpt body kind level out.png [failed|came]   Rows: worlds, columns: every 1.5 s. Also says where they spend their time."""
import sys, mujoco, numpy as np, torch
from PIL import Image
from zfast.env import BatchEnv, compile_model, body_path
ck = torch.load(sys.argv[1], map_location="cpu", weights_only=False); b, kind, L, out = sys.argv[2], int(sys.argv[3]), float(sys.argv[4]), sys.argv[5]; want = sys.argv[6] if len(sys.argv) > 6 else "failed"
W = {k: v.numpy() for k, v in ck["net"].items()}; mu, sd = ck["rms"]["mean"], np.sqrt(np.array(ck["rms"]["var"]) + 1e-8); idx = sorted({int(k.split(".")[1]) for k in W if k.startswith("pi.")})
P = dict(ck["env_params"]); P.update(assist=0, push=0, chr_p=1, p_crouch=0, p_bear=0, p_fallen=0, charge=0, p_crowd=0, t_flat=0, t_up=0, t_dn=0, episode_s=30, t_kind=kind, lurch=0, bot_still=1)
N = 64; e = BatchEnv([b], N, 3, 11, params=P, terrain=True); e.set_tlev(L); o, _ = e.reset(); m = compile_model(body_path(b), True); m.vis.global_.offwidth = 640; d = mujoco.MjData(m); R = mujoco.Renderer(m, 260, 340)
pq, xq = m.joint("root").qposadr[0], m.joint("player_x").qposadr[0]; hid = m.site("head_ref").id; m.geom("floor").rgba = [.45, .47, .48, 1]
for j in range(36): m.geom(f"t{j}").rgba = [.62 - .1 * (j % 3), .52, .42, 1]
S = [[] for _ in range(N)]; D = np.zeros((N, 13)); X = np.zeros((N, 13, 2)); H = np.zeros((N, 13)); G = np.zeros((N, 13))
for t in range(600 + 1):
    if t % 50 == 0:
        for i in range(N):
            s = e.peek(i, m.nq, m.nv); tb, sc, ref = e.terrain(i); q = s["qpos"]; k = t // 50; X[i, k] = q[pq:pq + 2]; D[i, k] = np.hypot(*(q[xq:xq + 2] - q[pq:pq + 2])); H[i, k] = q[pq + 2] - ref[0]; G[i, k] = ref[0]
            if t % 75 == 0 or t % 100 == 0: S[i].append((q.copy(), tb.copy(), ref[1]))
    x = np.clip((o - mu) / sd, -10, 10)
    for i in idx:
        x = x @ W[f"pi.{i}.weight"].T + W[f"pi.{i}.bias"]; x = x if i == idx[-1] else np.where(x > 0, x, np.expm1(np.minimum(x, 0)))
    o, *_ = e.step(x)
rest = m.qpos0[pq + 2]; up = H / rest > .72; came = D.min(1) < .95; step = np.linalg.norm(np.diff(X, axis=0 + 1), axis=2)
print(f"{b}: reached {came.mean():.0%}; upright {up.mean():.0%}; upright but moving under 0.1 m/s {((step < .1) & up[:, 1:]).mean():.0%}, down and moving under 0.1 {((step < .1) & ~up[:, 1:]).mean():.0%}, down and moving {((step >= .1) & ~up[:, 1:]).mean():.0%}; ground gained in height, best {G.max(1).mean() - G[:, 0].mean():.2f} m")
pick = [i for i in range(N) if (came[i] if want == "came" else not came[i])][:5]; rows = []
for i in pick:
    ims = []
    for q, tb, gp in S[i][:7]:
        d.qpos[:] = q; d.mocap_pos[:] = tb[:, :3]; d.mocap_quat[:] = tb[:, 3:7]; m.body("player").pos[2] = gp; mujoco.mj_forward(m, d); c = mujoco.MjvCamera(); c.lookat[:] = [q[pq], q[pq + 1], .5]; c.distance = 4.6; v = q[xq:xq + 2] - q[pq:pq + 2]; c.azimuth = np.degrees(np.arctan2(v[1], v[0])) + 80; c.elevation = -20; R.update_scene(d, c); ims.append(R.render().copy())
    rows.append(np.concatenate(ims, 1))
Image.fromarray(np.concatenate(rows, 0)).save(out)
