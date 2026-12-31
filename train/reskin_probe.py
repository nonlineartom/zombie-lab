"""Zero-shot reskin robustness probe: mutate an unseen humanoid XML into train/runs/_reskin_probe/
and evaluate a terrain policy on flat walk, 0.6-rubble reach, and 0/0.6 recovery without retraining."""
import argparse, json, re, xml.etree.ElementTree as ET
from pathlib import Path
import mujoco, numpy as np, torch
import zfast.env as zenv
from zfast.env import BatchEnv, compile_model

def _scale_vec(s, f):
    vals = [float(x) * f for x in s.split()]
    return " ".join(f"{v:.5f}" for v in vals)

def _scale_z(s, f):
    vals = [float(x) for x in s.split()]
    if len(vals) == 3:
        vals[2] *= f
    elif len(vals) == 6:
        vals[2] *= f; vals[5] *= f
    return " ".join(f"{v:.5f}" for v in vals)

def make_variant(src: Path, dst: Path, mass_s=1.0, limb_s=1.0, force_s=1.0, asym_leg=0.0):
    tree = ET.parse(src)
    root = tree.getroot()
    pelvis = root.find(".//body[@name='pelvis']")
    # Scale body masses (exclude player_body)
    for g in pelvis.iter("geom"):
        if g.get("mass") and g.get("name") != "player_body":
            g.set("mass", f"{float(g.get('mass')) * mass_s:.4f}")
    # Scale limb vertical lengths (both capsule fromto z and child body pos z)
    def leg_factor(name):
        if name.startswith("l_"): return limb_s * (1.0 + asym_leg)
        if name.startswith("r_"): return limb_s * (1.0 - asym_leg)
        return limb_s
    target_limbs = {"l_upper_arm","l_forearm","l_hand","r_upper_arm","r_forearm","r_hand","l_thigh","l_shin","r_thigh","r_shin"}
    for b in pelvis.iter("body"):
        bn = b.get("name", "")
        if bn in target_limbs:
            f = leg_factor(bn) if ("thigh" in bn or "shin" in bn or "foot" in bn) else limb_s
            for g in b.findall("geom"):
                if g.get("fromto"):
                    g.set("fromto", _scale_z(g.get("fromto"), f))
            for ch in b.findall("body"):
                if ch.get("pos"):
                    ch.set("pos", _scale_z(ch.get("pos"), f))
            for s in b.findall("site"):
                if s.get("pos"):
                    s.set("pos", _scale_z(s.get("pos"), f))
    # Raise pelvis spawn height proportionally if legs grew
    if limb_s != 1.0 or asym_leg != 0.0:
        max_f = max(limb_s * (1.0 + abs(asym_leg)), 1.0)
        ppos = [float(x) for x in pelvis.get("pos").split()]
        ppos[2] *= (0.55 * max_f + 0.45)
        pelvis.set("pos", " ".join(f"{v:.4f}" for v in ppos))
    # Scale actuator force range (+ proportional kp/kv for realistic reskin torque)
    if force_s != 1.0:
        for a in root.findall(".//actuator/position"):
            if a.get("forcerange"):
                a.set("forcerange", _scale_vec(a.get("forcerange"), force_s))
            if a.get("kp"):
                a.set("kp", f"{float(a.get('kp')) * (0.5 + 0.5 * force_s):.4f}")
    tree.write(dst)

def load_policy(ckpt_path):
    ck = torch.load(ckpt_path, map_location="cpu", weights_only=False)
    W = {k: v.numpy() for k, v in ck["net"].items()}
    mu = np.array(ck["rms"]["mean"])
    sd = np.sqrt(np.array(ck["rms"]["var"]) + 1e-8)
    idx = sorted({int(k.split(".")[1]) for k in W if k.startswith("pi.")})
    return ck, W, mu, sd, idx

def act_batch(o, W, mu, sd, idx):
    x = np.clip((o - mu) / sd, -10, 10)
    for i in idx:
        x = x @ W[f"pi.{i}.weight"].T + W[f"pi.{i}.bias"]
        if i != idx[-1]:
            x = np.where(x > 0, x, np.expm1(np.minimum(x, 0)))
    return x

