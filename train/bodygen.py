"""Generate a physics body (MJCF world) from a rigged GLB: segment lengths from bones, girth and mass from the skinned mesh.

  uv run python bodygen.py ../assets/zombies/lanky_stalker/lanky_stalker_rigged.glb     -> ../model/bodies/lanky_stalker.xml
  uv run python bodygen.py --mesh-fit [--out DIR] ../assets/zombies_fit/mutant_arm/mutant_arm_rigged.glb
--mesh-fit measures girth, segment masses, segment offsets, head and soles from the solid mesh (voxels) instead of from
vertex percentiles and fixed ratios. Without the flag the output is unchanged.
Missing limbs are simply absent from the body (no legs -> an arm-driven crawler). The source GLB is only read.
Same joint naming, sign conventions, arena and player as model/lab.xml, so the same trainer and browser code run it.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

from rig_inspect import load_gltf, local

DENSITY = 1000.0

# Muscle tone, for a 70 kg body with 0.92 m hips; scaled per body like the first model's motors (--mesh-fit bodies only).
#   kp, kv      how firmly the joint follows its target: low = loose, dangling, late
#   limit       peak torque, N m (hips and knees about two thirds of a fit adult's)
#   wmax        rad/s at which a muscle has no torque left. Force falls in a straight line up to there while it shortens, so
#               nothing can snap: this is what stops a zombie firing itself upright. Lengthening (braking) keeps full force.
#   damp, grit  passive damping (N m s/rad) and dry friction (N m): stiff, gritty legs; free arms
TONE = dict(
    lumbar_z=(120, 10, 55, 3.5, 3.0, 1.0), lumbar_y=(220, 18, 125, 3.5, 4.0, 1.0), lumbar_x=(140, 12, 75, 3.5, 3.0, 1.0),
    shoulder_y=(45, 3.5, 65, 9, 0.5, 0.0), shoulder_x=(45, 3.5, 65, 9, 0.5, 0.0), shoulder_z=(18, 1.5, 28, 9, 0.3, 0.0), elbow=(40, 3, 50, 10, 0.35, 0.0),
    hip_x=(220, 20, 95, 6.5, 3.0, 3.0), hip_z=(120, 10, 55, 6.5, 2.0, 2.0), hip_y=(280, 26, 145, 6.5, 3.0, 3.0),
    knee=(280, 26, 150, 8, 3.0, 4.0), ankle_y=(130, 10, 90, 7, 1.5, 2.0), ankle_x=(70, 5, 40, 7, 1.0, 1.0))
CT = {5126: ("<f4", 4), 5123: ("<u2", 2), 5121: ("<u1", 1), 5125: ("<u4", 4)}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    g = json.loads(b[20 : 20 + n])
    off = 20 + n
    m = struct.unpack("<I", b[off : off + 4])[0]
    return g, b[off + 8 : off + 8 + m]


def accessor(g, binb, i):
    a = g["accessors"][i]
    bv = g["bufferViews"][a["bufferView"]]
    dt, sz = CT[a["componentType"]]
    nc = NC[a["type"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride", sz * nc)
    if stride == sz * nc:
        arr = np.frombuffer(binb, dt, a["count"] * nc, start).reshape(a["count"], nc)
    else:
        arr = np.stack([np.frombuffer(binb, dt, nc, start + k * stride) for k in range(a["count"])])
    return arr.astype(float)


def bind_pose(path, tris=False):
    """Bone world positions and skinned vertex positions in the bind pose, physics frame (x fwd, y left, z up)."""
    g, binb = read_glb(path)
    nodes = g["nodes"]
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    W = {}

    def world(i):
        if i not in W:
            W[i] = (world(parent[i]) if i in parent else np.eye(4)) @ local(nodes[i])
        return W[i]

    skin = g["skins"][0]
    joints = skin["joints"]
    ibm = accessor(g, binb, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    names = [nodes[j].get("name") for j in joints]
    jw = np.stack([world(j) for j in joints])
    V, JJ, WW, TRI, base = [], [], [], [], 0
    for mesh in g["meshes"]:
        for p in mesh["primitives"]:
            at = p["attributes"]
            if "JOINTS_0" not in at:
                continue
            V.append(accessor(g, binb, at["POSITION"]))
            JJ.append(accessor(g, binb, at["JOINTS_0"]).astype(int))
            WW.append(accessor(g, binb, at["WEIGHTS_0"]))
            TRI.append(accessor(g, binb, p["indices"]).astype(int).reshape(-1, 3) + base)
            base += len(V[-1])
    V, JJ, WW = np.concatenate(V), np.concatenate(JJ), np.concatenate(WW)
    WW = WW / np.maximum(WW.sum(1, keepdims=True), 1e-9)
    Vh = np.concatenate([V, np.ones((len(V), 1))], 1)
    skinM = jw @ ibm
    out = np.zeros((len(V), 3))
    for k in range(4):
        out += WW[:, k : k + 1] * np.einsum("nij,nj->ni", skinM[JJ[:, k]], Vh)[:, :3]
    to_phys = lambda p: np.stack([p[..., 2], p[..., 0], p[..., 1]], -1)  # rig (x left, y up, z fwd) -> physics
    bones = {n: to_phys(jw[i][:3, 3]) for i, n in enumerate(names)}
    dom = np.array(names, dtype=object)[JJ[np.arange(len(V)), WW.argmax(1)]]
    T = np.concatenate(TRI)
    vol = abs(float(np.einsum("ij,ij->i", out[T[:, 0]], np.cross(out[T[:, 1]], out[T[:, 2]])).sum()) / 6.0)
    return (bones, to_phys(out), dom, vol, T) if tris else (bones, to_phys(out), dom, vol)


def voxelise(V, T, dom, h=0.01):
    """Solid voxels of a (possibly self-overlapping) mesh by winding number along z, each labelled with the dominant bone of its nearest vertex."""
    lo = V.min(0) - h
    n = np.ceil((V.max(0) + h - lo) / h).astype(int)
    o = lo[:2] + np.array([0.00037, 0.00053])  # keep rays off vertices and edges
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    W = np.zeros((n[0], n[1], n[2] + 1), np.int32)
    for t in np.where(np.abs(area) > 1e-14)[0]:
        P = np.stack([a[t], b[t], c[t]])
        i0, i1 = np.ceil((P[:, :2].min(0) - o) / h - 0.5).astype(int), np.floor((P[:, :2].max(0) - o) / h - 0.5).astype(int)
        if (i1 < i0).any():
            continue
        ix, iy = np.meshgrid(np.arange(i0[0], i1[0] + 1), np.arange(i0[1], i1[1] + 1), indexing="ij")
        x, y = o[0] + (ix + 0.5) * h, o[1] + (iy + 0.5) * h
        w1 = ((x - a[t, 0]) * (c[t, 1] - a[t, 1]) - (y - a[t, 1]) * (c[t, 0] - a[t, 0])) / area[t]
        w2 = ((b[t, 0] - a[t, 0]) * (y - a[t, 1]) - (b[t, 1] - a[t, 1]) * (x - a[t, 0])) / area[t]
        ok = (w1 >= 0) & (w2 >= 0) & (w1 + w2 <= 1)
        z = a[t, 2] + w1[ok] * (b[t, 2] - a[t, 2]) + w2[ok] * (c[t, 2] - a[t, 2])
        np.add.at(W, (ix[ok], iy[ok], np.clip(np.ceil((z - lo[2]) / h - 0.5).astype(int), 0, n[2])), int(np.sign(area[t])))
    X = lo + (np.argwhere(np.cumsum(W, 2)[:, :, :-1] != 0) + 0.5) * h
    v2, near = (V**2).sum(1), []
    for k in range(0, len(X), 4000):
        near.append((X[k : k + 4000] @ V.T * 2 - v2).argmax(1))
    return X, dom[np.concatenate(near)], h**3


def turn(a, b):
    """Shortest rotation taking direction a to direction b (the same alignment web/src/skin.ts applies)."""
    a, b = np.asarray(a, float) / np.linalg.norm(a), np.asarray(b, float) / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / max(1 + c, 1e-6)


def segment(X, dv, a, b, ref):
    """A limb segment measured from its solid: area-equivalent radius, and where its middle lies relative to the joint line a->b,
    in the frame of the physics body (whose rest direction is ref)."""
    L = float(np.linalg.norm(b - a))
    q = (X - a) @ turn(ref, b - a)
    t = q @ np.asarray(ref, float)
    k = (t > 0.1 * L) & (t < 0.95 * L)
    if k.sum() < 20:
        return None
    ends = []
    for lo, hi in ((0.1, 0.45), (0.55, 0.95)):
        m = (t > lo * L) & (t < hi * L)
        ends.append(q[m][:, :2].mean(0) if m.sum() > 10 else q[k][:, :2].mean(0))
    return float(np.sqrt(k.sum() * dv / (np.pi * 0.85 * L))), ends[0], ends[1]


def girth(verts, dom, bone_names, a, b, lo=0.03, pct=60):
    """Typical distance of a segment's vertices from its axis a->b."""
    sel = np.isin(dom, bone_names)
    if sel.sum() < 20:
        return lo
    v = verts[sel] - a
    ax = (b - a) / max(np.linalg.norm(b - a), 1e-6)
    t = v @ ax
    keep = (t > -0.02) & (t < np.linalg.norm(b - a) + 0.02)
    if keep.sum() < 20:
        keep[:] = True
    d = np.linalg.norm(v[keep] - np.outer(t[keep], ax), axis=1)
    return float(max(np.percentile(d, pct), lo))


