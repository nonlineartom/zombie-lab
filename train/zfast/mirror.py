"""Left-right mirror of observations, actions and privileged state for bodies that are the same on both sides.

The joint sign convention (positive = flexion / abduction / outward rotation on both sides) means a mirror image is a
left/right swap, with only the trunk's yaw and roll joints changing sign."""
from __future__ import annotations

import mujoco
import numpy as np


def _swap(n: str) -> str:
    return n.replace("_l_", "_#_").replace("_r_", "_l_").replace("_#_", "_r_")


def mirror_tables(path):
    m = mujoco.MjModel.from_xml_path(str(path))
    na = m.nu - 2
    an = [m.actuator(i).name for i in range(na)]
    ai = np.array([an.index(_swap(n)) for n in an])
    asg = np.array([-1.0 if n in ("a_lumbar_z", "a_lumbar_x", "a_neck_z", "a_neck_x") else 1.0 for n in an], np.float32)
    sn = [m.sensor(i).name for i in range(m.nsensor)]
    si = np.array([sn.index(_swap(n)) for n in sn])
    idx, sg = [], []

    def add(i, s):
        base = len(idx)
        idx.extend(base + np.asarray(i)); sg.extend(s)

    add([0, 1, 2], [1, -1, 1]); add([0], [1]); add([0, 1, 2], [1, -1, 1]); add([0, 1, 2], [-1, 1, -1])  # gravity, height, velocity, spin
    for _ in range(3):
        add(ai, asg)
    add(si, np.ones(len(si)))
    add([0, 1, 2], [1, -1, 1]); add([0], [1]); add([0, 1, 2], [1, -1, 1]); add([0], [1])  # direction, range, relative velocity, speed
    add([1, 0, 3, 2, 4, 5, 6, 7, 8, 9, 10], np.ones(11))  # traits swap sides
    # privileged state holds world-frame vectors, which mirroring does not need to preserve exactly: only per-leg entries swap
    pi, ps = np.arange(32), np.ones(32, np.float32)
    pi[[7, 8, 9, 10, 20, 21]] = [8, 7, 10, 9, 21, 20]
    return np.array(idx, np.int64), np.array(sg, np.float32), ai.astype(np.int64), asg, pi.astype(np.int64), ps