def eval_variant(name, xml_path, ck, W, mu, sd, idx, n=64, threads=2):
    orig = zenv.body_path
    zenv.body_path = lambda _b: xml_path
    try:
        # 1) Flat walk (up% and mean speed over 10s, n=n)
        Pf = dict(ck["env_params"]); Pf.update(assist=0, push=0, chr_p=1, p_crouch=0, p_bear=0, p_fallen=0, charge=0, p_crowd=0, t_flat=1.0, t_up=0, t_dn=0, episode_s=20, bot_still=1, dr_mass=0, dr_pd=0, dr_damp=0, dr_sol=0, dr_touch=0, dr_delay=0)
        e = BatchEnv([name], n, threads, 71, params=Pf, terrain=True); e.set_tlev(0.0); o, _ = e.reset()
        m = compile_model(xml_path, True); d = mujoco.MjData(m); pq = m.joint("root").qposadr[0]; he = m.site("head_ref").id; mujoco.mj_forward(m, d)
        hr, pr = d.site_xpos[he][2], m.qpos0[pq + 2]
        nT = e.nobs - 51 - 11 - 1 - 3 - 1
        d0 = o[:, nT] * 8 + 0.45
        live = np.ones(n, bool); up_sum = np.zeros(n); dist_prog = np.zeros(n)
        for t in range(500):
            x = act_batch(o, W, mu, sd, idx)
            o, _, _, dn = e.step(x)
            live &= (dn == 0)
            if t % 25 == 24:
                for i in range(n):
                    if not live[i]: continue
                    s = e.peek(i, m.nq, m.nv); d.qpos[:] = s["qpos"]; mujoco.mj_kinematics(m, d)
                    up = (d.site_xpos[he][2] > 0.72 * hr) and (d.qpos[pq + 2] > 0.72 * pr)
                    up_sum[i] += float(up)
        d1 = o[:, nT] * 8 + 0.45
        flat_up = float(up_sum.mean() / 20.0)
        flat_v = float(np.median((d0 - d1) / 10.0))
        e.close()

        # 2) Rubble 0.6 reach (any terrain, 30s)
        Pr = dict(ck["env_params"]); Pr.update(assist=0, push=0, chr_p=1, p_crouch=0, p_bear=0, p_fallen=0, charge=0, p_crowd=0, t_flat=0, t_up=0, t_dn=0, episode_s=40, t_kind=0, bot_still=1, t_event=0.35, t_loose=0.25, t_tough=0, dr_mass=0, dr_pd=0, dr_damp=0, dr_sol=0, dr_touch=0, dr_delay=0)
        e = BatchEnv([name], n, threads, 41, params=Pr, terrain=True); e.set_tlev(0.6); e.set_tlev(0.6); o, _ = e.reset()
        g = m.geom("abdomen").id
        arm = max([abs(m.body(f"{q}_forearm").pos[2]) + abs(m.body(f"{q}_hand").pos[2]) + 0.1 for q in "lr" if mujoco.mj_name2id(m, 1, f"{q}_forearm") >= 0] or [0])
        near = max(max(0.75, m.geom_size[g][0] + 0.42) + 0.1, 0.9 * arm + 0.22)
        hit = np.full(n, np.inf); live = np.ones(n, bool); far0 = o[:, nT] * 8 + 0.45
        for t in range(1500):
            x = act_batch(o, W, mu, sd, idx)
            o, _, _, dn = e.step(x); live &= (dn == 0); dist = o[:, nT] * 8 + 0.45
            hit = np.where(live & (dist < near) & np.isinf(hit), t / 50.0, hit)
        ok = (far0 > 3) & (far0 < 6.5); h = hit[ok]
        r15, r30 = float((h < 15).mean()), float((h < 30).mean())
        e.close()

        # 3) Recover 0 and 0.6 within 20s
        recs = {}
        for L in (0.0, 0.6):
            Prec = dict(ck["env_params"]); Prec.update(assist=0, push=0, chr_p=1, p_crouch=0, p_bear=0, p_fallen=1.0, charge=0, p_crowd=0, t_flat=1.0 if L == 0 else 0.0, t_up=0, t_dn=0, episode_s=25, bot_still=1, dr_mass=0, dr_pd=0, dr_damp=0, dr_sol=0, dr_touch=0, dr_delay=0)
            e = BatchEnv([name], n, threads, 93, params=Prec, terrain=True); e.set_tlev(L); o, _ = e.reset()
            rh = np.full(n, np.inf)
            for t in range(1000):
                if t % 25 == 0:
                    for i in np.where(np.isinf(rh))[0]:
                        s = e.peek(i, m.nq, m.nv); d.qpos[:] = s["qpos"]; mujoco.mj_kinematics(m, d); gz = e.terrain(i)[2][0]
                        if (d.site_xpos[he][2] - gz) / hr > 0.72 and (d.qpos[pq + 2] - gz) / pr > 0.72:
                            rh[i] = t / 50.0
                x = act_batch(o, W, mu, sd, idx)
                o, *_ = e.step(x)
            recs[L] = (float((rh < 10).mean()), float((rh < 20).mean()))
            e.close()
        print(f"{name:14s} | flat up {flat_up:.0%} v {flat_v:.2f} m/s | reach0.6 {r15:.0%}/{r30:.0%} (n={ok.sum()}) | rec0 {recs[0.0][0]:.0%}/{recs[0.0][1]:.0%} | rec0.6 {recs[0.6][0]:.0%}/{recs[0.6][1]:.0%}", flush=True)
    finally:
        zenv.body_path = orig

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ckpt")
    ap.add_argument("--base", default="office_worker")
    ap.add_argument("--n", type=int, default=64)
    ap.add_argument("--threads", type=int, default=2)
    a = ap.parse_args()
    out = Path("runs/_reskin_probe"); out.mkdir(parents=True, exist_ok=True)
    src = Path("../model/bodies") / f"{a.base}.xml"
    specs = [
        ("base_ow",     dict(mass_s=1.00, limb_s=1.00, force_s=1.00, asym_leg=0.00)),
        ("heavy_p12",   dict(mass_s=1.12, limb_s=1.00, force_s=1.00, asym_leg=0.00)),
        ("light_m12",   dict(mass_s=0.88, limb_s=1.00, force_s=1.00, asym_leg=0.00)),
        ("long_limb10", dict(mass_s=1.00, limb_s=1.10, force_s=1.00, asym_leg=0.00)),
        ("asym_combo",  dict(mass_s=1.12, limb_s=1.00, force_s=0.85, asym_leg=0.08)),
    ]
    ck, W, mu, sd, idx = load_policy(a.ckpt)
    for name, kw in specs:
        p = out / f"{name}.xml"
        make_variant(src, p, **kw)
        eval_variant(name, p, ck, W, mu, sd, idx, n=a.n, threads=a.threads)

if __name__ == "__main__":
    main()