def cap_mass(r, length):
    return DENSITY * (np.pi * r * r * length + 4 / 3 * np.pi * r**3)


# Muscle goes by mass x hip height, which misjudges a body whose trunk is out of proportion to its legs. Factors (legs, spine) that bring these to the
# margins the first cast has (margins.py: hip about 1.8, knee about 2, spine about 1.5 times what the pose needs). 28 Dec 2026: measured, not tuned by eye.
PROPORTION = dict(ball=(2.0, 2.15), big_head=(1.2, 1.75), one_leg=(1.75, 1.0), tiny_husk=(0.42, 0.5), half_crawler=(1.0, 2.3))


# Slow strength for climbing (29 Dec 2026): one leg could push the body up a step of only 4 to 8 cm (step_height.py). Hips and knees 1.4 times as strong and
# a quarter slower, so their peak power, force times speed, stays where it was: about 3 N m per kg at the knee, a fit adult's.
CLIMBS = {"office_worker", "nurse", "builder", "hoodie_teen", "farmer", "hoodie_premium", "one_arm", "mutant_arm", "lanky_stalker", "riot_officer", "bride", "chef", "old_woman", "runner", "armless", "scythe_arm", "stilt_legs", "two_heads", "tiny_husk"}
DRAGS = {"one_leg"}
PULL = dict(half_crawler=1.55, one_leg=1.6)  # measured 28 Dec 2026: 0.92 and 0.55 of the drag before


