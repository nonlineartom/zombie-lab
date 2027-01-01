"""Train roster-agnostic morphology-conditioned WindowNetV2 (66->64->40->21, 7,749 params)
from engine_export/brains/window_net.json so future skins #27+ work zero-shot without
one-hot roster retraining.

Runs a leave-4-bodies-out zero-shot validation (hoodie_teen, nurse, knuckle_brute, stilt_legs)
before training the final 26-body model and exporting engine_export/brains/window_net_v2.json.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import mujoco
import numpy as np
import torch
import torch.nn as nn

torch.set_num_threads(2)
ROOT = Path("/Volumes/ogma-store/zombie-engine-train")
EXP = ROOT / "engine_export"
BRAINS = EXP / "brains"

BASIS = np.array([[1.0, -0.70, 0.0], [1.0, 0.35, -0.30], [1.0, 0.35, 0.30]], dtype=np.float32)
HEADS = ["fall", "down", "rush", "linked", "reach", "touch", "advance"]
CRAWLERS = {"legless", "one_leg", "half_crawler"}
HOLDOUT = ["hoodie_teen", "nurse", "knuckle_brute", "stilt_legs"]


def sigmoid_np(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -40.0, 40.0)))


def extract_morphology(roster: list[str]) -> dict[str, list[float]]:
    loops = {e["id"]: e for e in json.loads((EXP / "lod/gait-loops-26.json").read_text())["loops"]}
    out = {}
    for bid in roster:
        xml_path = EXP / "bodies" / f"{bid}.xml"
        m = mujoco.MjModel.from_xml_path(str(xml_path))
        d = mujoco.MjData(m)
        if m.nkey:
            mujoco.mj_resetDataKeyframe(m, d, 0)
        mujoco.mj_forward(m, d)
        # Exclude mocap/player bodies when computing zombie mass
        mass = 0.0
        pelvis_id = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_BODY, "pelvis")
        head_id = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_BODY, "head")
        player_id = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_BODY, "player")
        for bi in range(1, m.nbody):
            if bi == player_id:
                continue
            mass += float(m.body_mass[bi])
        rest_pelvis = float(d.xpos[pelvis_id, 2]) if pelvis_id >= 0 else 0.9
        rest_head = float(d.xpos[head_id, 2]) if head_id >= 0 else rest_pelvis + 0.6
        # Arms / legs from actuator names
        act_names = [mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_ACTUATOR, i) or "" for i in range(m.nu)]
        n_arms = sum(1 for side in ("l", "r") if any(a.startswith(f"a_{side}_elbow") or a.startswith(f"a_{side}_shoulder") for a in act_names))
        n_legs = sum(1 for side in ("l", "r") if any(a.startswith(f"a_{side}_knee") for a in act_names))
        # Rough body radius from torso/pelvis geom
        p_rads = [float(m.geom_size[gi, 0]) for gi in range(m.ngeom) if m.geom_bodyid[gi] == pelvis_id]
        p_rad = max(p_rads) if p_rads else 0.12
        out[bid] = [
            round(math.log(max(mass, 1.0) / 70.0), 6),
            round(rest_pelvis, 6),
            round(rest_head, 6),
            round(float(loops[bid]["nominalSpeed"]), 6),
            1.0 if bid in CRAWLERS else 0.0,
            round(n_arms / 2.0, 4),
            round(n_legs / 2.0, 4),
            round(p_rad, 6),
        ]
    return out


def unpack_ts_mlp(w: np.ndarray, dims: list[int]):
    layers = []
    p = 0
    for i in range(len(dims) - 1):
        di, do = dims[i], dims[i + 1]
        W = w[p : p + di * do].reshape(do, di)
        p += di * do
        b = w[p : p + do]
        p += do
        layers.append((W, b))
    assert p == len(w)
    return layers


def teacher_forward(layers, x_norm58: np.ndarray, body_idx: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    N = len(x_norm58)
    x = np.zeros((N, 84), dtype=np.float32)
    x[:, :58] = x_norm58
    x[np.arange(N), 58 + body_idx] = 1.0
    h = np.tanh(x @ layers[0][0].T + layers[0][1])
    z = np.tanh(h @ layers[1][0].T + layers[1][1])
    v = z @ layers[2][0].T + layers[2][1]  # raw 21 logits/values
    # Reconstruct 3 actions x 7 heads
    y = np.empty((N, 21), dtype=np.float32)
    for a in range(3):
        t = v[:, :7] + BASIS[a, 1] * v[:, 7:14] + BASIS[a, 2] * v[:, 14:21]
        y[:, a * 7 : a * 7 + 6] = sigmoid_np(t[:, :6])
        y[:, a * 7 + 6] = t[:, 6]
    return v, y


def select_rush_choice(y21: np.ndarray, rule: dict) -> np.ndarray:
    # Exact twin of web/src/windowNet.ts selectRush
    r_w = float(rule["risk"])
    c_w = float(rule["cost"])
    best = np.full(len(y21), float(rule["minGain"]), dtype=np.float32)
    action = np.zeros(len(y21), dtype=np.int64)
    base_risk = y21[:, 0] + 0.35 * y21[:, 1]
    for a in (1, 2):
        b = a * 7
        progress = 0.46 * (y21[:, b + 6] - y21[:, 6]) + 0.3 * (y21[:, b + 4] - y21[:, 4]) + 0.15 * (y21[:, b + 5] - y21[:, 5])
        group = 0.5 * (y21[:, b + 2] - y21[:, 2]) + 2.0 * (y21[:, b + 3] - y21[:, 3])
        risk = y21[:, b] + 0.35 * y21[:, b + 1]
        delta = risk - base_risk
        score = progress + group - r_w * delta - c_w * risk * (0.68 if a == 1 else 1.0)
        take = score > best
        best = np.where(take, score, best)
        action = np.where(take, a, action)
    return action


class WindowNetV2(nn.Module):
    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(66, 64),
            nn.Tanh(),
            nn.Linear(64, 40),
            nn.Tanh(),
            nn.Linear(40, 21),
        )

    def forward(self, x):
        return self.net(x)


def train_model(X_tr, V_tr, X_val, V_val, Y_val, rule, epochs=24, batch=2048, seed=42):
    torch.manual_seed(seed)
    model = WindowNetV2()
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-3)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    xt = torch.from_numpy(X_tr)
    vt = torch.from_numpy(V_tr)
    xv = torch.from_numpy(X_val)
    n = len(X_tr)
    for ep in range(epochs):
        perm = torch.randperm(n)
        model.train()
        for s in range(0, n, batch):
            idx = perm[s : s + batch]
            opt.zero_grad(set_to_none=True)
            xb = xt[idx].clone()
            xb[:, 58:] = xb[:, 58:] + 0.15 * torch.randn_like(xb[:, 58:])
            loss = torch.mean((model(xb) - vt[idx]) ** 2)
            loss.backward()
            opt.step()
        sched.step()
    model.eval()
    with torch.no_grad():
        vp = model(xv).numpy()
    yp = np.empty_like(vp)
    for a in range(3):
        t = vp[:, :7] + BASIS[a, 1] * vp[:, 7:14] + BASIS[a, 2] * vp[:, 14:21]
        yp[:, a * 7 : a * 7 + 6] = sigmoid_np(t[:, :6])
        yp[:, a * 7 + 6] = t[:, 6]
    # Compare probability heads MAE + advance MAE + top-1 choice agreement
    prob_idx = [a * 7 + j for a in range(3) for j in range(6)]
    adv_idx = [a * 7 + 6 for a in range(3)]
    mae_prob = float(np.mean(np.abs(yp[:, prob_idx] - Y_val[:, prob_idx])))
    mae_adv = float(np.mean(np.abs(yp[:, adv_idx] - Y_val[:, adv_idx])))
    mae_raw = float(np.mean(np.abs(vp - V_val)))
    agree = float(np.mean(select_rush_choice(yp, rule) == select_rush_choice(Y_val, rule)))
    return model, dict(mae_raw=mae_raw, mae_prob=mae_prob, mae_adv=mae_adv, choice_agree=agree)


def main():
    wn = json.loads((BRAINS / "window_net.json").read_text())
    m = wn["policy"]["model"]
    rule = wn["policy"]["rule"]
    roster = m["roster"]
    center = np.asarray(m["center"], dtype=np.float32)
    gain = np.asarray(m["gain"], dtype=np.float32)
    tw = np.asarray(m["weights"], dtype=np.float32)
    t_layers = unpack_ts_mlp(tw, [84, 64, 40, 21])

    morph_map = extract_morphology(roster)
    M_raw = np.asarray([morph_map[b] for b in roster], dtype=np.float32)
    mc = M_raw.mean(axis=0)
    mg = 1.0 / np.maximum(M_raw.std(axis=0), 1e-4)
    M_norm = np.clip((M_raw - mc) * mg, -5.0, 5.0).astype(np.float32)

    print("Extracted morphology for %d bodies (dim=8):" % len(roster))
    for b in roster[:6]:
        print("  %-15s %s" % (b, morph_map[b]))

    rng = np.random.default_rng(202701)
    N = 260000
    # Mix standard Gaussian (realistic normalized states) + wider tail samples
    Xn = np.where(
        rng.random((N, 1)) < 0.80,
        rng.normal(0.0, 1.0, (N, 58)),
        rng.uniform(-3.0, 3.0, (N, 58)),
    ).astype(np.float32)
    Xn = np.clip(Xn, -5.0, 5.0)
    bi = rng.integers(0, len(roster), size=N)
    V_all, Y_all = teacher_forward(t_layers, Xn, bi)
    X_all = np.concatenate([Xn, M_norm[bi]], axis=1).astype(np.float32)

    # 1) Leave-4-bodies-out zero-shot skin #27+ validation
    hold_ids = [roster.index(b) for b in HOLDOUT]
    is_hold = np.isin(bi, hold_ids)
    _, cv = train_model(
        X_all[~is_hold], V_all[~is_hold],
        X_all[is_hold], V_all[is_hold], Y_all[is_hold],
        rule, epochs=48, seed=101,
    )
    print("LEAVE-4-OUT (%s): mae_raw=%.5f mae_prob=%.5f mae_adv=%.5f choice_agree=%.2f%%" % (
        ",".join(HOLDOUT), cv["mae_raw"], cv["mae_prob"], cv["mae_adv"], cv["choice_agree"] * 100.0
    ))

    # 2) Final 26-body WindowNetV2
    val_mask = rng.random(N) < 0.10
    model, fin = train_model(
        X_all[~val_mask], V_all[~val_mask],
        X_all[val_mask], V_all[val_mask], Y_all[val_mask],
        rule, epochs=52, seed=202,
    )
    print("FINAL 26-BODY: mae_raw=%.5f mae_prob=%.5f mae_adv=%.5f choice_agree=%.2f%%" % (
        fin["mae_raw"], fin["mae_prob"], fin["mae_adv"], fin["choice_agree"] * 100.0
    ))

    # Pack weights in exact web/TS flat row-major order (W, b) per layer
    flat_w = []
    for layer in model.net:
        if isinstance(layer, nn.Linear):
            flat_w.extend(layer.weight.detach().numpy().reshape(-1).astype(float).tolist())
            flat_w.extend(layer.bias.detach().numpy().reshape(-1).astype(float).tolist())
    assert len(flat_w) == (66 + 1) * 64 + (64 + 1) * 40 + (40 + 1) * 21 == 7749

    # Parity vectors: 26 real bodies + 6 synthetic unseen skin #27+ bodies
    pv_rng = np.random.default_rng(777)
    w_layers = unpack_ts_mlp(np.asarray(flat_w, dtype=np.float32), [66, 64, 40, 21])
    parity_vectors = []
    for i in range(32):
        if i < 26:
            bid = roster[i]
            morph = M_raw[i].copy()
        else:
            bid = f"synthetic_skin_{27 + (i - 26)}"
            # Perturb office_worker morphology (+-12% mass/limbs, +-10% speed)
            base_m = np.asarray(morph_map["office_worker"], dtype=np.float32)
            morph = base_m + pv_rng.normal(0.0, [0.12, 0.06, 0.08, 0.08, 0.0, 0.0, 0.0, 0.02]).astype(np.float32)
        raw_x = (pv_rng.normal(0.0, 1.0, 58) / np.maximum(gain, 1e-4) + center).astype(np.float32)
        x66 = np.concatenate([
            np.clip((raw_x - center) * gain, -5.0, 5.0),
            np.clip((morph - mc) * mg, -5.0, 5.0),
        ]).astype(np.float32)
        h = np.tanh(x66 @ w_layers[0][0].T + w_layers[0][1])
        z = np.tanh(h @ w_layers[1][0].T + w_layers[1][1])
        v = z @ w_layers[2][0].T + w_layers[2][1]
        out = np.empty(21, dtype=np.float32)
        for a in range(3):
            t = v[:7] + BASIS[a, 1] * v[7:14] + BASIS[a, 2] * v[14:21]
            out[a * 7 : a * 7 + 6] = sigmoid_np(t[:6])
            out[a * 7 + 6] = t[6]
        parity_vectors.append({
            "body": bid,
            "unseen_synthetic": i >= 26,
            "input": raw_x.astype(float).tolist(),
            "morph": morph.astype(float).tolist(),
            "output": out.astype(float).tolist(),
        })

    bundle = {
        "name": "window_net_v2",
        "branch": "train/engine-26-terrain",
        "arch": "MLP(58+8 morph->64->40->21,tanh)",
        "cadence": "0.5Hz",
        "tier": "T0",
        "params": len(flat_w),
        "notes": "Roster-agnostic replacement for window_net (7,749 vs 8,901 params). Accepts arbitrary skins #27+ via 8 continuous morphology features.",
        "model": {
            "name": "rush-window-v2",
            "heads": HEADS,
            "morph_layout": ["log_mass_over_70", "rest_pelvis_z", "rest_head_z", "nominal_speed", "is_crawler", "n_arms_over_2", "n_legs_over_2", "body_radius"],
            "center": center.astype(float).tolist(),
            "gain": gain.astype(float).tolist(),
            "morph_center": mc.astype(float).tolist(),
            "morph_gain": mg.astype(float).tolist(),
            "weights": flat_w,
            "rule": rule,
            "morphology_26": morph_map,
        },
        "metrics": {
            "leave_4_out": {"bodies": HOLDOUT, **cv},
            "final_26_body": fin,
        },
        "parity_vectors": parity_vectors,
    }
    out_path = BRAINS / "window_net_v2.json"
    out_path.write_text(json.dumps(bundle))
    print("Wrote %s (%d B, %d params, %d parity vecs)" % (out_path, out_path.stat().st_size, len(flat_w), len(parity_vectors)))


if __name__ == "__main__":
    main()
