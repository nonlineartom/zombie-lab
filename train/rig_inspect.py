"""Inspect a rigged GLB without modifying it: skeleton, rest pose in world space, scale, animations.

  uv run python rig_inspect.py ../assets/zombies/nurse/nurse_rigged.glb [--json out.json]
"""
import json
import struct
import sys

import numpy as np


def load_gltf(path):
    b = open(path, "rb").read()
    assert b[:4] == b"glTF"
    n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20 : 20 + n])


def local(node):
    if "matrix" in node:
        return np.array(node["matrix"], float).reshape(4, 4).T
    t = np.array(node.get("translation", [0, 0, 0]), float)
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    s = np.array(node.get("scale", [1, 1, 1]), float)
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4)
    M[:3, :3] = R * s
    M[:3, 3] = t
    return M


def inspect(path):
    g = load_gltf(path)
    nodes = g["nodes"]
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i
    world = {}

    def W(i):
        if i not in world:
            world[i] = (W(parent[i]) if i in parent else np.eye(4)) @ local(nodes[i])
        return world[i]

    skin = g["skins"][0]
    joints = skin["joints"]
    out = dict(file=path, n_nodes=len(nodes), n_skins=len(g["skins"]), n_joints=len(joints), animations=[(a.get("name"), len(a["channels"])) for a in g.get("animations", [])], bones=[])
    for j in joints:
        p = W(j)[:3, 3]
        out["bones"].append(dict(name=nodes[j].get("name"), parent=nodes[parent[j]].get("name") if j in parent else None, world=[round(float(v), 4) for v in p]))
    P = np.array([b["world"] for b in out["bones"]])
    out["bbox_min"], out["bbox_max"] = P.min(0).round(3).tolist(), P.max(0).round(3).tolist()
    return out


if __name__ == "__main__":
    o = inspect(sys.argv[1])
    if "--json" in sys.argv:
        json.dump(o, open(sys.argv[sys.argv.index("--json") + 1], "w"), indent=1)
    print(o["file"], "| joints", o["n_joints"], "| animations", o["animations"], "| bone bbox", o["bbox_min"], o["bbox_max"])
    if "--quiet" not in sys.argv:
        for b in o["bones"]:
            print(f"  {b['name']:22s} parent={str(b['parent']):22s} {b['world']}")