def build(path, out_dir, mesh_fit=False, arms_out=0.0):
    name = Path(path).parent.name
    B, V, dom, mesh_vol, T = bind_pose(path, tris=True)
    has = lambda n: n in B
    f = lambda x: f"{x:.4f}"
    g0 = lambda x: f"{round(float(x), 4) + 0.0:g}"  # "0" stays "0"
    L = lambda a, b: float(np.linalg.norm(B[a] - B[b]))
    report = dict(name=name, source=str(path), parts={}, missing=[])
    legs = {s: has(f"{S}UpLeg") and has(f"{S}Leg") and has(f"{S}Foot") for s, S in (("l", "Left"), ("r", "Right"))}
    arms = {}
    for s, S in (("l", "Left"), ("r", "Right")):
        arms[s] = "full" if has(f"{S}ForeArm") and has(f"{S}Hand") else "stump" if has(f"{S}Arm") else None
    any_legs = any(legs.values())
    drags = mesh_fit and (not any_legs or name in DRAGS)  # lives on its belly; a leg it still has pushes from behind
    knee_name = 'shank' if name in DRAGS else 'knee'  # trainer and page take a body without a motor called knee for a crawler

    # ---- torso ----
    hips = B["Hips"]
    tors = V[np.isin(dom, ["Hips", "Spine02", "Spine01", "Spine", "LeftShoulder", "RightShoulder"])]
    def slab(z0, z1):
        s = tors[(tors[:, 2] >= z0) & (tors[:, 2] < z1)]
        if len(s) < 30:
            return 0.1, 0.15
        return float(np.percentile(np.abs(s[:, 0] - np.median(s[:, 0])), 85)), float(np.percentile(np.abs(s[:, 1] - hips[1]), 90))
    neck = B["neck"]
    span = neck[2] - hips[2]
    lumbar_z = hips[2] + 0.12 * span if not has("Spine02") else min(B["Spine02"][2], hips[2] + 0.3 * span)
    if mesh_fit:
        X_, lab, dv = voxelise(V, T, dom)
        side = lambda n: lab == n
        for S, sg in (("Left", 1), ("Right", -1)):  # flesh above the hip joint or inside the shoulder joint belongs to the trunk
            if legs[S[0].lower()]:
                lab[side(f"{S}UpLeg") & (X_[:, 2] > B[f"{S}UpLeg"][2])] = "Hips"
            if arms[S[0].lower()]:
                lab[side(f"{S}Arm") & (sg * (X_[:, 1] - B[f"{S}Arm"][1]) < -0.02)] = f"{S}Shoulder"
        trunk = np.isin(lab, ["Hips", "Spine02", "Spine01", "Spine", "LeftShoulder", "RightShoulder"])
        zc = [hips[2] - 1.0, lumbar_z, lumbar_z + 0.45 * (neck[2] - lumbar_z), neck[2] + 1.0]
        slabs = []
        for z0, z1 in zip(zc[:-1], zc[1:]):
            v = X_[trunk & (X_[:, 2] >= z0) & (X_[:, 2] < z1)]
            core = v[(v[:, 2] > hips[2] - 0.05) & (v[:, 2] < neck[2])]
            core = core if len(core) > 50 else v
            # 1.9 sigma: 2.0 for an ellipse, 1.73 for a box
            slabs.append(dict(n=len(v), r=1.9 * core[:, 0].std(), w=1.9 * core[:, 1].std(), x=core[:, 0].mean() - hips[0], y=core[:, 1].mean() - hips[1]))
        report["trunk"] = [{k: round(float(v), 3) for k, v in q.items()} for q in slabs]
    pel_r, pel_w = slab(hips[2] - 0.12 * span - 0.05, lumbar_z)
    abd_r, abd_w = slab(lumbar_z, lumbar_z + 0.45 * (neck[2] - lumbar_z))
    che_r, che_w = slab(lumbar_z + 0.45 * (neck[2] - lumbar_z), neck[2])
    if mesh_fit:
        (pel_r, pel_w), (abd_r, abd_w), (che_r, che_w) = ((q["r"], q["w"]) for q in slabs)
        che_w = min([che_w] + [abs(B[f"{S}Arm"][1] - hips[1]) for S in ("Left", "Right") if has(f"{S}Arm")])
        # fore/aft offsets the vertical model leaves out: lumbar joint from pelvis, neck from lumbar joint (a hunch stays a hunch)
        lx = float(np.clip(B["Spine02"][0] - hips[0], -0.12, 0.12)) if has("Spine02") else 0.0
        nx = float(np.clip(neck[0] - hips[0] - lx, -0.2, 0.2))
    # torso capsules lie left-right, so their radius is the half-depth; it may not exceed the half-width
    pel_r, abd_r, che_r = min(pel_r, 0.95 * pel_w), min(abd_r, 0.95 * abd_w), min(che_r, 0.95 * che_w)
    tors_x = float(np.median(tors[:, 0])) - hips[0]  # belly or hump offset fore/aft
    # a belly may not hang below mid-thigh: the legs must stay free to move (extra girth is kept as mass)
    if has("LeftLeg") or has("RightLeg"):
        knee_z = max(B[n][2] for n in ("LeftLeg", "RightLeg") if has(n))
        mid = 0.5 * (knee_z + hips[2])
        abd_c = lumbar_z + 0.25 * (neck[2] - lumbar_z)
        capped = (min(pel_r, hips[2] - mid), min(abd_r, abd_c - mid))
        report["belly_capped"] = bool(capped[0] < pel_r or capped[1] < abd_r)
        pel_r, abd_r = capped
    head_top = B["head_end"][2] if has("head_end") else neck[2] + 0.25
    head_r = max((head_top - neck[2]) * 0.42, 0.06)
    tx = [tors_x * 0.3, tors_x, tors_x * 0.6]  # fore/aft centre of pelvis, abdomen, chest
    if not mesh_fit:
        lx = nx = 0.0
    head_c = np.array([0.01, 0.0, head_r * 1.35])
    if mesh_fit:
        tors_x = slabs[1]["x"]
        tx = [slabs[0]["x"], slabs[1]["x"] - lx, slabs[2]["x"] - lx]
        head_top = float(V[:, 2].max())
        hv = X_[np.isin(lab, ["Head", "head_end", "headfront"])]
        head_r = float((3 * len(hv) * dv / (4 * np.pi)) ** (1 / 3))
        head_c = np.array([np.clip(hv[:, 0].mean() - neck[0], -0.07, 0.07), 0.0, max(hv[:, 2].mean() - neck[2], head_r)])
    twin = None  # a second head (bones neck2, Head2): its own floppy neck, no muscle of its own; then neither head sits over the middle
    if mesh_fit and has("Head2"):
        h2 = X_[lab == "Head2"]
        r2 = float((3 * len(h2) * dv / (4 * np.pi)) ** (1 / 3))
        twin = dict(y1=float(neck[1] - hips[1]), y2=float(B["neck2"][1] - hips[1]), x=float(np.clip(B["neck2"][0] - hips[0] - lx, -0.2, 0.2)), z=float(B["neck2"][2]),
                    r=r2, c=np.array([np.clip(h2[:, 0].mean() - B["neck2"][0], -0.07, 0.07), 0.0, max(h2[:, 2].mean() - B["neck2"][2], r2)]))
    hl = lambda w, r: max(w - r, 0.01)

    masses = {}
    masses["pelvis"] = cap_mass(pel_r, 2 * hl(pel_w, pel_r))
    masses["abdomen"] = cap_mass(abd_r, 2 * hl(abd_w, abd_r))
    masses["chest"] = cap_mass(che_r, 2 * hl(che_w, che_r))
    masses["head"] = 4 / 3 * np.pi * head_r**3 * DENSITY * 1.1

    limbs = {}
    for s, S in (("l", "Left"), ("r", "Right")):
        if legs[s]:
            hip, knee, ank = B[f"{S}UpLeg"], B[f"{S}Leg"], B[f"{S}Foot"]
            th, sh = L(f"{S}UpLeg", f"{S}Leg"), L(f"{S}Leg", f"{S}Foot")
            rt = girth(V, dom, [f"{S}UpLeg"], hip, knee, 0.04)
            rs = girth(V, dom, [f"{S}Leg"], knee, ank, 0.03)
            rt, rs = min(rt, 0.45 * th), min(rs, 0.4 * sh)
            fit_t = fit_s = None
            if mesh_fit:
                fit_t = segment(X_[side(f"{S}UpLeg")], dv, hip, knee, (0, 0, -1))
                fit_s = segment(X_[side(f"{S}Leg")], dv, knee, ank, (0, 0, -1))
                rt, rs = (fit_t[0] if fit_t else rt), (fit_s[0] if fit_s else rs)
            half_gap = max(abs(hip[1] - hips[1]), 0.03)  # legs must not overlap each other at rest
            rt, rs = min(rt, 0.98 * half_gap), min(rs, 0.9 * half_gap)
            ankle_h = max(ank[2], 0.05)
            toe = B.get(f"{S}ToeBase", ank + np.array([0.12, 0, -ankle_h]))
            foot_len = max(1.9 * abs(toe[0] - ank[0]), 0.16)
            limbs[f"{s}_leg"] = dict(hip_y=float(hip[1] - hips[1]), hip_z=float(hip[2] - hips[2]), th=th, sh=sh, rt=rt, rs=rs, ankle_h=ankle_h, foot_len=foot_len, foot_r=float(np.clip(min(0.03 * max(rs / 0.05, 1), 0.5 * ankle_h, 0.45 * half_gap), 0.012, 0.07)))
            g_ = limbs[f"{s}_leg"]
            if mesh_fit:
                zero = np.zeros(2)
                g_["hip_x"] = float(hip[0] - hips[0])
                g_["off_t"], g_["off_s"] = ([np.clip(o, -0.06, 0.06) for o in f[1:]] if f else [zero, zero] for f in (fit_t, fit_s))
                for o in g_["off_t"] + g_["off_s"]:
                    o[1] = 0.0  # keep the legs apart as rigged
                sole = V[np.isin(dom, [f"{S}Foot", f"{S}ToeBase"])]
                sole = sole[sole[:, 2] < sole[:, 2].min() + 0.03]
                heel, tip = np.percentile(sole[:, 0], [1, 99]) - ank[0]
                hw = 0.5 * float(np.ptp(np.percentile(sole[:, 1], [2, 98])))
                fr = float(np.clip(0.4 * hw, 0.018, min(0.03, 0.5 * ankle_h)))
                g_.update(foot_r=fr, foot_len=float(tip - heel), heel=float(heel + fr), tip=float(tip - fr), foot_hw=hw)
            masses[f"{s}_thigh"], masses[f"{s}_shin"] = cap_mass(rt, th - 2 * rt * 0.3), cap_mass(rs, sh)
            masses[f"{s}_foot"] = 2 * cap_mass(limbs[f"{s}_leg"]["foot_r"], foot_len)
        else:
            report["missing"].append(f"{s}_leg")
        if arms[s]:
            sho = B[f"{S}Arm"]
            if arms[s] == "full":
                ua, fa = L(f"{S}Arm", f"{S}ForeArm"), L(f"{S}ForeArm", f"{S}Hand")
                ru = girth(V, dom, [f"{S}Arm"], sho, B[f"{S}ForeArm"], 0.025)
                rf = girth(V, dom, [f"{S}ForeArm"], B[f"{S}ForeArm"], B[f"{S}Hand"], 0.02)
                hv = V[dom == f"{S}Hand"]
                hand_len = float(np.percentile(np.linalg.norm(hv - B[f"{S}Hand"], axis=1), 90)) if len(hv) > 20 else 0.1
                rh = max(rf * 1.05, 0.03)
                if mesh_fit:
                    fu = segment(X_[side(f"{S}Arm")], dv, sho, B[f"{S}ForeArm"], (0, 0, -1))
                    ff = segment(X_[side(f"{S}ForeArm")], dv, B[f"{S}ForeArm"], B[f"{S}Hand"], (0, 0, -1))
                    ru, rf = max(fu[0] if fu else ru, 0.02), max(ff[0] if ff else rf, 0.018)
                    vh = side(f"{S}Hand").sum() * dv
                    rh = float(np.clip(np.sqrt(vh / (np.pi * max(hand_len, 0.05))), 0.025, 0.45 * hand_len))
            else:
                sv = V[dom == f"{S}Arm"]
                ua = float(np.percentile(np.linalg.norm(sv - sho, axis=1), 85)) if len(sv) > 20 else 0.15
                ru, fa, rf, hand_len, rh = girth(V, dom, [f"{S}Arm"], sho, sho + np.array([0, (1 if s == "l" else -1) * ua, 0]), 0.03), 0, 0, 0, 0
            ru, rf = min(ru, 0.45 * ua), (min(rf, 0.45 * fa) if fa else 0)
            limbs[f"{s}_arm"] = dict(kind=arms[s], y=float(sho[1] - hips[1]), z=float(sho[2] - lumbar_z), ua=ua, fa=fa, ru=ru, rf=rf, hand_len=hand_len, rh=rh)
            if mesh_fit:
                limbs[f"{s}_arm"]["x"] = float(np.clip(sho[0] - hips[0] - lx, -0.1, 0.1))
            masses[f"{s}_upper_arm"] = cap_mass(ru, ua)
            if arms[s] == "full":
                masses[f"{s}_forearm"] = cap_mass(rf, fa)
                masses[f"{s}_hand"] = cap_mass(rh, max(hand_len - rh, 0.02)) * 1.3  # hands carry weight
            else:
                report["missing"].append(f"{s}_forearm")
        else:
            report["missing"].append(f"{s}_arm")

    if mesh_fit:  # segment masses from segment volumes, not from capsules
        vol = lambda *n: max(float(np.isin(lab, n).sum()) * dv, 1e-5) * DENSITY
        for key, q in zip(("pelvis", "abdomen", "chest"), slabs):
            masses[key] = max(q["n"] * dv, 1e-5) * DENSITY
        masses["head"] = vol("neck", "Head", "head_end", "headfront") * 1.1
        if twin:
            masses["head2"] = vol("neck2", "Head2") * 1.1
        for s, S in (("l", "Left"), ("r", "Right")):
            for key, n in ((f"{s}_thigh", ("UpLeg",)), (f"{s}_shin", ("Leg",)), (f"{s}_foot", ("Foot", "ToeBase")), (f"{s}_upper_arm", ("Arm",)), (f"{s}_forearm", ("ForeArm",)), (f"{s}_hand", ("Hand",))):
                if key in masses:
                    masses[key] = vol(*[S + x for x in n]) * (1.3 if key.endswith("hand") else 1.0)
    # Mass rule. The skinned mesh includes clothes, hair and loose skin, so its volume overstates the flesh.
    #   up to a reference volume for the body's height (0.030 * h^2 m^3): 800 kg/m^3
    #   bulk beyond that (bloat, fat, padding, gas): 450 kg/m^3
    # A body with no legs has no standing height, so all of it counts at 800.
    height = float(head_top) if any_legs else None
    v_ref = 0.030 * height**2 if height else mesh_vol
    target = 800.0 * min(mesh_vol, v_ref) + 450.0 * max(mesh_vol - v_ref, 0.0)
    report["mass_rule"] = dict(height_m=height and round(height, 2), reference_volume_m3=round(v_ref, 4), dense_kg_m3=800, bulk_kg_m3=450)
    k = target / float(sum(masses.values()))
    masses = {n: v * k for n, v in masses.items()}
    M = float(sum(masses.values()))
    report["mesh_volume_m3"] = round(mesh_vol, 4)
    hip_h = float(np.mean([hips[2] + limbs[f"{s}_leg"]["hip_z"] for s in "lr" if legs[s]])) if any_legs else float(hips[2])
    if mesh_fit:  # a hand must be heavy enough to simulate and to hit with
        for s in "lr":
            if f"{s}_hand" in masses:
                masses[f"{s}_hand"] = max(masses[f"{s}_hand"], 0.35, 0.012 * M)
        if twin:
            masses["head2"] = max(masses["head2"], 0.08 * M)
        masses["head"] = max(masses["head"], (0.08 if twin else 0.09) * M)  # a heavy head (about 7 % in a living adult), so it lolls and drags the neck about
        rest_ = sum(masses.values()) - masses["head"]
        if masses["head"] > 0.3 * rest_:  # a skull this swollen is water, not bone; at full density it was most of the body and no neck could carry it
            masses["head"] = 0.3 * rest_
            report["head_capped"] = True
            up_ = max(10.0 * height**2 / (1.3 * rest_), 1.0) if height else 1.0  # what is left is skin and bone, but not paper
            masses = {n: v * up_ for n, v in masses.items()}
        # and its ball may not start inside the shoulders
        head_r = min(head_r, max(neck[2] + float(head_c[2]) - (lumbar_z + 0.68 * (neck[2] - lumbar_z) + che_r) + 0.01, 0.75 * head_r)) if report.get("head_capped") else head_r
        M = float(sum(masses.values()))
    # A very fat body has to lift its bulk round its own belly: up to 35 % more muscle above a mass/height^2 of 45 (only the giant gets it)
    fat = float(np.clip((M / height**2 - 45.0) / 70.0, 0.0, 1.0)) if mesh_fit and height else 0.0
    S_body = np.clip((1 + 0.35 * fat) * (M * max(hip_h, 0.4)) / (70.5 * 0.92), 0.25, 12.0)  # torque scale relative to the v1 mannequin
    arm_S = {}
    for s in "lr":
        if arms[s]:
            a = limbs[f"{s}_arm"]
            m_arm = masses[f"{s}_upper_arm"] + masses.get(f"{s}_forearm", 0) + masses.get(f"{s}_hand", 0)
            own = (m_arm * (a["ua"] + a["fa"] + 0.05)) / (3.65 * 0.6)
            arm_S[s] = float(np.clip(max(own, S_body * (3.0 if not any_legs else 1.0)), 0.2, 20.0))

    if mesh_fit and name in PULL:  # one arm outstretched must out-pull the trunk's drag as each of the first crawler's does (about 1.4 times)
        arm_S = {k_: v_ * PULL[name] for k_, v_ in arm_S.items()}
    pelvis_z0 = hips[2] if any_legs else pel_r + 0.02
    if any_legs:  # stand it on the sole of its longest leg (a shorter leg hangs: real asymmetry)
        pelvis_z0 = max(-l0["hip_z"] + l0["th"] + l0["sh"] + l0["ankle_h"] for l0 in (limbs[f"{s}_leg"] for s in "lr" if legs[s]))
    else:  # no legs: rest propped on the hands if the arms reach below the pelvis
        reach = [ (a["ua"] + a["fa"] + a["hand_len"] + 0.02) * np.cos(a.get("rest_abduct", 0.0)) - (lumbar_z - hips[2] + a["z"]) for a in (limbs[f"{s}_arm"] for s in "lr" if arms[s]) ]
        pelvis_z0 = max([pel_r + 0.02] + reach)
    chest_dz = lumbar_z - hips[2]
    neck_dz = neck[2] - lumbar_z
    abd_z, che_z = 0.25 * neck_dz, 0.68 * neck_dz

    X = []
    A = []
    Sn = []
    def joint(n, cls, axis, rng, S=1.0):
        if mesh_fit:
            t = TONE[n[2:] if n[:2] in ("l_", "r_") else n]
            grit = f' frictionloss="{f(t[5] * S)}"' if t[5] else ""
            return f'<joint name="{n}" class="{cls}" axis="{axis}" range="{rng}" damping="{f(t[4] * S)}" armature="{f(max(ARM[cls] * S, 0.008))}"{grit}/>'
        return f'<joint name="{n}" class="{cls}" axis="{axis}" range="{rng}" damping="{f(DAMP[cls] * S)}" armature="{f(max(ARM[cls] * S, 0.008))}"/>'
    def act(n, kp, kv, fr, S):
        if mesh_fit:
            kp, kv, fr, wmax = TONE[n[2:] if n[:2] in ("l_", "r_") else n][:4]
            if name in CLIMBS and n[2:] in ("hip_y", "knee"):
                fr, wmax = 1.4 * fr, 0.75 * wmax
            if fat > 0.5 and "neck" not in n:
                fr *= 1.15  # measured 28 Dec: the giant was just short of unfolding from hands and feet (11 % of falls; 39-50 % with 10-20 % more, untrained)
            A.append(f'    <position name="a_{n}" class="z" joint="{n}" kp="{f(kp * S)}" kv="{f(kv * S)}" forcerange="{f(-fr * S)} {f(fr * S)}" user="{wmax}"/>')
            return
        A.append(f'    <position name="a_{n}" class="z" joint="{n}" kp="{f(kp * S)}" kv="{f(kv * S)}" forcerange="{f(-fr * S)} {f(fr * S)}"/>')
    DAMP = dict(z_hip=3, z_knee=3, z_ankle=1, z_spine=4, z_neck=0.5, z_arm=0.8)
    ARM = dict(z_hip=0.04, z_knee=0.04, z_ankle=0.02, z_spine=0.04, z_neck=0.01, z_arm=0.015)
    Sb = float(S_body) * (PROPORTION.get(name, (1, 1))[0] if mesh_fit else 1)
    Sl = Sb  # spine
    if mesh_fit:  # the spine must hold a lopsided pair of arms: static side moment with both arms hanging, at a third of the motor limit
        moment = sum(abs(limbs[f"{s}_arm"]["y"]) * (1 if s == "l" else -1) * sum(masses.get(f"{s}_{p}", 0) for p in ("upper_arm", "forearm", "hand")) for s in "lr" if arms[s]) * 9.81
        Sl = max(Sb, abs(moment) / (120 / 3))
        # and it must be able to unfold the trunk from level: everyone else has 1.5 to 2.1 times the torque that takes, the giant with his
        # belly had 1.16 and stayed folded on his hands and knees
        up = [(masses["abdomen"], abd_z), (masses["chest"], che_z), (masses["head"] + masses.get("head2", 0) + 0.6, neck_dz + float(head_c[2]))] + [(sum(masses.get(f"{s}_{p}", 0) for p in ("upper_arm", "forearm", "hand")), limbs[f"{s}_arm"]["z"]) for s in "lr" if arms[s]]
        Sl = max(Sl, 1.6 * 9.81 * sum(m_ * z_ for m_, z_ in up) / 125 if any_legs and M / height**2 > 60 else 0)
        if name in PROPORTION:
            Sl = max(float(S_body), abs(moment) / (120 / 3)) * PROPORTION[name][1]
        report["spine_torque_scale"] = round(Sl, 2)
    # A body with no legs drags its trunk: rags on a floor slide (0.35), clawed hands grip (1.7). priority makes this value win over the floor's.
    slide = '' if not drags else ' friction="0.35 0.02 0.01" priority="1"'
    if mesh_fit:
        # G: the head's own tipping moment about the neck, laid flat. Nodding, the rubber (0.85 G per rad) is weaker than gravity (G per rad),
        # so without muscle the head falls forward and swings there; sideways it is firmer (1.5 G), so it rolls and comes back. Lightly damped: it bobs.
        # Tuned on a walking zombie: at neck strength 0.25 it hangs about 17 degrees forward and bobs about 20 each way; full neck strength (1.2 G) only just holds it level.
        G = (masses["head"] * float(np.hypot(head_c[0], head_c[2])) + 0.6 * head_r * 0.25) * 9.81
        soft = 'solreflimit="0.05 1" solimplimit="0.7 0.95 0.15"'
        # On its belly it has to look up at you: its neck has set tipped back, and goes further back than a standing zombie's: at rest on its belly the head hangs in balance some 45 degrees back.
        neck_joints = "\n          ".join(f'<joint name="{n}" class="z_neck" axis="{ax}" range="{rg if not drags or n != "neck_y" else "-1.5 0.9"}"{"" if not drags or n != "neck_y" else ' springref="-1.45"'} stiffness="{f(k * G)}" damping="{f(c * G)}" armature="0.0080" {soft}/>'
                                          for n, ax, rg, k, c in (("neck_z", "0 0 1", "-1.1 1.1", 0.8, 0.02), ("neck_y", "0 1 0", "-0.8 0.9", 1.4 if drags else 0.85, 0.02), ("neck_x", "1 0 0", "-0.6 0.6", 1.5, 0.03)))
        report["neck_G_Nm"] = round(G, 2)
        if twin:
            c2, G2 = twin["c"], (masses["head2"] * float(np.hypot(twin["c"][0], twin["c"][2])) + 0.6 * twin["r"] * 0.25) * 9.81
            j2 = "\n          ".join(f'<joint name="{n}2" class="z_neck" axis="{ax}" range="{rg}" stiffness="{f(k * G2)}" damping="{f(c * G2)}" armature="0.0080" {soft}/>'
                                    for n, ax, rg, k, c in (("neck_z", "0 0 1", "-1.1 1.1", 0.8, 0.03), ("neck_y", "0 1 0", "-0.8 0.9", 1.15, 0.04), ("neck_x", "1 0 0", "-0.6 0.6", 1.6, 0.04)))
            twin["xml"] = f'''
        <body name="head2" pos="{g0(twin['x'])} {f(twin['y2'])} {f(twin['z'] - lumbar_z)}">
          {j2}
          <geom name="neck2" type="capsule" fromto="0 0 -0.02 {g0(c2[0])} 0 {f(twin['r'] * 0.5)}" size="{f(twin['r'] * 0.45)}" mass="0.6"/>
          <geom name="head2" type="sphere" pos="{g0(c2[0])} 0 {f(c2[2])}" size="{f(twin['r'])}" mass="{f(masses['head2'])}"/>
        </body>'''
    else:
        neck_joints = joint("neck_z", "z_neck", "0 0 1", "-1.0 1.0", max(Sb, 0.5)) + "\n          " + joint("neck_y", "z_neck", "0 1 0", "-0.6 0.8", max(Sb, 0.5))
    X.append(f'''    <body name="pelvis" pos="0 0 {f(pelvis_z0)}" childclass="z">
      <freejoint name="root"/>
      <geom name="pelvis" type="capsule" fromto="{f(tx[0])} {f(-hl(pel_w, pel_r))} 0 {f(tx[0])} {f(hl(pel_w, pel_r))} 0" size="{f(pel_r)}" mass="{f(masses['pelvis'])}"{slide}/>
      <site name="pelvis_imu" pos="0 0 0" size="0.02"/>
      <site name="pelvis_touch" type="sphere" pos="0 0 0" size="{f(pel_w + pel_r)}"/>
      <body name="chest" pos="{g0(lx)} 0 {f(chest_dz)}">
        {joint("lumbar_z", "z_spine", "0 0 1", "-0.6 0.6", Sl)}
        {joint("lumbar_y", "z_spine", "0 1 0", "-0.5 1.0", Sl)}
        {joint("lumbar_x", "z_spine", "1 0 0", "-0.5 0.5", Sl)}
        <geom name="abdomen" type="capsule" fromto="{f(tx[1])} {f(-hl(abd_w, abd_r))} {f(abd_z)} {f(tx[1])} {f(hl(abd_w, abd_r))} {f(abd_z)}" size="{f(abd_r)}" mass="{f(masses['abdomen'])}"{slide}/>
        <geom name="chest" type="capsule" fromto="{f(tx[2])} {f(-hl(che_w, che_r))} {f(che_z)} {f(tx[2])} {f(hl(che_w, che_r))} {f(che_z)}" size="{f(che_r)}" mass="{f(masses['chest'])}"{slide}/>
        <site name="chest_touch" type="box" pos="{f(0.5 * (tx[1] + tx[2]))} 0 {f(0.5 * neck_dz)}" size="{f(max(abd_r, che_r) + 0.03)} {f(max(abd_w, che_w) + 0.03)} {f(0.5 * neck_dz + 0.05)}"/>
        <site name="chest_ref" pos="0 0 {f(che_z)}" size="0.02"/>
        <body name="head" pos="{g0(nx)} {g0(twin['y1'] if twin else 0)} {f(neck_dz)}">
          {neck_joints}
          <geom name="neck" type="capsule" fromto="0 0 -0.02 {g0(head_c[0] if mesh_fit else 0.0)} 0 {f(head_r * 0.5)}" size="{f(min(head_r * 0.45, 0.045) if report.get("head_capped") else head_r * 0.45)}" mass="0.6"/>
          <geom name="head" type="sphere" pos="{g0(head_c[0])} 0 {f(head_c[2])}" size="{f(head_r)}" mass="{f(masses['head'])}"/>
          <site name="head_ref" pos="0 0 {f(head_c[2])}" size="0.02"/>
        </body>''' + (twin["xml"] if twin else ""))
    for n, kp, kv, fr in (("lumbar_z", 250, 25, 90), ("lumbar_y", 350, 35, 160), ("lumbar_x", 300, 30, 120)):
        act(n, kp, kv, fr, Sl)
    if mesh_fit:
        for n in ("neck_z", "neck_y", "neck_x"):
            A.append(f'    <position name="a_{n}" class="z" joint="{n}" kp="{f(1.6 * G)}" kv="{f(0.12 * G)}" forcerange="{f(-1.2 * G)} {f(1.2 * G)}" user="7"/>')
    else:
        act("neck_z", 25, 2.5, 15, max(Sb, 0.5)); act("neck_y", 30, 3, 18, max(Sb, 0.5))
    for s in "lr":
        if not arms[s]:
            continue
        a, sg, Sa = limbs[f"{s}_arm"], (1 if s == "l" else -1), arm_S[s]
        mx, mz = ("1 0 0", "0 0 1") if s == "l" else ("-1 0 0", "0 0 -1")
        y = a["y"] if mesh_fit else sg * max(abs(a["y"]), che_w + a["ru"] * 0.9)  # chest and upper arm never collide (parent and child)
        # rest pose: abduct the arm just enough for the hand to clear hips and belly (q = 0 stays the rest pose)
        clear = max(pel_w, abd_w, che_w, max([abs(limbs[f"{t}_leg"]["hip_y"]) + limbs[f"{t}_leg"]["rt"] for t in "lr" if legs[t]], default=0)) + max(a["rh"], a["ru"]) + 0.03
        alpha = float(np.arcsin(np.clip((clear - abs(y)) / max(a["ua"] + a["fa"], 0.05), 0.0, 0.85)))
        alpha += arms_out if a["kind"] == "full" else 0.0
        a["rest_abduct"] = alpha
        X.append(f'''        <body name="{s}_upper_arm" pos="{g0(a.get('x', 0.0))} {f(y)} {f(a['z'])}" euler="{f(sg * alpha)} 0 0">
          {joint(f"{s}_shoulder_y", "z_arm", "0 -1 0", "-1.0 2.8", Sa)}
          {joint(f"{s}_shoulder_x", "z_arm", mx, "-0.3 2.4", Sa)}
          {joint(f"{s}_shoulder_z", "z_arm", mz, "-1.2 1.2", Sa)}
          <geom name="{s}_upper_arm" type="capsule" fromto="0 0 0 0 0 {f(-a['ua'] + (0 if a['kind'] == 'full' else a['ru']))}" size="{f(a['ru'])}" mass="{f(masses[f'{s}_upper_arm'])}"/>''')
        for ax, kp, kv, fr in (("y", 110, 9, 75), ("x", 110, 9, 75), ("z", 40, 3, 30)):
            act(f"{s}_shoulder_{ax}", kp, kv, fr, Sa)
        if a["kind"] == "full":
            hl_ = max(a["hand_len"] - a["rh"], 0.02)
            hand = (f'''<geom name="{s}_hand" type="capsule" fromto="0 0 {{z0}} 0 0 {{z1}}" size="{f(a['rh'])}" mass="{f(masses[f'{s}_hand'])}" friction="{1.7 if drags else 1.3} 0.02 0.01"/>
            <site name="{s}_hand_touch" type="sphere" pos="0 0 {{zc}}" size="{f(a['rh'] + hl_ / 2 + 0.03)}"/>''')
            if mesh_fit:
                gh = masses[f"{s}_hand"] * 9.81 * (hl_ / 2 + 0.01)  # the hand's own hanging moment: the wrist rubber is of the same order
                if a["hand_len"] > 0.3 and a["hand_len"] > 1.2 * a["fa"]:  # not a hand but a blade: bone grown out of the arm, so the wrist hardly gives
                    gh *= 30
                    report["blade"] = s
                hand = (f'''<body name="{s}_hand" pos="0 0 {f(-a['fa'])}">
              <joint name="{s}_wrist" class="z_arm" axis="0 -1 0" range="-1.1 1.1" stiffness="{f(1.5 * gh)}" damping="{f(0.05 * gh + 0.01)}" armature="0.0020" solreflimit="0.04 1" solimplimit="0.7 0.95 0.1"/>
              ''' + hand.replace("{z0}", f(-0.01)).replace("{z1}", f(-0.01 - hl_)).replace("{zc}", f(-0.01 - hl_ / 2)) + "\n            </body>")
            else:
                hand = hand.replace("{z0}", f(-a["fa"] - 0.01)).replace("{z1}", f(-a["fa"] - 0.01 - hl_)).replace("{zc}", f(-a["fa"] - 0.01 - hl_ / 2))
            X.append(f'''          <body name="{s}_forearm" pos="0 0 {f(-a['ua'])}">
            {joint(f"{s}_elbow", "z_arm", "0 -1 0", "0 2.4", Sa)}
            <geom name="{s}_forearm" type="capsule" fromto="0 0 0 0 0 {f(-a['fa'])}" size="{f(a['rf'])}" mass="{f(masses[f'{s}_forearm'])}"/>
            {hand}
          </body>''')
            act(f"{s}_elbow", 90, 7, 60, Sa)
            Sn.append(f"{s}_hand")
        X.append("        </body>")
    X.append("      </body>")
    for s in "lr":
        if not legs[s]:
            continue
        g, sg = limbs[f"{s}_leg"], (1 if s == "l" else -1)
        mx, mz = ("1 0 0", "0 0 1") if s == "l" else ("-1 0 0", "0 0 -1")
        fr_, fl = g["foot_r"], g["foot_len"]
        fz = -(g["ankle_h"] - fr_)
        front = max(0.7 * fl, 0.6 * tors_x + 0.09)  # the toes must reach past a forward belly's centre of mass
        rear = -0.3 * fl
        wy = min(max(fr_ * 0.95, 0.02), max(abs(g['hip_y']) - fr_ - 0.002, 0.005))
        ot, os_ = g.get("off_t", [np.zeros(2)] * 2), g.get("off_s", [np.zeros(2)] * 2)
        heel_box, toe_box = (-0.15 * fl, 0.22 * fl), (0.05 * fl + front / 2, front / 2 - 0.05 * fl + 0.03)
        if "heel" in g:  # sole measured from the mesh
            rear, front = g["heel"], max(g["tip"], 0.6 * tors_x + 0.06)
            wy = min(max(g["foot_hw"] - fr_, 0.01), max(abs(g["hip_y"]) - fr_ - 0.002, 0.005))
            split = rear + 0.45 * (front - rear)
            heel_box = (0.5 * (rear - fr_ - 0.01 + split), 0.5 * (split - rear + fr_ + 0.01))
            toe_box = (0.5 * (split + front + fr_ + 0.01), 0.5 * (front + fr_ + 0.01 - split))
        X.append(f'''      <body name="{s}_thigh" pos="{g0(g.get('hip_x', 0.0))} {f(g['hip_y'])} {f(g['hip_z'])}">
        {joint(f"{s}_hip_x", "z_hip", mx, "-0.4 0.9", Sb)}
        {joint(f"{s}_hip_z", "z_hip", mz, "-0.6 0.6", Sb)}
        {joint(f"{s}_hip_y", "z_hip", "0 -1 0", "-0.5 2.0", Sb)}
        <geom name="{s}_thigh" type="capsule" fromto="{g0(ot[0][0])} 0 {f(-g['rt'] * 0.3)} {g0(ot[1][0])} 0 {f(-g['th'] + g['rt'] * 0.3)}" size="{f(g['rt'])}" mass="{f(masses[f'{s}_thigh'])}"/>
        <body name="{s}_shin" pos="0 0 {f(-g['th'])}">
          {joint(f"{s}_knee", "z_knee", "0 1 0", "0 2.4", Sb)}
          <geom name="{s}_shin" type="capsule" fromto="{g0(os_[0][0])} 0 0 {g0(os_[1][0])} 0 {f(-g['sh'] - max(g['ankle_h'] - 2 * g['foot_r'] - g['rs'], -g['rs']))}" size="{f(g['rs'])}" mass="{f(masses[f'{s}_shin'])}"/>
          <site name="{s}_knee_touch" type="sphere" pos="0 0 0" size="{f(g['rt'] + 0.03)}"/>
          <body name="{s}_foot" pos="0 0 {f(-g['sh'])}">
            {joint(f"{s}_ankle_y", "z_ankle", "0 -1 0", "-0.8 0.6", Sb)}
            {joint(f"{s}_ankle_x", "z_ankle", mx, "-0.4 0.4", Sb)}
            <geom name="{s}_foot_in" type="capsule" fromto="{f(rear)} {f(-sg * wy)} {f(fz)} {f(front)} {f(-sg * wy)} {f(fz)}" size="{f(fr_)}" mass="{f(masses[f'{s}_foot'] / 2)}"/>
            <geom name="{s}_foot_out" type="capsule" fromto="{f(rear)} {f(sg * wy)} {f(fz)} {f(front)} {f(sg * wy)} {f(fz)}" size="{f(fr_)}" mass="{f(masses[f'{s}_foot'] / 2)}"/>
            <site name="{s}_heel_touch" type="box" pos="{f(heel_box[0])} 0 {f(fz)}" size="{f(heel_box[1])} {f(wy + fr_ + 0.01)} {f(fr_ + 0.01)}"/>
            <site name="{s}_toe_touch" type="box" pos="{f(toe_box[0])} 0 {f(fz)}" size="{f(toe_box[1])} {f(wy + fr_ + 0.01)} {f(fr_ + 0.01)}"/>
          </body>
        </body>
      </body>''')
        for n, kp, kv, fr in (("hip_x", 300, 30, 120), ("hip_z", 200, 20, 80), ("hip_y", 350, 35, 190), ("knee", 350, 35, 200), ("ankle_y", 150, 12, 100), ("ankle_x", 80, 6, 45)):
            act(f"{s}_{n}", kp, kv, fr, Sb)
            if n == "knee" and knee_name != n:
                A[-1] = A[-1].replace(f'name="a_{s}_knee"', f'name="a_{s}_{knee_name}"')
        Sn += [f"{s}_heel", f"{s}_toe", f"{s}_knee"]
    X.append("    </body>")
    Sn += ["pelvis", "chest"]

    base = (Path(__file__).resolve().parents[1] / "model" / "lab.xml").read_text()
    head = base[: base.index("    <!-- Zombie mannequin")]
    if mesh_fit:  # the player's contact gives like flesh: same impulse, about a third of the peak force of the first model
        old = '<geom name="player_body" class="player"'
        assert old in head
        head = head.replace(old, old + ' priority="1" solref="0.02 1" solimp="0.7 0.95 0.05"')
        # its lower edge clears feet and forearms: at 3 cm it trapped a zombie's feet underneath with up to 12 kN
        head = head.replace('fromto="0 0 0.03 0 0 1.7"', 'fromto="0 0 0.15 0 0 1.7"')
    excl = [f'    <exclude body1="pelvis" body2="{s}_upper_arm"/>' for s in "lr" if arms[s]]
    excl += [f'    <exclude body1="chest" body2="{s}_thigh"/>' for s in "lr" if legs[s]]
    if all(legs.values()):
        excl.append('    <exclude body1="l_thigh" body2="r_thigh"/>')
    xml = (
        head.replace('model="zombie_lab_v1"', f'model="zombie_{name}"').replace("Zombie Lab physics world, v1.", f"GENERATED by train/bodygen.py from {Path(path).name}. Do not edit by hand.\n  Zombie Lab physics world.")
        + "\n".join(X) + "\n  </worldbody>\n\n  <contact>\n" + "\n".join(excl) + "\n  </contact>\n\n  <actuator>\n" + "\n".join(A)
        + '\n    <motor name="a_player_x" joint="player_x" gear="1" ctrllimited="true" ctrlrange="-700 700"/>\n    <motor name="a_player_y" joint="player_y" gear="1" ctrllimited="true" ctrlrange="-700 700"/>\n  </actuator>\n\n  <sensor>\n'
        + "\n".join(f'    <touch name="s_{n}" site="{n}_touch"/>' for n in Sn) + "\n  </sensor>\n</mujoco>\n"
    )
    out = Path(out_dir) / f"{name}.xml"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(xml)
    report.update(mass_kg=round(M, 1), hip_height=round(hip_h, 3), torque_scale=round(Sb, 2), arm_torque_scale={k: round(v, 2) for k, v in arm_S.items()}, motors=len(A), has_legs=any_legs,
                  torso=dict(pelvis_r=round(pel_r, 3), abdomen_r=round(abd_r, 3), chest_r=round(che_r, 3), half_width=round(che_w, 3)),
                  limbs={k: {kk: (round(vv, 3) if isinstance(vv, float) else vv) for kk, vv in v.items() if not kk.startswith("off_")} for k, v in limbs.items()})
    if mesh_fit:
        report["fit"] = "mesh"
        report["segment_mass_kg"] = {n: round(v, 2) for n, v in masses.items()}
    (out.parent / f"{name}.json").write_text(json.dumps(report, indent=1))
    return out, report


