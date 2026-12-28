"""Gymnasium environment: one zombie pursuing one physically simulated player.

No reference motion, gait clock or foot schedule. The only non-motor forces on the zombie are
(a) contact, including the scripted player body, and (b) optional training pushes, which are
labelled as diagnostic perturbations and are never used in browser play.

Stages (same observation, action and reward; they differ in resets, termination and disturbance):
  walk     start standing, episode ends on a fall. Bootstraps balance and pursuit.
  recover  never ends on a fall; starts standing, fallen or mid-tumble; pushes and player charges.
"""
from __future__ import annotations

import gymnasium as gym
import mujoco
import numpy as np

from .core import Lab, ROOT

HEAD_V1 = None  # rest head height of the v1 mannequin, filled on first use

STAGES = {
    "walk": dict(terminate_on_fall=True, p_fallen_start=0.0, push=False, push_scale=1.0, charge=False, episode_s=20.0),
    "recover": dict(terminate_on_fall=False, p_fallen_start=0.4, push=True, push_scale=1.0, charge=True, episode_s=20.0),
    # get-up specialist: always starts on the ground, no disturbance
    "getup": dict(terminate_on_fall=False, p_fallen_start=1.0, push=False, push_scale=1.0, charge=False, episode_s=10.0),
}


class PlayerBot:
    """Scripted stand-in for the human. It only produces a velocity request and force cap."""

    def __init__(self, lab: Lab, rng: np.random.Generator, allow_charge: bool):
        self.lab, self.rng, self.allow_charge = lab, rng, allow_charge
        self.p = lab.spec["player"]
        self.reset()

    def reset(self):
        modes = ["still", "wander", "flee"] + (["charge", "charge"] if self.allow_charge else [])
        self.mode = self.rng.choice(modes)
        self.v = np.zeros(2)
        self.cap = self.p["walk_force_cap"]
        self.timer = 0.0
        self.phase = "idle"
        self.offset = 0.0

    def update(self, dt: float, zombie_xy: np.ndarray, touching: bool):
        rng, p = self.rng, self.p
        pos = self.lab.player_xy()
        to_z = zombie_xy - pos
        dist = float(np.linalg.norm(to_z)) + 1e-9
        self.timer -= dt
        if self.mode == "still":
            self.v[:] = 0
        elif self.mode == "wander":
            if self.timer <= 0:
                self.timer = rng.uniform(1.0, 3.0)
                ang, sp = rng.uniform(0, 2 * np.pi), rng.uniform(0, p["walk_speed"])
                self.v = sp * np.array([np.cos(ang), np.sin(ang)])
                self.cap = p["walk_force_cap"]
        elif self.mode == "flee":
            if self.phase == "idle" and dist < 1.0:
                self.phase, self.timer = "run", rng.uniform(1.0, 2.5)
                ang = np.arctan2(-to_z[1], -to_z[0]) + rng.uniform(-1.2, 1.2)
                self.v = rng.uniform(2.0, p["run_speed"]) * np.array([np.cos(ang), np.sin(ang)])
                self.cap = p["run_force_cap"]
            elif self.phase == "run" and self.timer <= 0:
                self.phase = "idle"
                self.v[:] = 0
        elif self.mode == "charge":
            if self.phase == "idle" and self.timer <= 0:
                self.phase = "attack"
                self.run = rng.random() < 0.7
                self.offset = rng.uniform(-0.3, 0.3)
                self.timer = 6.0
            elif self.phase == "attack":
                sp = p["run_speed"] if self.run else p["walk_speed"]
                self.cap = p["run_force_cap"] if self.run else p["walk_force_cap"]
                d = to_z / dist
                aim = d + self.offset * np.array([-d[1], d[0]]) / max(dist, 1.0)
                self.v = sp * aim / np.linalg.norm(aim)
                if touching or self.timer <= 0:
                    self.phase, self.timer = "press", rng.uniform(0.05, 0.5)
            elif self.phase == "press" and self.timer <= 0:
                self.phase, self.timer = "retreat", rng.uniform(0.8, 1.6)
                ang = np.arctan2(-to_z[1], -to_z[0]) + rng.uniform(-1.5, 1.5)
                self.v = rng.uniform(1.5, p["run_speed"]) * np.array([np.cos(ang), np.sin(ang)])
            elif self.phase == "retreat" and self.timer <= 0:
                self.phase, self.timer = "idle", rng.uniform(2.0, 7.0)
                self.v[:] = 0
        # stay inside the arena
        if np.abs(pos).max() > 9.5:
            self.v = -pos / np.linalg.norm(pos) * max(np.linalg.norm(self.v), 1.0)
        return self.v, self.cap


class ZombieEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self, stage: str = "walk", seed: int | None = None, strength: float = 1.0, overrides: dict | None = None, body: str | None = None):
        self.lab = Lab(ROOT / "model" / "bodies" / f"{body}.xml") if body else Lab()
        self.body = body
        self.cfg = dict(STAGES[stage])
        self.cfg.update(overrides or {})
        self.stage = stage
        lab = self.lab
        self.observation_space = gym.spaces.Box(-np.inf, np.inf, (lab.obs_dim,), np.float32)
        self.action_space = gym.spaces.Box(-1.0, 1.0, (lab.n_act,), np.float32)
        self.rng = np.random.default_rng(seed)
        self.bot = PlayerBot(lab, self.rng, self.cfg["charge"])
        self.control_dt = lab.spec["control_dt"]
        self.max_steps = int(self.cfg["episode_s"] / self.control_dt)
        self.head_site = lab.model.site("head_ref").id
        self.chest_body = lab.model.body("chest").id
        self.force0 = lab.model.actuator_forcerange[: lab.n_act].copy()
        # gait-shaping lookups (feet and knees); absent on bodies without legs
        m = lab.model
        names = [m.actuator(i).name for i in range(lab.n_act)]
        self.legs = []
        for s in "lr":
            if f"a_{s}_knee" in names:
                self.legs.append((names.index(f"a_{s}_knee"), int(m.sensor(f"s_{s}_heel").adr[0]), int(m.sensor(f"s_{s}_toe").adr[0])))
        # Size-dependent thresholds. hk, pk = 1 on the v1 mannequin; other bodies scale by their own rest heights.
        self.hk = self.pk = 1.0
        self.start_z, self.touch_r = 1.0, 0.75
        self.crawler = False
        if body:
            mujoco.mj_forward(m, lab.data)
            head_rest = float(lab.data.site_xpos[self.head_site][2])
            self.start_z = float(m.qpos0[lab.root_q + 2])
            self.hk, self.pk = head_rest / 1.625, self.start_z / 1.0
            self.crawler = not self.legs  # no legs: it can only drag itself; "standing" does not apply
            gid = m.geom("abdomen").id
            self.touch_r = max(0.75, float(m.geom_size[gid][0]) + 0.22 + 0.2)
        sn = [m.sensor(i).name for i in range(m.nsensor)]
        self.hand_adr = [int(m.sensor(n).adr[0]) for n in ("s_l_hand", "s_r_hand") if n in sn]
        self.weight = float(lab.total_mass) * 9.81
        self.set_strength(strength)
        self.speed_cmd = 1.0
        self.t = 0

    def set_strength(self, s: float):
        self.lab.model.actuator_forcerange[: self.lab.n_act] = self.force0 * s

    # ------------------------------------------------------------------ reset
    def reset(self, *, seed=None, options=None):
        if seed is not None:
            self.rng = np.random.default_rng(seed)
            self.bot.rng = self.rng
        lab, rng = self.lab, self.rng
        m, d = lab.model, lab.data
        mujoco.mj_resetData(m, d)
        zx, zy = rng.uniform(-5, 5, 2)
        yaw = rng.uniform(-np.pi, np.pi)
        fallen = rng.random() < self.cfg["p_fallen_start"]
        q = d.qpos
        q[lab.root_q : lab.root_q + 2] = zx, zy
        if fallen:
            quat = rng.normal(size=4)
            quat /= np.linalg.norm(quat)
            q[lab.root_q + 2] = rng.uniform(0.35, 0.9) * max(self.pk, 0.5)
            q[lab.root_q + 3 : lab.root_q + 7] = quat
            q[lab.jq] = lab.lo + (lab.hi - lab.lo) * rng.uniform(0.2, 0.8, lab.n_act)
            d.qvel[lab.root_v : lab.root_v + 6] = rng.normal(0, 1.0, 6)
        else:
            q[lab.root_q + 3 : lab.root_q + 7] = [np.cos(yaw / 2), 0, 0, np.sin(yaw / 2)]
            q[lab.jq] = np.clip(lab.q0 + rng.normal(0, 0.08, lab.n_act), lab.lo, lab.hi)
            q[lab.root_q + 2] = self.start_z
            d.qvel[lab.root_v : lab.root_v + 2] = rng.normal(0, 0.2, 2)
        ang, dist = rng.uniform(0, 2 * np.pi), rng.uniform(2.0, 8.0)
        q[lab.px_q] = np.clip(zx + dist * np.cos(ang), -9, 9)
        q[lab.py_q] = np.clip(zy + dist * np.sin(ang), -9, 9)
        lab.prev_action[:] = 0
        d.ctrl[:] = 0
        mujoco.mj_forward(m, d)
        if fallen:  # let it land with limp-ish random targets so the start state is a real, messy fall
            lab.set_action(rng.uniform(-0.3, 0.3, lab.n_act))
            for _ in range(int(rng.integers(10, 40))):
                lab.step_control()
        self.bot.reset()
        self.speed_cmd = float(rng.uniform(0.3, 0.7) if self.crawler else rng.uniform(0.6, 1.3))
        self.t = 0
        self.push_left = 0
        self.push_force = np.zeros(3)
        self.next_push = int(rng.uniform(2, 6) / self.control_dt)
        self.stats = dict(v_toward=0.0, up_steps=0, falls=0, touch_steps=0, pushes=0)
        self._was_up = not fallen
        self._start_fallen = fallen
        return lab.observe(self.speed_cmd), {}

    # ------------------------------------------------------------------- step
    def step(self, action):
        lab, rng, cfg = self.lab, self.rng, self.cfg
        m, d = lab.model, lab.data
        prev = lab.prev_action.copy()
        a = lab.set_action(action)

        # diagnostic training push on the chest (never present in browser play)
        if cfg["push"]:
            if self.push_left > 0:
                self.push_left -= 1
                d.xfrc_applied[self.chest_body, :3] = self.push_force
            else:
                d.xfrc_applied[self.chest_body, :3] = 0
                self.next_push -= 1
                if self.next_push <= 0:
                    ang = rng.uniform(0, 2 * np.pi)
                    mag = rng.uniform(80, 450) * cfg["push_scale"]
                    self.push_force = np.array([mag * np.cos(ang), mag * np.sin(ang), rng.uniform(-60, 60)])
                    self.push_left = int(rng.uniform(0.06, 0.3) / self.control_dt)
                    self.next_push = int(rng.uniform(3, 9) / self.control_dt)
                    self.stats["pushes"] += 1

        pel = lab.pelvis_pos()
        ppos = lab.player_xy()
        touching = bool(np.hypot(*(ppos - pel[:2])) < self.touch_r)
        v_des, cap = self.bot.update(self.control_dt, pel[:2].copy(), touching)
        lab.step_control(v_des, cap)

        # ------------------------------------------------------------ reward
        pel = lab.pelvis_pos()
        R = lab.pelvis_R()
        to_p = lab.player_xy() - pel[:2]
        dist = float(np.linalg.norm(to_p))
        dirp = to_p / max(dist, 1e-6)
        vel = d.qvel[lab.root_v : lab.root_v + 2]
        v_toward = float(vel @ dirp)
        head_z = float(d.site_xpos[self.head_site][2])
        up = float(np.clip(R[2, 2], 0.0, 1.0))  # pelvis z-axis against world up
        h = float(np.clip(head_z / (1.5 * self.hk), 0.0, 1.0))
        standing = h * up
        gate = float(np.clip((standing - 0.6) / 0.25, 0.0, 1.0))  # locomotion terms only count on its feet
        if self.crawler:
            gate = 1.0
        v_eff = self.speed_cmd * float(np.clip((dist - (self.touch_r - 0.2)) / 0.8, 0.0, 1.0))  # ease off at contact range
        r_track = float(np.exp(-(((v_toward - v_eff) / 0.35) ** 2)))
        fwd = R[:2, 0]
        r_face = 0.5 * (1.0 + float(fwd @ dirp) / max(float(np.linalg.norm(fwd)), 1e-6))
        tau = d.actuator_force[: lab.n_act] / self.force0[:, 1]
        # Leg use, with no clock or reference pose: a foot that is off the ground should have a bent knee,
        # a loaded leg a slightly flexed one, and the chest should commit forward. Hopping (no foot down) costs.
        r_gait, airborne = 0.0, 0
        for ki, heel, toe in self.legs:
            knee = float(d.qpos[lab.jq[ki]])
            if d.sensordata[heel] + d.sensordata[toe] > 1.0:
                r_gait += 0.15 * float(np.exp(-(((knee - 0.3) / 0.25) ** 2)))
            else:
                airborne += 1
                r_gait += 0.45 * float(np.clip(knee / 0.9, 0.0, 1.0))
        if self.legs and airborne == len(self.legs):
            r_gait = -0.4
        cz = d.xmat[self.chest_body].reshape(3, 3)[:, 2]  # chest up-axis in the world
        lean = float(np.arctan2(cz[:2] @ dirp, max(cz[2], 1e-6)))  # forward tilt toward the player, rad
        r_lean = 0.4 * float(np.exp(-(((lean - 0.28) / 0.2) ** 2)))
        if self.crawler:
            r_lean = 0.0
        # While it is down, hands that carry weight on the floor are paid: pushing up with the arms, not trailing them.
        r_hands = 0.0
        if self.hand_adr and not self.crawler:
            r_hands = 0.35 * (1.0 - gate) * sum(min(float(d.sensordata[h]) / (0.2 * self.weight), 1.0) for h in self.hand_adr)
        # Effort and jitter cost little while it is down, so struggling to rise is never worse than lying still.
        r = (
            2.0 * h * (0.3 + 0.7 * up)  # pays for raising the head even before the pelvis is upright
            + 1.0 * float(np.clip(pel[2] / (0.95 * self.pk), 0.0, 1.0)) * up  # sitting -> squatting -> standing gradient
            + 1.6 * gate * r_track
            + 0.6 * gate * r_face
            + gate * (r_gait + r_lean)
            + r_hands
            - (0.1 + 0.5 * gate) * float(np.mean((a - prev) ** 2))
            - (0.02 + 0.13 * gate) * float(np.mean(tau**2))
        )

        is_up = head_z > 1.15 * self.hk and up > 0.7
        if self._was_up and not is_up and head_z < 0.8 * self.hk:
            self.stats["falls"] += 1
            self._was_up = False
        elif is_up:
            self._was_up = True
        self.stats["v_toward"] += v_toward
        self.stats["up_steps"] += int(is_up)
        self.stats["touch_steps"] += int(dist < self.touch_r)

        self.t += 1
        terminated = bool(cfg["terminate_on_fall"] and (head_z < 0.8 * self.hk or pel[2] < 0.45 * self.pk))
        truncated = self.t >= self.max_steps
        info = {}
        if terminated or truncated:
            n = max(self.t, 1)
            info["zstats"] = dict(
                v_toward=self.stats["v_toward"] / n, up_frac=self.stats["up_steps"] / n, falls=self.stats["falls"],
                start_fallen=float(self._start_fallen), end_up=float(is_up),
                touch_frac=self.stats["touch_steps"] / n, length_s=n * self.control_dt, speed_cmd=self.speed_cmd, final_dist=dist,
            )
        return lab.observe(self.speed_cmd), float(r), terminated, truncated, info
