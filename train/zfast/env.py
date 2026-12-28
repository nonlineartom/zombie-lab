"""ctypes wrapper around zenv.c: thousands of zombie worlds stepped in one call."""
from __future__ import annotations

import ctypes as C
import json
import os
import re
import tempfile
from pathlib import Path

import mujoco
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
_lib = None


def lib():
    global _lib
    if _lib is None:
        L = C.CDLL(str(Path(__file__).with_name("libzenv.dylib")))
        fp, dp, vp = C.POINTER(C.c_float), C.POINTER(C.c_double), C.c_void_p
        L.zs_new.restype = vp
        L.zs_new.argtypes = [C.c_int, C.c_int, C.c_int, C.POINTER(C.c_char_p), C.POINTER(C.c_int), C.c_uint64]
        L.zs_param_name.restype = L.zs_stat_name.restype = C.c_char_p
        L.zs_param_default.restype = C.c_double
        L.zs_set_param.argtypes = [vp, C.c_int, C.c_double]
        for n in ("zs_nact", "zs_nobs", "zs_npriv", "zs_free"):
            getattr(L, n).argtypes = [vp]
        L.zs_reset.argtypes = [vp, fp, fp]
        L.zs_step.argtypes = [vp, fp, fp, fp, fp, C.POINTER(C.c_uint8), fp, fp]
        L.zs_stats.argtypes = L.zs_levels.argtypes = L.zs_set_levels.argtypes = [vp, dp]
        L.zs_set_chr.argtypes = [vp, C.c_int, dp]
        L.zs_set_levels_chr.argtypes = [vp, C.c_double]
        L.zs_mean_level_chr.argtypes, L.zs_mean_level_chr.restype = [vp], C.c_double
        L.zs_peek.argtypes = [vp, C.c_int] + [dp] * 6
        _lib = L
    return _lib


def body_path(name: str | None) -> Path:
    return ROOT / "model" / "lab.xml" if name in (None, "v1") else ROOT / "model" / "bodies" / f"{name}.xml"


def compile_model(path: Path) -> mujoco.MjModel:
    """Training copy of a world: identical physics, smaller per-world memory arena."""
    xml = Path(path).read_text()
    return mujoco.MjModel.from_xml_string(re.sub(r'<size memory="\d+M"/>', '<size memory="1M"/>', xml))


def _f(a):
    return a.ctypes.data_as(C.POINTER(C.c_float))


class BatchEnv:
    def __init__(self, bodies: list[str], n: int, threads: int, seed: int = 0, params: dict | None = None):
        L = lib()
        self.bodies, self.n = list(bodies), n
        with tempfile.TemporaryDirectory() as td:
            paths = []
            for b in bodies:
                f = os.path.join(td, f"{b}.mjb")
                mujoco.mj_saveModel(compile_model(body_path(b)), f, None)
                paths.append(f.encode())
            which = (C.c_int * n)(*[i % len(bodies) for i in range(n)])
            self.h = L.zs_new(n, threads, len(bodies), (C.c_char_p * len(bodies))(*paths), which, seed)
        if not self.h:
            raise RuntimeError("zenv failed to start")
        self.which = np.array([i % len(bodies) for i in range(n)])
        cf = ROOT / "model" / "characters.json"  # each zombie's own values: chr_p of the episodes use them
        if cf.exists():
            chars = json.loads(cf.read_text())
            for i, b in enumerate(bodies):
                if b in chars:
                    v = np.array([float(chars[b][k]) for k in ("l_arm", "r_arm", "l_leg", "r_leg", "neck", "lean", "reach", "vigour", "speed")] + [float(chars[b].get("spine", 1)), float(chars[b].get("slack", 0)), float(chars[b].get("side", 0))])
                    L.zs_set_chr(self.h, i, v.ctypes.data_as(C.POINTER(C.c_double)))
        self.pnames = {L.zs_param_name(i).decode(): i for i in range(L.zs_nparam())}
        self.params = {k: L.zs_param_default(i) for k, i in self.pnames.items()}
        self.snames = [L.zs_stat_name(i).decode() for i in range(L.zs_nstat())]
        self.set(**(params or {}))
        self.nact, self.nobs, self.npriv = L.zs_nact(self.h), L.zs_nobs(self.h), L.zs_npriv(self.h)
        self.obs = np.zeros((n, self.nobs), np.float32)
        self.priv = np.zeros((n, self.npriv), np.float32)
        self.rew = np.zeros(n, np.float32)
        self.done = np.zeros(n, np.uint8)
        self.tobs = np.zeros((n, self.nobs), np.float32)
        self.tpriv = np.zeros((n, self.npriv), np.float32)

    def set(self, **kw):
        for k, v in kw.items():
            if k not in self.pnames:
                raise KeyError(f"unknown environment parameter {k}")
            lib().zs_set_param(self.h, self.pnames[k], float(v))
            self.params[k] = float(v)

    def reset(self):
        lib().zs_reset(self.h, _f(self.obs), _f(self.priv))
        return self.obs, self.priv

    def step(self, act: np.ndarray):
        a = np.ascontiguousarray(act, dtype=np.float32)
        assert a.shape == (self.n, self.nact)
        lib().zs_step(self.h, _f(a), _f(self.obs), _f(self.priv), _f(self.rew), self.done.ctypes.data_as(C.POINTER(C.c_uint8)), _f(self.tobs), _f(self.tpriv))
        return self.obs, self.priv, self.rew, self.done

    def stats(self) -> list[dict]:
        a = np.zeros(len(self.snames) * len(self.bodies))
        lib().zs_stats(self.h, a.ctypes.data_as(C.POINTER(C.c_double)))
        return [dict(zip(self.snames, row)) for row in a.reshape(len(self.bodies), -1)]

    def set_levels_chr(self, v):
        lib().zs_set_levels_chr(self.h, float(v))

    def level_chr(self):
        return lib().zs_mean_level_chr(self.h)

    def levels(self):
        a = np.zeros(self.n)
        lib().zs_levels(self.h, a.ctypes.data_as(C.POINTER(C.c_double)))
        return a

    def set_levels(self, a):
        a = np.ascontiguousarray(np.broadcast_to(np.asarray(a, float), (self.n,)), dtype=np.float64)
        lib().zs_set_levels(self.h, a.ctypes.data_as(C.POINTER(C.c_double)))

    def peek(self, i: int, nq: int, nv: int) -> dict:
        out = dict(qpos=np.zeros(nq), qvel=np.zeros(nv), ctx=np.zeros(lib().zs_nctx()), prev=np.zeros(self.nact), warm=np.zeros(nv), misc=np.zeros(20))
        lib().zs_peek(self.h, i, *[v.ctypes.data_as(C.POINTER(C.c_double)) for v in out.values()])
        return out

    def close(self):
        if self.h:
            lib().zs_free(self.h)
            self.h = None