if __name__ == "__main__":
    argv = sys.argv[1:]
    fit = "--mesh-fit" in argv
    dest = Path(argv[argv.index("--out") + 1]) if "--out" in argv else Path(__file__).resolve().parents[1] / "model" / "bodies"
    for p in [a for a in argv if a.endswith(".glb")]:
        out, r = build(p, dest, mesh_fit=fit)
        if fit and (not r["has_legs"] or r["name"] in DRAGS):  # a keyframe to start from in play: on its belly, arms ahead
            import mujoco
            m = mujoco.MjModel.from_xml_path(str(out)); d = mujoco.MjData(m)
            d.qpos[0], d.qpos[1], d.qpos[2:9] = 8.0, 8.0, [1.0, 0, 0, 0, 0, 0, 0]
            d.qpos[2:9] = [0, 0, 1.0, np.cos(0.7), 0, np.sin(0.7), 0]
            for j, v in (("l_shoulder_y", 2.3), ("r_shoulder_y", 1.7), ("l_elbow", 0.5), ("r_elbow", 1.0), ("neck_y", -0.4)):
                if mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_JOINT, j) < 0:
                    continue
                d.qpos[m.joint(j).qposadr[0]] = v
            mujoco.mj_kinematics(m, d)
            low = min(d.geom_xpos[g][2] - abs(d.geom_xmat[g][8]) * m.geom_size[g][1] * (m.geom_type[g] == 3) - m.geom_size[g][0] for g in range(m.ngeom) if m.body_rootid[m.geom_bodyid[g]] == m.body("pelvis").id)
            d.qpos[4] += 0.005 - low
            d.qpos[0:2] = 0
            out.write_text(out.read_text().replace("</mujoco>", '  <keyframe>\n    <key name="start" qpos="' + " ".join(f"{v:.4f}" for v in d.qpos) + '"/>\n  </keyframe>\n</mujoco>'))
        if fit:  # open the arms a little further if they start inside the belly
            import mujoco
            for k in range(1, 9):
                m = mujoco.MjModel.from_xml_path(str(out)); d = mujoco.MjData(m); d.qpos[0] = 8.0; mujoco.mj_forward(m, d)
                if min([c.dist for c in d.contact[: d.ncon]], default=0.0) > -0.003:
                    break
                out, r = build(p, dest, mesh_fit=fit, arms_out=0.04 * k)
        print(f"{r['name']:14s} {r['mass_kg']:6.1f} kg  hip {r['hip_height']:.2f} m  motors {r['motors']}  torque x{r['torque_scale']}  arms x{r['arm_torque_scale']}  missing {r['missing']}")
