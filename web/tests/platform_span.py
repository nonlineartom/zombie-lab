"""Bound solo reach in the raised-platform trial.

Run from the project root with train/.venv/bin/python web/tests/platform_span.py
after syncing the web assets. Units are metres. The vertical wall starts at x=0.
The player stands upright on the deck. As in Pack, the cylinder can touch zombies
and the supporting caster only collides with the world.

Assume some point on the zombie still touches the ground at z=0. Every other
point is then at most the body's diameter above ground. Ignore the horizontal
inset, wall, strength and all joint limits for a conservative upper bound.
This does not rule out airborne motion, climbing, stacking or significant
solver penetration. A positive gap measures the extra lift needed for contact.
"""
from itertools import combinations_with_replacement
import json
from math import dist, hypot, isclose
from pathlib import Path

import mujoco as mj
import numpy as np

LAB = Path(__file__).resolve().parents[1] / "public/lab"
DECK_Z = 2.90
PLAYER_X = 0.30


def axis(model, g):
    """Local z axis of a collision shape in its body's frame."""
    v = np.empty(3)
    mj.mju_rotVecQuat(v, np.array([0., 0., 1.]), model.geom_quat[g])
    return v


def endpoints(model):
    """For each sphere or capsule end, list the route from pelvis to centre."""
    root = model.body("pelvis").id
    for j, b in enumerate(model.jnt_bodyid):
        if b != root and model.body_rootid[b] == root:
            if model.jnt_type[j] != mj.mjtJoint.mjJNT_HINGE or np.any(model.jnt_pos[j]):
                raise ValueError("Expected hinges at body origins")
    for g, b in enumerate(model.geom_bodyid):
        if model.body_rootid[b] != root:
            continue
        chain = []
        while b != root:
            chain.append((b, model.body_pos[b]))
            b = model.body_parentid[b]
        chain.reverse()
        r, half, _ = model.geom_size[g]
        p = model.geom_pos[g]
        if model.geom_type[g] == mj.mjtGeom.mjGEOM_CAPSULE:
            delta = axis(model, g) * half
            centres = p - delta, p + delta
        elif model.geom_type[g] == mj.mjtGeom.mjGEOM_SPHERE:
            centres = (p,)
        else:
            raise ValueError(f"Unsupported collider {model.geom(g).name}")
        for centre in centres:
            yield model.geom(g).name, r, chain + [(None, centre)]


def span(a, b):
    """First diverging offsets share one frame. Remaining segments can rotate.

    A capsule is the convex hull of its end spheres. Checking every pair of
    ends, including a sphere with itself, therefore bounds any surface pair.
    """
    name_a, ra, pa = a
    name_b, rb, pb = b
    i = 0
    while pa[i][0] is not None and pa[i][0] == pb[i][0]:
        i += 1
    length = dist(pa[i][1], pb[i][1])
    length += sum(hypot(*offset) for _, offset in pa[i+1:] + pb[i+1:])
    return length + ra + rb, name_a, name_b


def main():
    rigs = json.loads((LAB / "manifest.json").read_text())["rigs"]
    if len(set(rigs)) != 11:
        raise ValueError("Expected all eleven web rigs")
    gaps = []
    for rig in rigs:
        m = mj.MjModel.from_xml_path(str(LAB / "bodies" / f"{rig}.xml"))
        g = m.geom("player_body").id
        radius, half, _ = m.geom_size[g]
        if (m.geom_type[g] != mj.mjtGeom.mjGEOM_CYLINDER or
                not isclose(abs(axis(m, g)[2]), 1) or PLAYER_X <= radius):
            raise ValueError("Expected an upright player cylinder inside the edge")
        bottom = DECK_Z + m.geom_pos[g, 2] - half
        bound, a, b = max(span(x, y) for x, y in combinations_with_replacement(endpoints(m), 2))
        gaps.append(bottom - bound)
        print(f"{rig:16} span <= {bound:.5f} m    gap >= {gaps[-1]:.5f} m    {a} to {b}")
    if min(gaps) <= 0:
        raise SystemExit("Grounded reach cannot be ruled out at this deck height")
    print(f"PASS  {DECK_Z:.2f} m deck, player x={PLAYER_X:.2f} m, minimum grounded gap {min(gaps):.5f} m")


if __name__ == "__main__":
    main()
