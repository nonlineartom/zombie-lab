"""Shared physics/controller conventions for Zombie Lab.

Everything the browser must reproduce exactly lives here: indices, the observation
vector, the action -> motor-target transform and the player drive law.
The TypeScript twin is web/src/controller.ts; spec/controller_spec.json documents both.
"""
from __future__ import annotations

import json
from pathlib import Path

import mujoco
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
MODEL_PATH = ROOT / "model" / "lab.xml"
SPEC_PATH = ROOT / "spec" / "controller_spec.json"


def load_spec() -> dict:
    return json.loads(SPEC_PATH.read_text())


class Lab:
    """One MuJoCo world plus the index tables and conventions of the controller spec."""

    def __init__(self, model_path: Path | str = MODEL_PATH, obs_version: int = 1):
        """obs_version 1: the first controllers. 2: touch in body weights, plus a context vector (limb and neck strengths, lean,
        reach, vigour, body constants) appended, and an action low-pass filter; used by every controller trained with zfast."""
        self.spec = load_spec()
        self.obs_version = obs_version
        self.model = mujoco.MjModel.from_xml_path(str(model_path))
        self.data = mujoco.MjData(self.model)
        m = self.model
        assert abs(m.opt.timestep - self.spec["physics_dt"]) < 1e-12
        self.substeps = int(self.spec["substeps"])
        # The spec pins the v1 mannequin. Generated bodies (model/bodies/*.xml) follow the same layout rules with
        # their own motor and touch-sensor counts: every actuator except the two player motors is a zombie motor.
        self.generated = Path(model_path).resolve() != MODEL_PATH.resolve()
        self.n_act = int(m.nu) - 2
        self.ground = None  # terrain controllers (bundle field "terrain"): a function (x, y) -> height of the ground there, m. None: flat floor at 0
        self.feels = False; self.gz = self.gp = 0.0; self._gt = None
        self.obs_dim = 18 + 3 * self.n_act + int(m.nsensordata) + (11 if obs_version == 2 else 0)
        if not self.generated and obs_version == 1:
            assert self.n_act == int(self.spec["zombie"]["n_act"]) and self.obs_dim == int(self.spec["observation"]["dim"])

        # --- indices -----------------------------------------------------
        self.pelvis = m.body("pelvis").id
        self.player_body = m.body("player").id
        self.zombie_bodies = np.array([b for b in range(m.nbody) if m.body_rootid[b] == self.pelvis])
        root = m.joint("root")
        self.root_q = int(root.qposadr[0])  # 7 numbers: xyz, quat wxyz
        self.root_v = int(root.dofadr[0])  # 6 numbers: world linear, local angular
        self.px_q = int(m.joint("player_x").qposadr[0])
        self.py_q = int(m.joint("player_y").qposadr[0])
        self.px_v = int(m.joint("player_x").dofadr[0])
        self.py_v = int(m.joint("player_y").dofadr[0])
        self.act_player = np.array([m.actuator("a_player_x").id, m.actuator("a_player_y").id])
        # zombie actuators are the first n_act actuators, in model order
        self.jq = np.zeros(self.n_act, dtype=int)
        self.jv = np.zeros(self.n_act, dtype=int)
        self.lo = np.zeros(self.n_act)
        self.hi = np.zeros(self.n_act)
        for i in range(self.n_act):
            j = m.actuator_trnid[i, 0]
            self.jq[i] = m.jnt_qposadr[j]
            self.jv[i] = m.jnt_dofadr[j]
            self.lo[i], self.hi[i] = m.jnt_range[j]
        self.q0 = np.zeros(self.n_act)
        self.scale = np.maximum(np.abs(self.lo - self.q0), np.abs(self.hi - self.q0))
        self.n_touch = m.nsensordata
        assert self.generated or self.n_touch == 10
        self.player_ref_z = float(m.site("player_ref").pos[2])
        self.total_mass = float(m.body_subtreemass[self.pelvis])

        p = self.spec["player"]
        self.p_kv = float(p["kv"])
        self.prev_action = np.zeros(self.n_act)
        self.action_filter = 0.0
        self._R = np.zeros(9)
        # limb of each motor: -1 trunk, 0 left arm, 1 right arm, 2 left leg, 3 right leg, 4 neck
        self.limb = np.full(self.n_act, -1)
        for i in range(self.n_act):
            n = m.actuator(i).name
            if "neck" in n and obs_version == 2:
                self.limb[i] = 4
            if n[2:4] in ("l_", "r_"):
                arm = any(k in n for k in ("shoulder", "elbow", "wrist"))
                self.limb[i] = (0 if arm else 2) + (n[2] == "r")
        self.force0 = m.actuator_forcerange.copy()
        self.has_limb = [bool(np.any(self.limb == k)) for k in range(5)]
        # speed at which each muscle has no force left (rad/s, 0 = no limit), from the body file
        self.wmax = m.actuator_user[: self.n_act, 0].copy() if m.nuser_actuator else np.zeros(self.n_act)
        self.limit = m.actuator_forcerange[: self.n_act, 1].copy()
        self.limp_flex = 0.0  # how much slower the weaker leg folds and swings once on its feet (hip and knee flexors only): top speed x max(1 - limp_flex x how much weaker it is than the other leg, 0.2)
        self.pel_rest = float(m.qpos0[self.root_q + 2])
        self.flexor = np.array(["_hip_y" in m.actuator(i).name or "_knee" in m.actuator(i).name for i in range(self.n_act)])  # positive angle folds the leg
        self.weaker = np.zeros(self.n_act)  # leg motors: how much weaker this leg is than the other, as last set; 0 for the rest
        # dead weight, see tone()
        self.spine, self.slack, self.stun, self.stoop, self.side = 1.0, 0.0, 0.0, 0.0, 0.0
        self.feeble = 0.0
        self.bend = np.array([1 if "lumbar_y" in m.actuator(i).name else 2 if "lumbar_x" in m.actuator(i).name else 0 for i in range(self.n_act)])
        self.tall, self.out, self.own_arms, self.overall, self._toned = False, 0.0, (1.0, 1.0), 1.0, None
        self.lumbar = np.array(["lumbar" in m.actuator(i).name for i in range(self.n_act)])
        self.gain0, self.bias0 = m.actuator_gainprm.copy(), m.actuator_biasprm.copy()
        self.vig_muscle = 0.0  # how much low vigour slows the muscles (not the neck): top speed x (1 - vig_muscle (1 - vigour))
        self.stir_after, self.low_for = 0.0, 0  # stir_after: seconds with the head low after which the twitch comes whether it moves or not (0: never); see Sim.stirAfter
        self.lying, self.head_rest, self.head_site = None, None, m.site("head_ref").id  # for stir
        if obs_version == 2:
            mujoco.mj_forward(m, self.data)
            head_rest = self.head_rest = float(self.data.site_xpos[self.head_site][2])
            pel_rest = float(m.qpos0[self.root_q + 2])
            self.ctx = np.array([*[float(h) for h in self.has_limb[:4]], 0.3, 0.3, 0.5, 0.5, pel_rest, head_rest, np.log(self.total_mass / 70.0)])

    # --- state helpers -------------------------------------------------------
    def pelvis_R(self) -> np.ndarray:
        mujoco.mju_quat2Mat(self._R, self.data.qpos[self.root_q + 3 : self.root_q + 7])
        return self._R.reshape(3, 3)

    def pelvis_pos(self) -> np.ndarray:
        return self.data.qpos[self.root_q : self.root_q + 3]

    def player_xy(self) -> np.ndarray:
        return np.array([self.data.qpos[self.px_q], self.data.qpos[self.py_q]])

    def player_vel(self) -> np.ndarray:
        return np.array([self.data.qvel[self.px_v], self.data.qvel[self.py_v]])

    def set_strengths(self, limbs, overall: float = 1.0, base=None) -> None:
        """Strengths (left arm, right arm, left leg, right leg, neck) as real motor torque limits. A missing neck value means 1."""
        base = self.force0 if base is None else base
        limbs = [*limbs, 1.0][:5]
        self.own_arms, self.overall, self.own, self.base = (limbs[0], limbs[1]), overall, list(limbs), base
        self._limits(limbs, overall, base)

    def _limits(self, limbs, overall, base) -> None:
        for i in range(self.n_act):
            k = limbs[self.limb[i]] if self.limb[i] >= 0 else 1.0
            self.limit[i] = base[i][1] * overall * k
            self.weaker[i] = max(limbs[5 - self.limb[i]] - k, 0.0) if self.limb[i] in (2, 3) else 0.0
            self.model.actuator_forcerange[i] = base[i] * overall * k

    def muscle_limits(self) -> None:
        """Force-speed law of muscle: full torque when still or lengthening, falling to none at wmax while shortening."""
        if not self.wmax.any():
            return
        slow = 1 - self.vig_muscle * (1 - self.ctx[7]) if self.obs_version == 2 else 1.0
        wmax = np.where(self.limb == 4, self.wmax, self.wmax * slow)
        w = np.where(self.wmax > 0, self.data.qvel[self.jv] / np.maximum(wmax, 1e-9), 0.0)
        fr = self.model.actuator_forcerange
        fr[: self.n_act, 0] = -self.limit * np.where(w < 0, np.maximum(1 + w, 0), 1.0)
        # The weaker leg folds and swings slowly but pushes at normal speed. The stiffness comes with standing: down on the floor it folds as before.
        stiff = self.limp_flex * np.clip(((self.data.qpos[self.root_q + 2] - self.gz) / self.pel_rest - 0.7) / 0.15, 0, 1)
        up = np.where(self.flexor & (w > 0), w / np.maximum(1 - stiff * self.weaker, 0.2), w)
        fr[: self.n_act, 1] = self.limit * np.where(up > 0, np.maximum(1 - up, 0), 1.0)

    def tone(self) -> None:
        """Dead weight. Twin of tone (zenv.c) and Sim.tone (sim.ts); once per control interval, just before the controller looks (observe calls it).
        A fall knocks the strength out of it: stun 1 is 0.7 s for a lively zombie to 2 s for a feeble one, then 0.8 s to come back. On its feet the
        spine is loose (spine: share of its stiffness), and the arms hang dead (slack 0..1) until the player is near. On the floor both are as before."""
        if not self.legged or (self.spine >= 1 and self.slack <= 0 and self.stun <= 0 and self.feeble == 0) or self._toned == self.data.time:
            return
        d, self._toned = self.data, self.data.time
        h, p = (d.site_xpos[self.head_site][2] - self.gz) / self.head_rest, (d.qpos[self.root_q + 2] - self.gz) / self.pel_rest
        if self.out > 0:
            self.out = max(self.out - self.substeps * self.model.opt.timestep, 0.0)
        if h > 0.8 and p > 0.8:
            self.tall = True
        elif self.tall and h < 0.5:
            self.tall = False
            if self.stun > 0:
                self.out = 0.8 + self.stun * (0.7 + 1.3 * (1 - self.ctx[7]))
        self._loosen()

    def _loosen(self) -> None:
        d = self.data
        stand = np.clip(((d.qpos[self.root_q + 2] - self.gz) / self.pel_rest - 0.7) / 0.15, 0, 1)
        g = 1.0 if self.out <= 0 else 0.08 if self.out >= 0.8 else 1 - 0.92 * self.out / 0.8
        far = np.clip((np.hypot(*(self.player_xy() - d.qpos[self.root_q : self.root_q + 2])) - 1.3) / 0.6, 0, 1) * stand
        self.ctx[0], self.ctx[1] = (a * (1 - self.slack * far) for a in self.own_arms)
        self._limits([self.ctx[0], self.ctx[1], *self.own[2:]], self.overall * g, self.base)
        if self.feeble != 0:  # near the floor the legs and the back have less to give, so the arms have to help it up
            low = np.isin(self.limb, (-1, 2, 3))
            self.limit[low] *= 1 - self.feeble * (1 - stand)
        k = 1 - (1 - self.spine) * stand
        for i in np.flatnonzero(self.lumbar):
            self.model.actuator_gainprm[i] = self.gain0[i] * k
            self.model.actuator_biasprm[i, 1:3] = self.bias0[i, 1:3] * k
            # the spine has also set bent: forward by stoop, to the left by side (rad)
            self.model.actuator_biasprm[i, 0] = self.gain0[i, 0] * k * stand * (0.0, self.stoop, -self.side)[self.bend[i]]

    def take_tone(self, misc) -> None:
        """The state of a trainer's zombie (zs_peek): own arm strengths, spine, slack, rest of a knock-out, whether it stood, and its length."""
        self.own_arms, self.own[:2] = tuple(misc[8:10]), misc[8:10]
        self.spine, self.slack, self.tall, self.stun = misc[10], misc[11], bool(misc[13]), misc[14]
        self.stoop, self.side, self.feeble = misc[15], misc[16], misc[17]
        self.out, self._toned = misc[12], None
        if self.legged:
            self._loosen()

    def rested(self) -> None:
        """Forget a knock-out: call when the world is reset."""
        self.tall, self.out, self._toned = False, 0.0, None

    # --- controller interface ------------------------------------------------
    @property
    def legged(self):
        """Does it stand? Told by a motor called knee, as in zenv.c and sim.ts: the one-legged soldier has a leg and crawls all the same."""
        if not hasattr(self, "_legged"):
            self._legged = any(self.model.actuator(i).name.endswith("_knee") for i in range(self.model.nu))
        return self._legged

    @property
    def scan_k(self):
        """Spacing of the felt points: the legs' length, or 0.8 for a body that crawls (no motor called knee)."""
        m = self.model
        if not any(m.actuator(i).name.endswith("_knee") for i in range(m.nu)):
            return 0.8
        return float(np.clip(m.qpos0[self.root_q + 2], 0.55, 1.5))

    SCAN_X, SCAN_Y = (-0.35, 0.0, 0.2, 0.4, 0.62, 0.9, 1.25), (-0.45, -0.2, 0.0, 0.2, 0.45)

    def feel(self):
        """The ground under and ahead of it, toward the player: twin of t_sense in zenv.c and Sim.feel in sim.ts. Once per control step; keeps gz (height
        reference under the body, smoothed) and gp (under the player). Returns heights relative to gz: 35 round the body
        and ahead (x2, clipped at 1 m), and for newer controllers (feels = 51) 2 x 4 more from each foot forward, or each hand for a crawler (x4)."""
        n_ = int(self.feels) if self.feels > 1 else 35
        if self.ground is None:
            return np.zeros(n_)
        d, h = self.data, self.ground
        x, y, px, py = d.qpos[self.root_q], d.qpos[self.root_q + 1], d.qpos[self.px_q], d.qpos[self.py_q]
        five = lambda a, b: 0.2 * (h(a, b) + h(a + 0.15, b) + h(a - 0.15, b) + h(a, b + 0.15) + h(a, b - 0.15))
        if self._gt != d.time:
            first = self._gt is None or d.time < self._gt
            self.gz += (five(x, y) - self.gz) * (1 if first else 0.2); self.gp += (five(px, py) - self.gp) * (1 if first else 0.15); self._gt = d.time
        n = max(np.hypot(px - x, py - y), 1e-6); dx, dy = (px - x) / n, (py - y) / n
        k = self.scan_k
        far = np.array([h(x + u * k * dx - v * k * dy, y + u * k * dy + v * k * dx) - self.gz for u in self.SCAN_X for v in self.SCAN_Y])
        far = np.clip(far, -1, 1) * 2
        if n_ == 35:
            return far
        near = []
        for f in self.feelers():
            near += [0.0] * 8 if f is None else [h(f[0] + 0.12 * (j // 2) * k * dx - s_ * dy, f[1] + 0.12 * (j // 2) * k * dy + s_ * dx) - self.gz for j in range(8) for s_ in [(0.07 if j % 2 else -0.07) * k]]
        return np.concatenate([far, np.clip(near, -1, 1) * 4])

    def feelers(self):
        """Where the two fine patches sit: the feet, or the hands of a body that crawls. None: it has no such limb."""
        m, d = self.model, self.data
        crawls = not any(m.actuator(i).name.endswith("_knee") for i in range(m.nu))
        ids = [mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_SITE if crawls else mujoco.mjtObj.mjOBJ_BODY, f"{s}_hand_touch" if crawls else f"{s}_foot") for s in "lr"]
        ids = [i for i in ids if i >= 0][:2]
        return [(d.site_xpos if crawls else d.xpos)[i] for i in ids] + [None] * (2 - len(ids))

    def observe(self, speed_cmd: float) -> np.ndarray:
        felt = self.feel()
        if self.obs_version == 2:
            self.tone()
        d = self.data
        R = self.pelvis_R()
        pos = self.pelvis_pos()
        vlin = d.qvel[self.root_v : self.root_v + 3]
        vang = d.qvel[self.root_v + 3 : self.root_v + 6]
        to_p = np.array([d.qpos[self.px_q] - pos[0], d.qpos[self.py_q] - pos[1], self.player_ref_z + self.gp - pos[2]])
        hdist = float(np.hypot(to_p[0], to_p[1]))
        dir_local = R.T @ (to_p / max(float(np.linalg.norm(to_p)), 1e-6))
        relv = np.array([d.qvel[self.px_v] - vlin[0], d.qvel[self.py_v] - vlin[1], -vlin[2]])
        obs = np.concatenate(
            [
                R.T @ np.array([0.0, 0.0, -1.0]),
                [pos[2] - self.gz],
                R.T @ vlin,
                vang * 0.25,
                d.qpos[self.jq] - self.q0,
                d.qvel[self.jv] * 0.1,
                self.prev_action,
                np.minimum(d.sensordata[: self.n_touch] / (700.0 if self.obs_version == 1 else self.total_mass * 9.81), 3.0),
                dir_local,
                [np.clip(hdist - 0.45, 0.0, 8.0) / 8.0],
                (R.T @ relv) * 0.3,
                [speed_cmd],
                self.ctx if self.obs_version == 2 else [],
                felt if self.feels else [],
            ]
        )
        c = self.spec["observation"]["clip"]
        return np.clip(obs, -c, c).astype(np.float32)

    def stir(self, action, rng):
        """Call on the controller's output, once per control interval. Without the noise it was trained with, a controller can settle into a pose on
        the floor and hold it for good. When the body has lain still for 0.6 s with its head under 0.6 of standing height, the motor requests get a
        random twitch until it has been moving for 0.6 s. Motor requests only. Twin of Sim.stir (sim.ts). Set `lying` to None when the world is reset."""
        d = self.data
        if self.lying is None:
            self.low_for = 0
        still, moving, on = self.lying or (0, 0, False)
        if self.head_rest is None:
            return action
        low = d.site_xpos[self.head_site][2] - self.gz < 0.6 * self.head_rest
        if np.sqrt(np.mean(d.qvel[self.jv] ** 2)) < 0.35 and np.linalg.norm(d.qvel[self.root_v : self.root_v + 3]) < 0.12:
            still, moving = still + 1, 0
        else:
            moving += 1
            still = 0 if moving > 5 else still
        if low and still >= 30:
            on = True
        if on and (moving >= 30 or not low):
            still, on = 0, False
        self.lying = still, moving, on
        self.low_for = self.low_for + 1 if low and self.out <= 0 and self.legged else 0
        on = on or 0 < self.stir_after < self.low_for * 0.02
        return np.asarray(action) + 0.3 * rng.standard_normal(self.n_act) if on else action

    def set_action(self, action: np.ndarray) -> np.ndarray:
        """Write motor targets for one control interval. Returns the clipped action."""
        a = np.clip(np.asarray(action, dtype=float), -1.0, 1.0)
        if self.action_filter > 0:
            a = self.action_filter * self.prev_action + (1.0 - self.action_filter) * a
        self.data.ctrl[: self.n_act] = np.clip(self.q0 + a * self.scale, self.lo, self.hi)
        self.prev_action = a
        return a

    def drive_player(self, v_des: np.ndarray, cap: float) -> np.ndarray:
        """Before every physics step: bounded force toward a requested planar velocity, and the zombie's muscle limits."""
        self.muscle_limits()
        f = self.p_kv * (np.asarray(v_des, dtype=float) - self.player_vel())
        n = float(np.hypot(f[0], f[1]))
        if n > cap:
            f *= cap / n
        self.data.ctrl[self.act_player] = f
        return f

    def step_control(self, v_des=(0.0, 0.0), cap: float = 0.0) -> None:
        """Advance one control interval: substeps physics steps with held targets."""
        for _ in range(self.substeps):
            self.drive_player(v_des, cap)
            mujoco.mj_step(self.model, self.data)

    # --- measurement ---------------------------------------------------------
    def zombie_com(self) -> np.ndarray:
        return self.data.subtree_com[self.pelvis].copy()

    def pair_force_on_zombie(self) -> np.ndarray:
        """World-frame force the player applies to the zombie right now (N), from solver contacts."""
        m, d = self.model, self.data
        total = np.zeros(3)
        f6 = np.zeros(6)
        for i in range(d.ncon):
            c = d.contact[i]
            b1 = m.geom_bodyid[c.geom1]
            b2 = m.geom_bodyid[c.geom2]
            p1, p2 = b1 == self.player_body, b2 == self.player_body
            z1, z2 = m.body_rootid[b1] == self.pelvis, m.body_rootid[b2] == self.pelvis
            if not ((p1 and z2) or (p2 and z1)):
                continue
            mujoco.mj_contactForce(m, d, i, f6)
            fw = c.frame.reshape(3, 3).T @ f6[:3]  # force on geom2, world frame
            total += fw if z2 else -fw
        return total
