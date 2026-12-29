"""Ground heights against MuJoCo's own rays, speed, and pictures: python terrain_check.py [body] [ckpt] [out.png]"""
import sys, time
import mujoco, numpy as np, torch
from PIL import Image
from zfast.env import BatchEnv, compile_model, body_path
from zfast.ppo import widen
b = sys.argv[1] if len(sys.argv) > 1 else "runner"; ck = torch.load(sys.argv[2], map_location="cpu", weights_only=False) if len(sys.argv) > 2 else None
N = 256; e = BatchEnv([b], N, 3, 5, params={k: v for k, v in (ck["env_params"] if ck else {}).items()}, terrain=True); e.set(assist=0, t_noise=0); e.set_tlev(float(sys.argv[4]) if len(sys.argv) > 4 else 0.7); o, p = e.reset()
net = None
if ck:
    widen(ck, e.nobs); W = {k: v.numpy() for k, v in ck["net"].items()}; mu, sd = ck["rms"]["mean"], np.sqrt(np.array(ck["rms"]["var"]) + 1e-8); L = sorted({int(k.split(".")[1]) for k in W if k.startswith("pi.")})
    def net(o):
        x = np.clip((o - mu) / sd, -10, 10)
        for i in L:
            x = x @ W[f"pi.{i}.weight"].T + W[f"pi.{i}.bias"]
            if i != L[-1]: x = np.where(x > 0, x, np.exp(np.minimum(x, 0)) - 1)
        return x
m = compile_model(body_path(b), True); d = mujoco.MjData(m); t = time.time(); T = 200
for _ in range(T): o, p, r, dn = e.step(net(o) if net else np.zeros((N, e.nact)))
print(f"{b}: {N * T / (time.time() - t) / 1e3:.0f}k steps/s on 3 threads; finite {np.isfinite(o).all()} reward {r.mean():.2f}; bad {sum(s['bad'] for s in e.stats())}; inputs {e.nobs}")
SX, SY = np.array([-.35, 0, .2, .4, .62, .9, 1.25]), np.array([-.45, -.2, 0, .2, .45]); err = []; ims = []; kinds = {}
pq, bq = m.joint("root").qposadr[0], m.joint("player_x").qposadr[0]; k_ = np.clip(m.qpos0[pq + 2], .55, 1.5)
def put(i):
    s = e.peek(i, m.nq, m.nv); tb, sc, ref = e.terrain(i); d.qpos[:] = s["qpos"]; d.mocap_pos[:] = tb[:, :3]; d.mocap_quat[:] = tb[:, 3:7]; m.body("player").pos[2] = ref[1]; mujoco.mj_forward(m, d); return sc, ref
for i in range(N):
    sc, ref = put(i)
    if ref[2] < .02: continue
    x, y = d.qpos[pq], d.qpos[pq + 1]; v = np.array([d.qpos[bq] - x, d.qpos[bq + 1] - y]); v /= np.linalg.norm(v); g = np.array([0, 0, 0, 0, 0, 0], np.uint8); gid = np.zeros(1, np.int32)
    for a, u in enumerate(SX * k_):
        for c, w in enumerate(SY * k_):
            P = np.array([x + u * v[0] - w * v[1], y + u * v[1] + w * v[0]]); h = 0.
            for j in list(range(36)):
                gj = m.geom(f"t{j}").id; z = mujoco.mj_rayBox if False else None
                R = d.geom_xmat[gj].reshape(3, 3); q0 = R.T @ (np.array([P[0], P[1], 5.]) - d.geom_xpos[gj]); q1 = R.T @ np.array([0, 0, -1.]); s_ = m.geom_size[gj]
                with np.errstate(divide="ignore", invalid="ignore"): t0, t1 = (-s_ - q0) / q1, (s_ - q0) / q1
                lo, hi = np.nanmax(np.minimum(t0, t1)), np.nanmin(np.maximum(t0, t1))
                if lo <= hi and lo > 0: h = max(h, 5 - lo)
            err.append(abs(np.clip(h - ref[0], -9, 9) - sc[a * 5 + c]))
    kinds.setdefault(int(ref[3]), []).append(i)
err = np.array(err); print(f"felt heights against a straight-down ray, {len(err)} points: {100 * (err < .002).mean():.1f}% within 2 mm, worst median {np.median(err) * 1000:.3f} mm")
if len(sys.argv) > 3:
    rd = mujoco.Renderer(m, 400, 560); m.geom("floor").rgba = [.45, .47, .48, 1]
    for j in range(36): m.geom(f"t{j}").rgba = [.62 - .1 * (j % 3), .52 - .05 * (j % 2), .42, 1]
    for k in sorted(kinds)[:5]:
        put(kinds[k][0]); c = mujoco.MjvCamera(); c.lookat[:] = [d.qpos[pq], d.qpos[pq + 1], .5]; c.distance = 5.5; c.azimuth = 110; c.elevation = -22; rd.update_scene(d, c); ims.append(rd.render().copy())
        put(kinds[k][1]); c.lookat[:] = [d.qpos[pq], d.qpos[pq + 1], .5]; rd.update_scene(d, c); ims.append(rd.render().copy())
    Image.fromarray(np.concatenate([np.concatenate(ims[0::2], 1), np.concatenate(ims[1::2], 1)], 0)).save(sys.argv[3])
