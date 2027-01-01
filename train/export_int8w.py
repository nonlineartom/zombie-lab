"""Export an FP32 policy.json bundle to compact per-row symmetric INT8 weights (FP16 scales/biases,
FP32 obs normalization) and verify parity against test_vectors using both exact ELU and exp2_p3.

Usage:
  .venv/bin/python export_int8w.py <in_policy_json> <out_dir>
"""
from __future__ import annotations

import base64
import hashlib
import json
import struct
import sys
from pathlib import Path

import numpy as np


def elu_exact(v: np.ndarray) -> np.ndarray:
    v = v.astype(np.float32, copy=False)
    return np.where(v > 0.0, v, np.expm1(np.clip(v, -80.0, 0.0))).astype(np.float32)


def elu_exp2_p3(v: np.ndarray) -> np.ndarray:
    """Exact numpy twin of infer_bench.c elu_exp2p3_v (0.000009 MAE vs exact ELU)."""
    v = v.astype(np.float32, copy=False)
    xc = np.maximum(v, np.float32(-18.0))
    t = xc * np.float32(1.4426950408889634)
    k = np.floor(t).astype(np.float32)
    f = t - k
    p = np.float32(0.22451634404563023) + np.float32(0.07908570124787015) * f
    p = np.float32(0.6963905466553749) + p * f
    p = np.float32(0.9998966910282049) + p * f
    pow2k = np.exp2(k).astype(np.float32)
    neg = np.where(v <= np.float32(-18.0), np.float32(-1.0), pow2k * p - np.float32(1.0))
    return np.where(v > np.float32(0.0), v, neg).astype(np.float32)


def decode_f32(b64: str, shape: tuple[int, ...]) -> np.ndarray:
    return np.frombuffer(base64.b64decode(b64), dtype="<f4").reshape(shape).copy()


def export_one(src: Path, out_dir: Path) -> dict:
    b = json.loads(src.read_text())
    out_dir.mkdir(parents=True, exist_ok=True)
    mu = np.asarray(b["obs_mean"], dtype="<f4")
    sd = np.asarray(b["obs_std"], dtype="<f4")
    clip = float(b["obs_clip"])
    layers_meta = []
    blob = bytearray()
    # Binary header: magic(8) + n_obs(u32) + n_layers(u32) + obs_clip(f32)
    blob.extend(b"ZINT8W01")
    blob.extend(struct.pack("<IIf", len(mu), len(b["layers"]), clip))
    blob.extend(mu.tobytes())
    blob.extend(sd.tobytes())

    q_layers = []
    fp_layers = []
    for L in b["layers"]:
        n_in, n_out = int(L["in"]), int(L["out"])
        w = decode_f32(L["w_b64"], (n_out, n_in))
        bi = decode_f32(L["b_b64"], (n_out,))
        fp_layers.append((w, bi))
        amax = np.max(np.abs(w), axis=1)
        scale_f16 = np.maximum(amax / 127.0, 1e-8).astype("<f2")
        scale_f32 = scale_f16.astype(np.float32)
        wq = np.clip(np.rint(w / scale_f32[:, None]), -127, 127).astype(np.int8)
        bi_f16 = bi.astype("<f2")
        q_layers.append((wq.astype(np.float32) * scale_f32[:, None], bi_f16.astype(np.float32)))

        w_off = len(blob); blob.extend(wq.tobytes())
        # Align float16 arrays to 2 bytes (already aligned if padded)
        if len(blob) % 2: blob.append(0)
        s_off = len(blob); blob.extend(scale_f16.tobytes())
        b_off = len(blob); blob.extend(bi_f16.tobytes())
        if len(blob) % 4: blob.extend(b"\x00" * (4 - (len(blob) % 4)))
        layers_meta.append({
            "in": n_in, "out": n_out,
            "w_i8_offset": w_off, "w_i8_bytes": int(wq.nbytes),
            "scale_f16_offset": s_off, "scale_f16_bytes": int(scale_f16.nbytes),
            "bias_f16_offset": b_off, "bias_f16_bytes": int(bi_f16.nbytes),
        })

    bin_path = out_dir / "weights.int8w.bin"
    bin_path.write_bytes(blob)

    def run(layers, x, act_fn):
        h = np.clip((x - mu) / sd, -clip, clip).astype(np.float32)
        for idx, (w, bi) in enumerate(layers):
            h = h @ w.T + bi
            if idx != len(layers) - 1:
                h = act_fn(h)
        return h

    vecs = b.get("test_vectors", [])
    err_fp_ref = err_i8_exact = err_i8_exp2 = 0.0
    mae_i8_exp2 = 0.0
    if vecs:
        X = np.asarray([v["obs"] for v in vecs], dtype=np.float32)
        Y_ref = np.asarray([v["action"] for v in vecs], dtype=np.float32)
        Y_fp = run(fp_layers, X, elu_exact)
        Y_q_exact = run(q_layers, X, elu_exact)
        Y_q_exp2 = run(q_layers, X, elu_exp2_p3)
        err_fp_ref = float(np.max(np.abs(Y_fp - Y_ref)))
        err_i8_exact = float(np.max(np.abs(Y_q_exact - Y_fp)))
        err_i8_exp2 = float(np.max(np.abs(Y_q_exp2 - Y_fp)))
        mae_i8_exp2 = float(np.mean(np.abs(Y_q_exp2 - Y_fp)))

    meta = {
        "format": "zlab-int8w-v1",
        "policy_id": b["policy_id"],
        "bodies": b.get("bodies") or ([b["body"]] if b.get("body") else None),
        "obs_version": b.get("obs_version", 2),
        "obs_dim": int(b["obs_dim"]),
        "act_dim": int(b["act_dim"]),
        "terrain": int(b.get("terrain", 0) or 0),
        "activation": "elu_exp2_p3",
        "quant": "per_row_sym_int8_scale_f16_bias_f16_norm_f32",
        "action_filter": b.get("action_filter"),
        "speed_cmd": b.get("speed_cmd"),
        "tone": b.get("tone"),
        "stoop": b.get("stoop"),
        "stun": b.get("stun"),
        "feeble": b.get("feeble"),
        "vig_muscle": b.get("vig_muscle"),
        "limp_flex": b.get("limp_flex"),
        "context": b.get("context"),
        "layers": layers_meta,
        "weights_file": "weights.int8w.bin",
        "weights_bytes": len(blob),
        "weights_sha256": hashlib.sha256(blob).hexdigest(),
        "fp32_policy_sha256": hashlib.sha256(src.read_bytes()).hexdigest(),
        "model_sha256": b.get("meta", {}).get("model_sha256"),
        "parity": {
            "fp32_vs_ref_max_err": err_fp_ref,
            "int8w_exact_elu_max_err": err_i8_exact,
            "int8w_exp2_p3_max_err": err_i8_exp2,
            "int8w_exp2_p3_mae": mae_i8_exp2,
            "n_vectors": len(vecs),
        },
        "test_vectors": vecs,
    }
    (out_dir / "policy.int8w.json").write_text(json.dumps(meta, separators=(",", ":")))
    return meta


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: export_int8w.py <in_policy_json> <out_dir>")
    m = export_one(Path(sys.argv[1]), Path(sys.argv[2]))
    p = m["parity"]
    pid, wb = m["policy_id"], m["weights_bytes"]
    print("%-24s %7d B  max_err(exact)=%.5f  max_err(exp2_p3)=%.5f  mae=%.5f" % (m["policy_id"], m["weights_bytes"], p["int8w_exact_elu_max_err"], p["int8w_exp2_p3_max_err"], p["int8w_exp2_p3_mae"]))
