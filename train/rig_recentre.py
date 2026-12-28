"""Write a working copy of a rigged GLB whose limb joints sit inside the mesh. The source GLB is only read.

  uv run python rig_recentre.py ../assets/zombies/mutant_arm/mutant_arm_rigged.glb ../assets/zombies_fit/mutant_arm/mutant_arm_rigged.glb

Meshy (and the borrowed one_arm skeleton) place some joints in front of or outside the flesh; the limb then swings about a
point in the air. Each hip/knee/ankle/shoulder/elbow/wrist whose distance from the centre of the limb's own cross-section
exceeds TOL of the section's smaller half-size is moved to that centre. The bind-pose mesh is unchanged: inverse bind matrices are
recomputed, weights are untouched. Run bodygen.py on the copy, and ship the copy to the browser.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

from bodygen import accessor, bind_pose, read_glb, voxelise
from rig_inspect import local

TOL = 0.45
TO_RIG = np.array([[0, 1.0, 0], [0, 0, 1], [1, 0, 0]])  # physics (x fwd, y left, z up) -> rig (x left, y up, z fwd)


def targets(path):
    B, V, dom, _, T = bind_pose(path, tris=True)
    X, lab, _ = voxelise(V, T, dom)
    new, log = dict(B), []
    for S in ("Left", "Right"):
        for bone, segs, prev, nxt in (("UpLeg", ["UpLeg"], None, None), ("Leg", ["UpLeg", "Leg"], None, None), ("Foot", ["Leg", "Foot"], None, None),
                                      ("Arm", ["Arm"], None, "ForeArm"), ("ForeArm", ["Arm", "ForeArm"], "Arm", "Hand"), ("Hand", ["ForeArm", "Hand"], "ForeArm", None)):
            if S + bone not in B or (bone == "Arm" and S + "ForeArm" not in B):
                continue
            p = B[S + bone]
            leg = bone in ("UpLeg", "Leg", "Foot")
            ax = np.array([0, 0, 1.0]) if leg else (B[S + (nxt or bone)] - B[S + (prev or bone)])
            ax = ax / np.linalg.norm(ax)
            x = X[np.isin(lab, [S + s for s in segs])]
            t = (x - p) @ ax + (0.06 if bone == "UpLeg" else 0.0)  # the hip is judged on the thigh just below it
            x = x[np.abs(t) < (0.03 if bone == "UpLeg" else 0.02)]
            if len(x) < 20:
                continue
            u = np.cross(ax, [0, 1.0, 0] if leg else [1.0, 0, 0]); u /= np.linalg.norm(u); w = np.cross(ax, u)
            off = x.mean(0) - p
            off = off - (off @ ax) * ax
            half = 0.5 * min(np.ptp(x @ u), np.ptp(x @ w))
            if bone in ("UpLeg", "Arm"):
                off = np.array([off[0], 0, 0])  # hip and shoulder width and height are kept
            if np.linalg.norm(off) > TOL * half:
                new[S + bone] = p + off
                log.append((S + bone, float(np.linalg.norm(off)), float(half)))
    trunk = ["Hips", "Spine02", "Spine01", "Spine", "LeftShoulder", "RightShoulder"]
    for bone, segs in (("Spine02", trunk),):
        if bone in B:
            x = X[np.isin(lab, segs) & (np.abs(X[:, 2] - B[bone][2]) < 0.02)]
            off, half = float(x[:, 0].mean() - B[bone][0]), 0.5 * float(np.ptp(x[:, 0]))
            if abs(off) > TOL * half:
                new[bone] = B[bone] + np.array([off, 0, 0])
                log.append((bone, abs(off), half))
    if "LeftUpLeg" in B and "RightUpLeg" in B:  # the pelvis origin sits over the hip joints in the physics body
        new["Hips"] = np.array([0.5 * (new["LeftUpLeg"][0] + new["RightUpLeg"][0]), B["Hips"][1], B["Hips"][2]])
    return new, log


def recentre(src, dst):
    new, log = targets(src)
    g, binb = read_glb(src)
    binb = bytearray(binb)
    nodes = g["nodes"]
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    old = {}

    def world(i):
        if i not in old:
            old[i] = (world(parent[i]) if i in parent else np.eye(4)) @ local(nodes[i])
        return old[i]

    for i in range(len(nodes)):
        world(i)
    skin = g["skins"][0]
    joints = skin["joints"]
    ibm = accessor(g, bytes(binb), skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    W = {i: w.copy() for i, w in old.items()}
    for j in joints:
        W[j][:3, 3] = TO_RIG @ new[nodes[j]["name"]]
    for j in joints:
        assert "matrix" not in nodes[j]
        P = W[parent[j]] if j in parent else np.eye(4)
        nodes[j]["translation"] = [float(v) for v in np.linalg.solve(P, np.append(W[j][:3, 3], 1.0))[:3]]
    out = np.stack([np.linalg.solve(W[j], old[j] @ ibm[k]) for k, j in enumerate(joints)])
    a = g["accessors"][skin["inverseBindMatrices"]]
    bv = g["bufferViews"][a["bufferView"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    raw = out.transpose(0, 2, 1).astype("<f4").tobytes()
    binb[start : start + len(raw)] = raw
    g.pop("animations", None)  # single-keyframe bind pose of the old joints; never played
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    body = struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(binb), 0x004E4942) + bytes(binb)
    Path(dst).write_bytes(struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body)
    return log


if __name__ == "__main__":
    for n, off, half in recentre(sys.argv[1], sys.argv[2]):
        print(f"{n:14s} moved {100*off:5.1f} cm (section half-size {100*half:.1f} cm)")
