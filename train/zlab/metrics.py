"""Measurement for any zombie body: what it touches, whether it is up, how it walks, rises, falls and crawls.

Three layers, usable separately:
  BodyInfo(lab)          sizes and index tables read from the model; every threshold is a fraction of these
  Recorder(lab, info)    call sub() after each mj_step and frame() after each control interval; arrays() gives the trace
  gait / approach / rise / fall / head_turn / crawl / effort    pure functions on the trace of one trial; pool_* combine many trials
  film_score             the pooled numbers against docs/film_motion_targets.json; crawl_score against docs/film_crawl_targets.json

Definitions of the film measures follow docs/FILM_ZOMBIE_MOTION_STUDY.md, "How to compute each one".

Nothing here writes to the simulation.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass

import mujoco
import numpy as np

DT = 0.02
SIDES = ("l", "r")
# who carries the weight: columns of trace["fz"]. "knee" is any shin, or a thigh touching close to the knee joint.
GROUPS = ("hand_l", "hand_r", "arm", "foot_l", "foot_r", "knee", "trunk", "head")
HAND, ARM, FOOT, KNEE, TRUNK, HEAD = [0, 1], 2, [3, 4], 5, 6, 7
# finer split of the floor force for a crawler: columns of trace["part"]. The arm parts are hand plus forearm.
PELVIS, CHEST, L_ARM, R_ARM = range(4)
LEG0 = 0.92  # leg length (m) of the film study's reference body
FAR_M = 1.8  # "player far" in the study, on that body
LOOSE_NECK = 0.5  # neck strength below which a head cannot stay up by itself for long (NIGHT_LOG, anatomy v3): the study's "loose-necked zombies"

# What people do, to read our numbers against. The power of rising and jumping is from the project's notes; the others are ordinary
# textbook values from memory, not looked up for this project, and only there to give a sense of scale.
HUMAN = dict(
    power_peak_wkg="getting up from the floor about 3 to 6, the best jump 50 to 60",
    power_mean_wkg="brisk walking about 1",
    joint_speed_peak_radps="walking about 6 at the knee, a fast kick or jump 12 to 17",
    floor_force_peak_bw="walking 1.1 to 1.3, running 2 to 3, landing from a jump 4 to 7",
)

# Settings to try for each film style. "target" is the style's name in docs/film_motion_targets.json.
STYLES = {
    "shambler": dict(target="classic_heavy_shambler", speed=0.6, lean=0.22, reach=0.85, vigour=0.15, limbs=(0.8, 0.65, 0.8, 0.65)),
    "limper": dict(target="one_sided_limper", speed=0.5, lean=0.28, reach=0.85, vigour=0.2, limbs=(0.15, 1.0, 0.45, 1.0)),
    "aggressor": dict(target="fast_aggressor_now", speed=1.2, lean=0.33, reach=1.0, vigour=1.0, limbs=(1.0, 1.0, 1.0, 1.0)),
}


@dataclass
class Rules:
    """All relative to the body at rest. "Up" is standing on its feet, held for hold_s without a break."""
    head_up: float = 0.75      # head height / rest head height
    pelvis_up: float = 0.65    # pelvis height / rest pelvis height; raised per body if kneeling would come within 0.08
    tilt_up: float = 0.70      # cosine of the pelvis tilt
    other_support: float = 0.10  # most weight (body weights) that knees, trunk, head and arms may carry
    hold_s: float = 0.5
    head_fall: float = 0.50    # head below this: a fall ...
    pelvis_fall: float = 0.40  # ... or pelvis below this (as zenv.c; kneeling upright is 0.45 to 0.62): sitting propped on its arms ...
    seat_fall: float = 0.10    # ... or this much weight on seat, trunk or head. A wide body sits on the floor with its head at 0.63 of rest
    contact_r: float | None = None  # None: from the trunk, as zenv.c does

    @staticmethod
    def legacy() -> "Rules":
        """The fixed numbers of encounter_eval.py, for cross-checking on the first body only."""
        return Rules(head_up=1.25 / 1.625, pelvis_up=0.0, tilt_up=0.75, other_support=1e9, head_fall=0.8 / 1.625, pelvis_fall=0.0, seat_fall=1e9, contact_r=0.75)


class BodyInfo:
    def __init__(self, lab, rules: Rules | None = None):
        m = lab.model
        d = mujoco.MjData(m)
        mujoco.mj_forward(m, d)
        self.rules = rules or Rules()
        bid = lambda n: mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_BODY, n)
        sid = lambda n: mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_SITE, n)
        aid = lambda n: mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_ACTUATOR, n)
        self.pelvis, self.chest, self.head = bid("pelvis"), bid("chest"), bid("head")
        self.head_site = sid("head_ref")
        self.mass = float(m.body_subtreemass[self.pelvis])
        self.weight = self.mass * 9.81
        self.head_rest = float(d.site_xpos[self.head_site][2])
        self.pel_rest = float(m.qpos0[lab.root_q + 2])
        self.player_geom = m.geom("player_body").id
        self.floor = m.geom("floor").id
        self.player_r = float(m.geom_size[self.player_geom][0])
        self.trunk_r = float(m.geom("abdomen").size[0])
        self.contact_r = self.rules.contact_r or max(0.75, self.trunk_r + 0.42)
        self.actuators = [m.actuator(i).name[2:] for i in range(lab.n_act)]
        names = [m.geom(g).name for g in range(m.ngeom)]
        gb = [m.body(int(m.geom_bodyid[g])).name for g in range(m.ngeom)]
        grp = np.full(m.ngeom, -1)
        self.part = np.full(m.ngeom, -1)
        for g in range(m.ngeom):
            if m.body_rootid[m.geom_bodyid[g]] != self.pelvis:
                continue
            n, b = names[g], gb[g]
            self.part[g] = PELVIS if b == "pelvis" else CHEST if b == "chest" else (L_ARM if b.startswith("l_") else R_ARM) if "forearm" in b or "hand" in b else -1
            if "hand" in n:
                grp[g] = 0 if n.startswith("l_") else 1
            elif "arm" in b:
                grp[g] = ARM
            elif "foot" in b:
                grp[g] = 3 if b.startswith("l_") else 4
            elif "shin" in b:
                grp[g] = KNEE
            elif b == "head":
                grp[g] = HEAD
            else:
                grp[g] = TRUNK
        self.group = grp
        self.zgeoms = np.flatnonzero(grp >= 0)
        self.walls = np.array([g for g in range(m.ngeom) if m.geom_bodyid[g] == 0 and g != self.floor])
        # thigh geoms: a contact near the knee joint counts as a knee
        self.thigh_knee = {}
        self.has_leg, self.has_hand = [False, False], [False, False]
        self.knee_act, self.elbow_act, self.shoulder_act = [None, None], [None, None], [None, None]
        self.toe_adr = [None, None]
        self.foot_body, self.foot_geoms = [None, None], [None, None]
        self.hand_site, self.upper = [None, None], [None, None]
        self.arm_len = [None, None]
        for k, s in enumerate(SIDES):
            self.upper[k] = bid(f"{s}_upper_arm") if bid(f"{s}_upper_arm") >= 0 else None
            if sid(f"{s}_hand_touch") >= 0:
                self.has_hand[k] = True
                self.hand_site[k] = sid(f"{s}_hand_touch")
                self.arm_len[k] = float(np.linalg.norm(d.site_xpos[self.hand_site[k]] - d.xpos[self.upper[k]]))
            if aid(f"a_{s}_elbow") >= 0:
                self.elbow_act[k] = aid(f"a_{s}_elbow")
            if aid(f"a_{s}_shoulder_y") >= 0:
                self.shoulder_act[k] = aid(f"a_{s}_shoulder_y")
            if mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_SENSOR, f"s_{s}_toe") >= 0:
                self.toe_adr[k] = int(m.sensor(f"s_{s}_toe").adr[0])
            if aid(f"a_{s}_knee") >= 0:
                self.has_leg[k] = True
                self.knee_act[k] = aid(f"a_{s}_knee")
                self.foot_body[k] = bid(f"{s}_foot")
                self.foot_geoms[k] = np.flatnonzero(grp == 3 + k)
                shin, thigh = bid(f"{s}_shin"), bid(f"{s}_thigh")
                for g in np.flatnonzero(m.geom_bodyid == thigh):
                    self.thigh_knee[int(g)] = (shin, 0.3 * float(np.linalg.norm(m.body_pos[shin])))
        self.crawler = not any(self.has_leg)
        self.leg_len = self.kneel_pelvis = self.kneel_head = None
        self.pelvis_up = self.rules.pelvis_up
        if not self.crawler:
            k = self.has_leg.index(True)
            s = SIDES[k]
            sole = float(geom_low(m, d, self.foot_geoms[k]).min())
            self.leg_len = float(d.xpos[bid(f"{s}_thigh")][2]) - sole
            shin_g = np.flatnonzero(m.geom_bodyid == bid(f"{s}_shin"))
            drop = float(d.xpos[bid(f"{s}_shin")][2]) - float(m.geom_size[shin_g[0]][0]) - sole  # knee joint height less the shin's radius
            self.kneel_pelvis, self.kneel_head = (self.pel_rest - drop) / self.pel_rest, (self.head_rest - drop) / self.head_rest
            if self.rules.pelvis_up > 0:
                self.pelvis_up = max(self.rules.pelvis_up, self.kneel_pelvis + 0.08)
        self.size = (self.leg_len or LEG0) / LEG0  # against the film study's reference body
        ua = self.upper[0] if self.upper[0] is not None else self.upper[1]
        self.half_width = 0.26
        if ua is not None:
            g = np.flatnonzero(m.geom_bodyid == ua)
            self.half_width = abs(float(d.xpos[ua][1])) + (float(m.geom_size[g[0]][0]) if len(g) else 0.0)
        # requested speeds are drawn relative to body size in training (env_reset in zenv.c)
        self.speed_scale = float(np.sqrt(0.35 if self.crawler else self.pel_rest))
        # decode contact forces in bulk; both conditions hold for every model in the project
        self.fast = m.opt.cone == mujoco.mjtCone.mjCONE_PYRAMIDAL and bool(np.all(m.geom_condim == 3))

    def summary(self) -> dict:
        r = lambda x: None if x is None else round(float(x), 3)
        return dict(mass_kg=r(self.mass), rest_head_m=r(self.head_rest), rest_pelvis_m=r(self.pel_rest), leg_length_m=r(self.leg_len),
                    contact_radius_m=r(self.contact_r), half_width_m=r(self.half_width), crawler=self.crawler,
                    up_when=None if self.crawler else dict(head_above_m=r(self.rules.head_up * self.head_rest), pelvis_above_m=r(self.pelvis_up * self.pel_rest),
                                                           pelvis_tilt_cos_above=self.rules.tilt_up, weight_off_feet_below=self.rules.other_support, held_s=self.rules.hold_s),
                    fall_when_head_below_m=r(self.rules.head_fall * self.head_rest), or_pelvis_below_m=None if self.crawler else r(self.rules.pelvis_fall * self.pel_rest), or_weight_on_seat_trunk_head_above=None if self.crawler else self.rules.seat_fall,
                    kneeling_upright=None if self.crawler else dict(head_fraction=r(self.kneel_head), pelvis_fraction=r(self.kneel_pelvis)),
                    speed_scale=r(self.speed_scale), rules=asdict(self.rules))


def geom_low(m, d, geoms) -> np.ndarray:
    """Height of the lowest point of each geom (exact for capsule, sphere and box; the only shapes in these bodies)."""
    geoms = np.asarray(geoms)
    R, s, z, t = np.abs(d.geom_xmat[geoms][:, 6:9]), m.geom_size[geoms], d.geom_xpos[geoms][:, 2], m.geom_type[geoms]
    out = z - (R * s).sum(1)  # box
    cap, sph = t == mujoco.mjtGeom.mjGEOM_CAPSULE, t == mujoco.mjtGeom.mjGEOM_SPHERE
    out[cap] = (z - R[:, 2] * s[:, 1] - s[:, 0])[cap]
    out[sph] = (z - s[:, 0])[sph]
    return out


def cross(a, b):
    return np.stack([a[..., 1] * b[..., 2] - a[..., 2] * b[..., 1], a[..., 2] * b[..., 0] - a[..., 0] * b[..., 2], a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]], -1)


def contact_forces(m, d, fast=True):
    """(geom1, geom2, normal force, world force on geom2, position, distance) for every active contact of the last step."""
    n = d.ncon
    if n == 0:
        z = np.zeros(0)
        return np.zeros(0, int), np.zeros(0, int), z, np.zeros((0, 3)), np.zeros((0, 3)), z
    c = d.contact
    G, adr, F, pos, dist = np.array(c.geom), np.array(c.efc_address), np.array(c.frame).reshape(-1, 3, 3), np.array(c.pos), np.array(c.dist)
    f = np.zeros((n, 3))
    ok = adr >= 0
    if fast:
        E = np.asarray(d.efc_force)[adr[ok][:, None] + np.arange(4)]
        mu = np.array(c.friction)[ok]
        f[ok, 0] = E.sum(1)
        f[ok, 1], f[ok, 2] = (E[:, 0] - E[:, 1]) * mu[:, 0], (E[:, 2] - E[:, 3]) * mu[:, 1]
    else:
        f6 = np.zeros(6)
        for i in np.flatnonzero(ok):
            mujoco.mj_contactForce(m, d, int(i), f6)
            f[i] = f6[:3]
    return G[:, 0], G[:, 1], f[:, 0], np.einsum("nij,ni->nj", F, f), pos, dist


class Recorder:
    """One trial's trace at the control rate, with forces averaged and peaks kept over the physics steps in between."""

    def __init__(self, lab, info: BodyInfo):
        self.lab, self.info = lab, info
        self.zb = lab.zombie_bodies
        self.clear()

    def clear(self):
        self.rows = {}
        self.n = 0
        self.max_pair = self.max_contact = self.max_speed = 0.0
        self.max_speed_body = None
        self.pair_depth = self.wall_depth = 0.0
        self.pair_impulse = np.zeros(3)
        self._planted = []
        self._zero()

    def _zero(self):
        self._fz = np.zeros(8)
        self._slip = np.zeros((4, 2))  # left foot, right foot, left hand or forearm, right hand or forearm: sum of sliding speeds, number of physics steps it was loaded
        self._toe = np.zeros(2)
        self._part = np.zeros(4)
        self._pair = np.zeros(3)
        self._wall = 0.0
        self._work = 0.0  # sum over physics steps of the joints' positive power, W
        self._qd = np.zeros(self.lab.n_act)  # fastest each joint turned
        self._hit = 0.0  # largest single contact force on the zombie, N
        self._k = 0
        self.touching = False

    def body_velocity(self, b, pos):
        d = self.lab.data
        cv = d.cvel[b]
        return cv[..., 3:] + cross(cv[..., :3], pos - d.subtree_com[self.info.pelvis])

    def sub(self):
        """After every mj_step."""
        lab, I = self.lab, self.info
        m, d = lab.model, lab.data
        self._k += 1
        w = np.asarray(d.actuator_velocity)[: lab.n_act]  # of the step just taken, as is the force
        self._work += float(np.maximum(np.asarray(d.actuator_force)[: lab.n_act] * w, 0).sum())
        np.maximum(self._qd, np.abs(w), out=self._qd)
        # Sliding of the feet, hands and forearms loaded in the step before: how far the loaded spot of skin moved over the floor while that step ran.
        # Read one step late, because only now do the poses show it.
        for k in {f[0] for f in self._planted}:
            on = [(fn, d.xpos[b] + d.xmat[b].reshape(3, 3) @ spot - p) for j, b, spot, p, fn in self._planted if j == k]
            tot = sum(fn for fn, _ in on)
            if tot > 0.02 * I.weight:
                self._slip[k] += sum(fn * np.hypot(v[0], v[1]) for fn, v in on) / tot / m.opt.timestep, 1
        self._planted = []
        for k, a in enumerate(I.toe_adr):
            if a is not None:
                self._toe[k] += d.sensordata[a]
        g1, g2, fn, fw, pos, dist = contact_forces(m, d, I.fast)
        pair = np.zeros(3)
        if len(g1):
            a, b = I.group[g1], I.group[g2]
            z = np.where(b >= 0, g2, g1)
            grp = np.where(b >= 0, b, a)
            on_z = np.where((b >= 0)[:, None], fw, -fw)  # force on the zombie's geom
            other = np.where(b >= 0, g1, g2)
            sel = grp >= 0
            if sel.any():
                self._hit = max(self._hit, float(fn[sel].max()))
                self.max_contact = max(self.max_contact, self._hit)
            p = sel & (other == I.player_geom)
            if p.any():
                pair = on_z[p].sum(0)
                self.pair_depth = min(self.pair_depth, float(dist[p].min()))
            fl = sel & (other == I.floor)
            for i in np.flatnonzero(fl):
                k, gi = grp[i], int(z[i])
                if gi in I.thigh_knee:
                    sb, r = I.thigh_knee[gi]
                    if np.linalg.norm(pos[i] - d.xpos[sb]) < r:
                        k = KNEE
                self._fz[k] += on_z[i, 2]
                if I.part[gi] >= 0:
                    self._part[I.part[gi]] += on_z[i, 2]
                side = k - 3 if k in (3, 4) else I.part[gi] - L_ARM + 2 if I.part[gi] >= L_ARM else k + 2 if k in (0, 1) else None
                if side is not None and fn[i] > 0:
                    b = int(m.geom_bodyid[gi])
                    self._planted.append((int(side), b, d.xmat[b].reshape(3, 3).T @ (pos[i] - d.xpos[b]), pos[i].copy(), fn[i]))
            w = sel & np.isin(other, I.walls)
            if w.any():
                self._wall += float(fn[w].sum())
                self.wall_depth = min(self.wall_depth, float(dist[w].min()))
        self.touching |= bool(np.any(pair))
        self._pair += pair
        self.max_pair = max(self.max_pair, float(np.linalg.norm(pair)))
        v = self.body_velocity(self.zb, d.xipos[self.zb])
        sp = np.sqrt((v * v).sum(1))
        i = int(sp.argmax())
        if sp[i] > self.max_speed:
            self.max_speed, self.max_speed_body = float(sp[i]), m.body(int(self.zb[i])).name
        return pair

    def frame(self, raw_action):
        """After every control interval. Returns this frame as a dict."""
        lab, I, k = self.lab, self.info, max(self._k, 1)
        m, d = lab.model, lab.data
        cR = d.xmat[I.chest]
        pel = d.qpos[lab.root_q : lab.root_q + 3].copy()  # 5 ms newer than d.xpos; the neck below is moved along with it, or the trunk would seem to lean
        R = lab.pelvis_R()
        # a muscle's limit depends on its speed, and so differs between its two directions
        f, lim = np.array(d.actuator_force[: lab.n_act]), m.actuator_forcerange[: lab.n_act]
        lim = np.where(f > 0, lim[:, 1], -lim[:, 0])
        r = dict(
            t=(self.n + 1) * DT, pelvis=pel, pel_x=R[:, 0].copy(), tilt=float(R[2, 2]), com=d.subtree_com[I.pelvis].copy(), head=d.site_xpos[I.head_site].copy(),
            chest_z=cR[[2, 5, 8]].copy(), chest_x=cR[[0, 3, 6]].copy(), head_x=d.xmat[I.head][[0, 3, 6]].copy(), head_up=d.xmat[I.head][[2, 5, 8]].copy(), neck=pel + d.xpos[I.head] - d.xpos[I.pelvis], player=lab.player_xy(), player_v=lab.player_vel(),
            q=d.qpos[lab.jq].copy(), qd=d.qvel[lab.jv].copy(), act=lab.prev_action.copy(), raw=np.array(raw_action, dtype=float),
            sat=float(np.mean(np.abs(f) > 0.98 * np.maximum(lim, 1e-9))),
            fz=self._fz / k, toe=self._toe / k, part=self._part / k, slip_num=self._slip[:2, 0] / k, slip_den=self._slip[:2, 1] / k, hand_slip_num=self._slip[2:, 0] / k, hand_slip_den=self._slip[2:, 1] / k, pair=self._pair / k, wall=self._wall / k,
            power=self._work / k / I.mass, qd_peak=self._qd.copy(), hit=self._hit,
        )
        r["dist"] = float(np.hypot(*(r["player"] - pel[:2])))
        foot, low = np.full((2, 3), np.nan), np.full(2, np.nan)
        hand, sh = np.full((2, 3), np.nan), np.full((2, 3), np.nan)
        for s in range(2):
            if I.has_leg[s]:
                foot[s] = d.geom_xpos[I.foot_geoms[s]].mean(0)
                low[s] = geom_low(m, d, I.foot_geoms[s]).min()
            if I.has_hand[s]:
                hand[s], sh[s] = d.site_xpos[I.hand_site[s]], d.xpos[I.upper[s]]
        r.update(foot=foot, foot_low=low, hand=hand, shoulder=sh)
        q = I.rules
        off_feet = (r["fz"].sum() - r["fz"][FOOT].sum()) / I.weight
        r["standing"] = bool(not I.crawler and r["head"][2] > q.head_up * I.head_rest and pel[2] > I.pelvis_up * I.pel_rest and r["tilt"] > q.tilt_up and off_feet < q.other_support)
        r["fallen"] = bool(r["head"][2] < q.head_fall * I.head_rest or not I.crawler and (pel[2] < q.pelvis_fall * I.pel_rest or r["fz"][[TRUNK, HEAD]].sum() > q.seat_fall * I.weight))
        for key, v in r.items():
            self.rows.setdefault(key, []).append(v)
        self.n += 1
        self._zero()
        return r

    def arrays(self) -> dict:
        return {k: np.array(v) for k, v in self.rows.items()}


# ------------------------------------------------------------------ helpers on arrays
def runs(mask) -> list[tuple[int, int]]:
    """[start, end) of every stretch of True."""
    x = np.flatnonzero(np.diff(np.concatenate([[0], np.asarray(mask, int), [0]])))
    return list(zip(x[::2].tolist(), x[1::2].tolist()))


def first_sustained(mask, hold_s=0.5, start=0) -> int | None:
    """Index where the first stretch lasting at least hold_s begins, looking from `start` on."""
    n = int(round(hold_s / DT))
    for a, b in runs(np.asarray(mask)[start:]):
        if b - a >= n:
            return a + start
    return None


def sustained(mask, hold_s=0.5):
    out = np.zeros(len(mask), bool)
    for a, b in runs(mask):
        if b - a >= int(round(hold_s / DT)):
            out[a:b] = True
    return out


def debounce(mask, drop=2, fill=3):
    """Remove stretches of True up to `drop` frames, then close gaps up to `fill` frames."""
    m = np.asarray(mask, bool).copy()
    for a, b in runs(m):
        if b - a <= drop:
            m[a:b] = False
    for a, b in runs(~m):
        if b - a <= fill and a > 0 and b < len(m):
            m[a:b] = True
    return m


def smooth(x, n):
    """Centred moving average along axis 0, shorter at the ends."""
    x = np.asarray(x, float)
    c = np.concatenate([np.zeros((1, *x.shape[1:])), np.cumsum(x, 0)])
    i = np.arange(len(x))
    lo, hi = np.maximum(i - n // 2, 0), np.minimum(i + n // 2 + 1, len(x))
    return (c[hi] - c[lo]) / (hi - lo).reshape(-1, *[1] * (x.ndim - 1))


def med(x):
    x = [v for v in x if v is not None and np.isfinite(v)]
    return float(np.median(x)) if x else None


def spread(x):
    """Half the 5th-95th percentile range: an amplitude that ignores single spikes."""
    return float(np.subtract(*np.percentile(x, [95, 5])) / 2)


def turning_points(x, h) -> list[int]:
    """Indices of alternating highs and lows of x, ignoring wobbles smaller than h. The first and last extremes are included."""
    x = np.asarray(x, float)
    out, lo, hi, up = [], 0, 0, None  # up: the last confirmed move was upward
    for i in range(1, len(x)):
        if up is None:
            lo, hi = (i if x[i] < x[lo] else lo), (i if x[i] > x[hi] else hi)
            if x[hi] - x[lo] >= h:
                up = hi > lo
                out.append(lo if up else hi)
        elif up:
            if x[i] > x[hi]:
                hi = i
            elif x[hi] - x[i] >= h:
                out.append(hi)
                up, lo = False, i
        elif x[i] < x[lo]:
            lo = i
        elif x[i] - x[lo] >= h:
            out.append(lo)
            up, hi = True, i
    return out if up is None else out + [hi if up else lo]


SWAY_F = np.arange(0.1, 4.0, 0.02)  # Hz


def spectrum(x):
    """Squared amplitude (degrees squared for degrees in) at SWAY_F of x less its straight-line trend; a pure rock of amplitude A gives A^2 at its frequency."""
    n, i = len(x), np.arange(len(x))
    x = x - np.polyval(np.polyfit(i, x, 1), i)
    w = np.hanning(n)
    return np.abs(np.exp(-2j * np.pi * np.outer(SWAY_F, i * DT)) @ (w * x)) ** 2 * (2 / w.sum()) ** 2


def main_frequency(spectra, least=0.25):
    """Frequency of the highest peak over many stretches (spectrum, frames). Only the longer stretches count, and only frequencies that
    fit one and a half cycles into them. None if there is no peak, or it rocks less than `least` degrees each way."""
    if not spectra:
        return None
    longest = max(n for _, n in spectra)
    use = [(P, n) for P, n in spectra if n >= 0.66 * longest]
    P = np.average([P for P, _ in use], axis=0, weights=[n for _, n in use])
    P = np.where(SWAY_F >= 1.5 / (min(n for _, n in use) * DT), P, 0.0)
    top = [i for i in range(1, len(P) - 1) if P[i - 1] < P[i] >= P[i + 1] and P[i - 1] > 0]
    if not top:
        return None
    i = max(top, key=lambda j: P[j])
    return float(SWAY_F[i]) if P[i] >= least**2 else None


def steady_cv(groups, least=5):
    """SD / mean with the SD taken inside each trial, so that differences between trials (friction, speed) do not count as unevenness."""
    g = [np.asarray(x, float) for x in groups if len(x) > 1]
    df = sum(len(x) - 1 for x in g)
    if df < least:
        return None
    return float(np.sqrt(sum(((x - x.mean()) ** 2).sum() for x in g) / df) / np.concatenate(g).mean())


def head_on_chest(tr):
    """Tilt of the head against the chest, degrees: (forward +, back -) and (left +, right -). Taken from the head's own up axis as the chest
    sees it, so neither a swaying trunk nor a head that looks round counts as wobble. On a body lying on its belly, chin up is negative.
    Sideways is the angle out of the chest's middle plane, which stays true for a head that hangs far forward; for the small angles of the
    film study it equals the reading of tools/pose3d (within a tenth at 26 degrees forward)."""
    cz = tr["chest_z"] / np.maximum(np.linalg.norm(tr["chest_z"], axis=1, keepdims=True), 1e-9)
    cx, u = tr["chest_x"], tr["head_up"]
    up = (u * cz).sum(1)
    return np.degrees(np.arctan2((u * cx).sum(1), up)), np.degrees(np.arcsin(np.clip((u * cross(cz, cx)).sum(1), -1, 1)))


# ------------------------------------------------------------------ walking
def walking_mask(tr, info, warmup_s=1.0):
    """Frames that count as walking: standing (sustained), player out of reach, no push, after the first second."""
    up = sustained(tr["standing"]) if not info.crawler else np.ones(len(tr["t"]), bool)
    return up & (tr["dist"] > info.contact_r + 0.3) & ~np.any(tr["pair"], axis=1) & (tr["t"] > warmup_s)


def gait(tr, info, mask=None, min_s=1.0) -> dict:
    """Raw gait events of one trial, per leg [left, right]; combine trials with pool_gait. No reference motion involved.
    Lean, reach and heading are taken along the line to the player, not along the way the body faces. Clearance is the highest
    that the lowest point of the foot gets in a swing. Slip is the mean speed of the loaded contact point over the floor.
    A foot is being dragged while it moves forward faster than the body with its toe sensor pressed on the floor (at any load, so
    a heavy scrape counts too). "far" is the player beyond 1.8 m, scaled by leg length, where the arms should still hang."""
    mask = walking_mask(tr, info) if mask is None else mask
    out = dict(seconds=0.0, ground=[], toward=[], heading_err=[], lean=[], torso_lean=[], side=[], side_size=[], sway=[], fore=[], bob=[], da=[], draw=[], qd_max=[], qd_top=[], sat=[],
               arm=[[], []], raise_=[[], []], elbow=[[], []], strokes=[0, 0], hand_on=[[], []], hand_w=[[], []], trunk_w=[], both=0, none=0, feet_frames=0, td=0, td_s=0.0, same=0)
    out.update(head=[], sway_spec=[], wobble=[[], []])
    for k in ("steady_step", "toe", "raise_far", "elbow_far", "arm_swing"):
        out[k] = [[], []]
    for k in ("step_time", "step_len", "swing_knee", "stance_knee", "stance_knee_mean", "clear", "swing", "stance", "slip", "loaded"):
        out[k] = [[], []]
    n = len(tr["t"])
    com = tr["com"]
    vel = np.zeros((n, 2))
    if n > 2:
        vel = np.gradient(com[:, :2], DT, axis=0)
    vs = smooth(vel, 25)
    to = tr["player"] - tr["pelvis"][:, :2]
    to = to / np.maximum(np.linalg.norm(to, axis=1, keepdims=True), 1e-6)
    left = np.stack([-to[:, 1], to[:, 0]], 1)
    cz = tr["chest_z"]
    lean = np.degrees(np.arctan2((cz[:, :2] * to).sum(1), np.maximum(cz[:, 2], 1e-6)))
    side = np.degrees(np.arctan2((cz[:, :2] * left).sum(1), np.maximum(cz[:, 2], 1e-6)))
    line = tr["neck"] - tr["pelvis"]
    torso = np.degrees(np.arctan2((line[:, :2] * to).sum(1), np.maximum(line[:, 2], 1e-6)))
    knee = [np.degrees(tr["q"][:, a]) if a is not None else None for a in info.knee_act]
    pitch = lambda x: np.degrees(np.arcsin(np.clip(-x[:, 2], -1, 1)))  # of a forward axis, down positive
    nod = pitch(tr["head_x"]) - pitch(tr["chest_x"])
    wobble = head_on_chest(tr)
    far = tr["dist"] > FAR_M * info.size
    v03 = np.linalg.norm(smooth(vel, 15), axis=1)
    slow = v03 < 0.3 * np.median(v03[mask]) if np.any(mask) else np.zeros(n, bool)
    for a, b in runs(mask):
        if (b - a) * DT < min_s:
            continue
        s = slice(a, b)
        out["seconds"] += (b - a) * DT
        out["ground"].append((np.linalg.norm(vs[s], axis=1).mean(), b - a))
        out["toward"].append(((vel[s] * to[s]).sum(1).mean(), b - a))
        face = tr["pel_x"][s, :2]
        c = (face * to[s]).sum(1) / np.maximum(np.linalg.norm(face, axis=1), 1e-6)
        out["heading_err"].append((np.degrees(np.arccos(np.clip(c, -1, 1))).mean(), b - a))
        out["lean"].append((lean[s].mean(), b - a)); out["torso_lean"].append((torso[s].mean(), b - a)); out["side"].append((side[s].mean(), b - a)); out["side_size"].append((abs(side[s].mean()), b - a))
        out["sway"].append((spread(side[s] - smooth(side[s], 101)), b - a)); out["fore"].append((spread(lean[s] - smooth(lean[s], 101)), b - a))
        out["head"].append((nod[s].mean(), b - a))
        for k in range(2):
            out["wobble"][k].append((spread(wobble[k][s]), b - a))
        if (b - a) * DT >= 3:
            out["sway_spec"].append((spectrum(side[s]), b - a))
        out["bob"].append((spread(tr["pelvis"][s, 2] - smooth(tr["pelvis"][s, 2], 101)), b - a))
        out["da"].append((np.mean(np.diff(tr["act"][s], axis=0) ** 2), b - a)); out["draw"].append((np.mean(np.diff(np.clip(tr["raw"][s], -1, 1), axis=0) ** 2), b - a))
        qd = np.abs(tr["qd"][s])
        out["qd_max"].append(qd.max(0).tolist()); out["qd_top"].append((np.percentile(qd, 99), b - a)); out["sat"].append((tr["sat"][s].mean(), b - a))
        for k in range(2):
            if info.has_hand[k]:
                v = tr["hand"][s, k] - tr["shoulder"][s, k]
                out["arm"][k].append((((v[:, :2] * to[s]).sum(1) / info.arm_len[k]).mean(), b - a))
                out["raise_"][k].append((hang_angle(v).mean(), b - a))
                if info.elbow_act[k] is not None:
                    out["elbow"][k].append((np.degrees(tr["q"][s, info.elbow_act[k]]).mean(), b - a))
                f = a + np.flatnonzero(far[s])
                if len(f) * DT >= min_s:
                    u = tr["hand"][f, k] - tr["shoulder"][f, k]
                    out["raise_far"][k].append((hang_angle(u).mean(), len(f)))
                    if info.elbow_act[k] is not None:
                        out["elbow_far"][k].append((np.degrees(tr["q"][f, info.elbow_act[k]]).mean(), len(f)))
                    if info.shoulder_act[k] is not None and len(f) * DT >= 2:
                        out["arm_swing"][k].append((spread(np.degrees(tr["q"][f, info.shoulder_act[k]])), len(f)))
        if info.crawler:  # it goes on its arms: a stroke is one hand or forearm taking weight
            tot = max(float(tr["fz"][s].sum()), 1e-9)
            for k in range(2):
                arm = tr["part"][s, L_ARM + k]
                on = debounce(arm > 0.05 * info.weight)
                out["strokes"][k] += sum(i > 0 for i, _ in runs(on))
                out["hand_on"][k].append((on.mean(), b - a)); out["hand_w"][k].append((arm.sum() / tot, b - a))
            out["trunk_w"].append((tr["fz"][s][:, [TRUNK, HEAD]].sum() / tot, b - a))
            continue
        load = np.stack([debounce(tr["fz"][s, 3 + k] > 0.05 * info.weight) if info.has_leg[k] else np.zeros(b - a, bool) for k in range(2)], 1)
        out["both"] += int(load.all(1).sum()); out["none"] += int((~load.any(1)).sum()); out["feet_frames"] += b - a
        events = []
        pace = np.linalg.norm(vs[s], axis=1)
        ahead = np.where((pace > 0.1)[:, None], vs[s] / np.maximum(pace, 1e-6)[:, None], to[s])
        for k in range(2):
            if not info.has_leg[k]:
                continue
            step = np.diff(tr["foot"][s, k, :2], axis=0, prepend=tr["foot"][a : a + 1, k, :2]) / DT  # over the same 20 ms as the forces
            swing = (step * ahead).sum(1) > np.maximum(pace, 0.1)
            out["toe"][k].append((int((swing & (tr["toe"][s, k] > 1.0) & (tr["fz"][s, 3 + k] > 0)).sum()), int(swing.sum())))
            out["loaded"][k].append((load[:, k].mean(), b - a))
            num, den = tr["slip_num"][s, k][load[:, k]].sum(), tr["slip_den"][s, k][load[:, k]].sum()
            if den > 0:
                out["slip"][k].append((num / den, int(load[:, k].sum())))
            for i, j in runs(load[:, k]):  # stance
                if i > 0:
                    events.append((a + i, k))
                if i > 0 and j < b - a:
                    out["stance"][k].append((j - i) * DT)
                    out["stance_knee"][k].append(knee[k][a + i : a + j].max()); out["stance_knee_mean"][k].append(knee[k][a + i : a + j].mean())
            for i, j in runs(~load[:, k]):  # swing, only when seen from lift-off to landing
                if i > 0 and j < b - a and (j - i) * DT >= 0.08:
                    out["swing"][k].append((j - i) * DT)
                    out["swing_knee"][k].append(knee[k][a + i : a + j].max())
                    out["clear"][k].append(max(float(tr["foot_low"][a + i : a + j, k].max()), 0.0))
        if len(events) > 1:
            out["td_s"] += (max(events)[0] - min(events)[0]) * DT
        last = None
        for i, k in sorted(events):
            if last is not None:
                out["td"] += 1
                if last[1] == k:
                    out["same"] += 1
                else:
                    h = vs[i] if np.linalg.norm(vs[i]) > 0.1 else to[i]
                    h = h / max(np.linalg.norm(h), 1e-6)
                    out["step_time"][k].append((i - last[0]) * DT)
                    if not slow[last[0] : i].any():
                        out["steady_step"][k].append((i - last[0]) * DT)
                    out["step_len"][k].append(float((tr["foot"][i, k, :2] - tr["foot"][i, 1 - k, :2]) @ h) / info.leg_len)
            last = (i, k)
    return out


def hang_angle(v):
    """Degrees between the shoulder-to-hand vectors v and straight down: 0 hanging, 90 held out."""
    return np.degrees(np.arccos(np.clip(-v[:, 2] / np.maximum(np.linalg.norm(v, axis=1), 1e-6), -1, 1)))


def pool_gait(raws: list[dict], info, trials: int | None = None) -> dict:
    """One set of numbers for many trials. Durations weight the averages; events are pooled and summarised by their median."""
    trials = len(raws) if trials is None else trials
    raws = [r for r in raws if r["seconds"] > 0]
    out = dict(trials_run=trials, trials_with_walking=len(raws), seconds=round(sum(r["seconds"] for r in raws), 1))
    if not raws:
        return out

    def wm(key, k=None):
        x = [v for r in raws for v in (r[key] if k is None else r[key][k])]
        return float(np.average([v[0] for v in x], weights=[v[1] for v in x])) if x else None

    ev = lambda key, k: [v for r in raws for v in r[key][k]]
    two = lambda f: [f(0), f(1)]

    def asym(p):
        """|left - right| over the mean size of the two: 0 = symmetric, 2 = one foot always lands behind the other or does not step."""
        if None in p or abs(p[0]) + abs(p[1]) < 1e-6:
            return None
        return abs(p[0] - p[1]) / ((abs(p[0]) + abs(p[1])) / 2)

    out.update(speed_mps=wm("ground"), speed_toward_player_mps=wm("toward"), heading_error_deg=wm("heading_err"),
               trunk_lean_deg=wm("lean"), torso_line_lean_deg=wm("torso_lean"), trunk_side_lean_deg=wm("side"), trunk_side_lean_size_deg=wm("side_size"),
               trunk_sway_side_amp_deg=wm("sway"), trunk_sway_fore_amp_deg=wm("fore"), pelvis_bob_amp_m=wm("bob"),
               trunk_sway_hz=main_frequency([x for r in raws for x in r["sway_spec"]]), head_pitch_deg=wm("head"),
               head_wobble_fore_deg=wm("wobble", 0), head_wobble_side_deg=wm("wobble", 1),
               arm_extension=two(lambda k: wm("arm", k)), arm_raise_deg=two(lambda k: wm("raise_", k)), elbow_flex_deg=two(lambda k: wm("elbow", k)),
               arm_raise_far_deg=two(lambda k: wm("raise_far", k)), elbow_flex_far_deg=two(lambda k: wm("elbow_far", k)), arm_swing_deg=two(lambda k: wm("arm_swing", k)),
               action_jitter_rms=float(np.sqrt(wm("da"))), policy_jitter_rms=float(np.sqrt(wm("draw"))), motor_saturated_fraction=wm("sat"))
    q = np.max([x for r in raws for x in r["qd_max"]], axis=0)
    i = int(q.argmax())
    out.update(joint_speed_p99_radps=wm("qd_top"), joint_speed_peak_radps=float(q[i]), joint_speed_peak_joint=info.actuators[i])
    if info.crawler:
        T = sum(r["seconds"] for r in raws)
        n = two(lambda k: sum(r["strokes"][k] for r in raws))
        out.update(arm_strokes_per_min=[60.0 * x / T for x in n], arm_loaded_fraction=two(lambda k: wm("hand_on", k)), arm_weight_share=two(lambda k: wm("hand_w", k)), trunk_dragged_weight_share=wm("trunk_w"))
        return out
    T = sum(r["td_s"] for r in raws)  # first to last landing of each stretch
    nst = [len(ev("step_time", k)) for k in range(2)]
    td, same = sum(r["td"] for r in raws), sum(r["same"] for r in raws)
    st, sl = two(lambda k: med(ev("step_time", k))), two(lambda k: med(ev("step_len", k)))
    ff = sum(r["feet_frames"] for r in raws)
    cv = [c for k in range(2) if (c := steady_cv([r["steady_step"][k] for r in raws])) is not None]

    def drag(k):
        n = sum(x[1] for x in ev("toe", k))
        return sum(x[0] for x in ev("toe", k)) / n if n >= 10 else None

    out.update(
        steps=nst, cadence_steps_per_min=60.0 * td / T if T > 0 else None, same_foot_twice_fraction=same / td if td else None,
        step_length_over_leg=None if None in sl else sum(sl) / 2, step_length_over_leg_lr=sl, step_length_asymmetry=asym(sl),
        step_time_s=st, step_time_asymmetry=asym(st), step_time_cv=float(np.mean(cv)) if cv else None, toe_drag_fraction=two(drag), swing_time_s=two(lambda k: med(ev("swing", k))), stance_time_s=two(lambda k: med(ev("stance", k))),
        peak_swing_knee_deg=two(lambda k: med(ev("swing_knee", k))), peak_stance_knee_deg=two(lambda k: med(ev("stance_knee", k))), mean_stance_knee_deg=two(lambda k: med(ev("stance_knee_mean", k))),
        foot_clearance_m=two(lambda k: med(ev("clear", k))), foot_slip_mps=two(lambda k: wm("slip", k)), foot_loaded_fraction=two(lambda k: wm("loaded", k)),
        double_support_fraction=sum(r["both"] for r in raws) / ff, flight_fraction=sum(r["none"] for r in raws) / ff)
    return out


# ------------------------------------------------------------------ rising
LETTER = "HAFKTN"  # hands, arms, feet, knees, trunk, head (N)


def support_sequence(tr, info, a, b, level=0.05, min_s=0.10) -> list[str]:
    """What carries weight, as a list of sets: HKF = hands, knees and feet. Changes shorter than min_s are ignored."""
    fz = tr["fz"][a:b] / info.weight
    cols = [fz[:, HAND].sum(1), fz[:, ARM], fz[:, FOOT].sum(1), fz[:, KNEE], fz[:, TRUNK], fz[:, HEAD]]
    n = int(round(min_s / DT))
    on = np.stack([debounce(c > level, n - 1, n - 1) for c in cols], 1)
    seq = []
    for i in range(b - a):
        s = "".join(LETTER[j] for j in range(6) if on[i, j]) or "-"
        if not seq or seq[-1][0] != s:
            seq.append([s, 1])
        else:
            seq[-1][1] += 1
    out = []
    for s, k in seq:
        if k >= n and (not out or out[-1] != s):
            out.append(s)
    return out


def rise(tr, info, a, b) -> dict:
    """One rise, from frame a (motors on, lying) to frame b (first frame of standing that lasted)."""
    fz = tr["fz"][a:b] * DT  # impulse, N s
    tot = max(float(fz.sum()), 1e-9)
    W = info.weight
    trunk = (tr["fz"][a:b, TRUNK] + tr["fz"][a:b, HEAD]) / W
    down = np.flatnonzero(trunk > 0.1)
    off = a + int(down[-1]) + 1 if len(down) else a  # trunk leaves the floor for good
    off = min(off, b - 1)
    lift = fz[off - a :]
    lt = max(float(lift.sum()), 1e-9)
    hz = smooth(tr["head"][a : b + 1, 2], 3)
    hv = np.gradient(hz, DT) if len(hz) > 2 else np.zeros(1)
    load = lambda c: tr["fz"][a:b, c].sum(1) / W if isinstance(c, list) else tr["fz"][a:b, c] / W
    first = {}
    for name, c in (("hands", HAND), ("knees", KNEE), ("feet", FOOT)):
        i = first_sustained(load(c) > 0.15, 0.08)
        first[name] = None if i is None else i * DT
    seq = support_sequence(tr, info, off, b)
    fours = max([(j - i) * DT for i, j in runs((load(HAND) > 0.05) & ((load(KNEE) > 0.05) | (load(FOOT) > 0.05)) & (trunk < 0.05))], default=0.0)
    return dict(time_s=(b - a) * DT, lift_time_s=(b - off) * DT, hand_share=float(fz[:, HAND].sum()) / tot, hand_share_l=float(fz[:, 0].sum()) / tot, hand_share_r=float(fz[:, 1].sum()) / tot,
                arm_share=float(fz[:, HAND + [ARM]].sum()) / tot, lift_hand_share=float(lift[:, HAND].sum()) / lt, lift_knee_share=float(lift[:, KNEE].sum()) / lt,
                hand_peak_bw=float(smooth(load(HAND), 5).max()), head_up_speed_mps=float(hv.max()), head_down_speed_mps=float(-hv.min()),
                joint_speed_peak_radps=float(np.abs(tr["qd"][a:b]).max()), action_jitter_rms=float(np.sqrt(np.mean(np.diff(tr["act"][a:b], axis=0) ** 2))) if b - a > 1 else 0.0,
                all_fours_s=fours, first_load=[k for k, v in sorted(first.items(), key=lambda kv: (kv[1] is None, kv[1] or 0)) if v is not None], sequence=seq)


def pool_rise(rs: list[dict], trials: int | None = None) -> dict:
    """The details are those of the rises that lasted. time_all_trials_s is the median over every trial run; one that did not rise counts as
    endless, so it is infinite when half of them or more did not."""
    trials = len(rs) if trials is None else trials
    out = dict(rises=len(rs), trials_run=trials, time_all_trials_s=float(np.median([r["time_s"] for r in rs] + [np.inf] * (trials - len(rs)))) if trials else None)
    if not rs:
        return out
    for k in ("time_s", "lift_time_s", "hand_share", "hand_share_l", "hand_share_r", "arm_share", "lift_hand_share", "lift_knee_share", "hand_peak_bw", "head_up_speed_mps", "head_down_speed_mps", "joint_speed_peak_radps", "action_jitter_rms", "all_fours_s"):
        x = [r[k] for r in rs]
        out[k] = dict(median=float(np.median(x)), p95=float(np.percentile(x, 95)), max=float(np.max(x)))
    count = lambda xs: dict(sorted({x: xs.count(x) for x in xs}.items(), key=lambda kv: -kv[1])[:6])
    out["first_load_order"] = count([" > ".join(r["first_load"]) for r in rs])
    out["supports_after_trunk_leaves_floor"] = count([" > ".join(r["sequence"][:8]) for r in rs])
    out["hands_used_after_trunk_leaves_floor"] = sum(any("H" in s for s in r["sequence"]) for r in rs)
    out["passed_through_all_fours"] = sum(r["all_fours_s"] >= 0.2 for r in rs)
    return out


# ------------------------------------------------------------------ effort
def effort(tr, info, mask) -> dict | None:
    """How hard the muscles work over the frames of mask, to set against a person (HUMAN).

    Power is what the joint motors put into the body: torque times speed, joint by joint, counting only the joints that push (positive power),
    added up and divided by body mass; each frame is the mean over its 20 ms. The floor force is the whole load on the floor, also a 20 ms
    mean, as a force plate would show it. The contact force is the largest between any two touching parts in a single physics step: a stiff
    contact can spike there for a few milliseconds, so it reads far higher and says more about hard knocks than about strength."""
    i = np.flatnonzero(mask)
    if len(i) < 5:
        return None
    qd = tr["qd_peak"][i]
    f, j = np.unravel_index(int(qd.argmax()), qd.shape)
    return dict(seconds=float(len(i) * DT), power_peak_wkg=float(tr["power"][i].max()), power_mean_wkg=float(tr["power"][i].mean()), power_above_15_fraction=float((tr["power"][i] > 15).mean()),
                joint_speed_peak_radps=float(qd[f, j]), joint=info.actuators[int(j)], contact_peak_N=float(tr["hit"][i].max()), floor_force_peak_bw=float(tr["fz"][i].sum(1).max() / info.weight))


def pool_effort(rs: list[dict | None]) -> dict | None:
    """Of the peaks, the median trial and the worst one; the mean power is weighted by time. The fastest joint is named for the worst trial."""
    rs = [r for r in rs if r]
    if not rs:
        return None
    top = max(rs, key=lambda r: r["joint_speed_peak_radps"])
    wm = lambda k: float(np.average([r[k] for r in rs], weights=[r["seconds"] for r in rs]))
    out = {k: dict(median=float(np.median([r[k] for r in rs])), max=max(r[k] for r in rs)) for k in ("power_peak_wkg", "joint_speed_peak_radps", "contact_peak_N", "floor_force_peak_bw")}
    return dict(trials=len(rs), power_mean_wkg=wm("power_mean_wkg"), power_above_15_fraction=wm("power_above_15_fraction"), fastest_joint=top["joint"], **out)


# ------------------------------------------------------------------ the approach: rhythm, reach and contact
def toward_player(tr):
    to = tr["player"] - tr["pelvis"][:, :2]
    return to / np.maximum(np.linalg.norm(to, axis=1, keepdims=True), 1e-6)


def approach(tr, info) -> dict | None:
    """One walk up to a player who stands still. The approach runs from the moment 0.3 m have been closed (turning round and
    setting off are not pauses) until the player is within contact radius + 0.3 m; only frames on its feet count.
    Speeds are net displacement over 0.3 s or 0.5 s, so that swaying on the spot reads as standing still."""
    n = len(tr["t"])
    if n < 50 or info.crawler:
        return None
    up = sustained(tr["standing"])
    near = tr["dist"] < info.contact_r + 0.3
    hit = np.flatnonzero(np.any(tr["pair"], axis=1))
    hit = int(hit[0]) if len(hit) else None
    end = min(int(near.argmax()) if near.any() else n, n if hit is None else hit)
    set_off = np.flatnonzero((tr["t"] > 1.0) & (tr["dist"] <= tr["dist"][0] - 0.3))
    a = int(set_off[0]) if len(set_off) else n
    on = np.zeros(n, bool)
    on[a:end] = up[a:end]
    out = dict(frames=0, paused=0, surge=None, contact=None, ended="hardly_walked", onset=None, reach_time=None, never_up=False, always_up=False, near=[[], []])
    vel = np.gradient(tr["com"][:, :2], DT, axis=0)
    to = toward_player(tr)
    arms = [k for k in range(2) if info.has_hand[k]]
    ang = {k: hang_angle(tr["hand"][:, k] - tr["shoulder"][:, k]) for k in arms}
    ext = {k: ((tr["hand"][:, k, :2] - tr["shoulder"][:, k, :2]) * to).sum(1) / info.arm_len[k] for k in arms}
    for k in arms:
        if (near & up).any():
            out["near"][k] = [(float(ext[k][near & up].mean()), int((near & up).sum()))]
    if on.sum() * DT < 1.5:
        return out
    v03, v05 = np.linalg.norm(smooth(vel, 15), axis=1)[on], np.linalg.norm(smooth(vel, 25), axis=1)[on]
    out.update(frames=int(on.sum()), paused=int((v03 < 0.3 * np.median(v03)).sum()), surge=float(np.percentile(v05, 95) / max(np.median(v05), 1e-6)))
    vto = (vel * to).sum(1)
    usual = float(np.median(smooth(vto, 15)[on]))
    if hit is None:
        if not (tr["dist"] < info.contact_r).any():
            out["ended"] = "never_got_there"
        elif usual > 0.05:
            out.update(contact=0.0, ended="stopped_short")  # it came within reach and never touched: braked to nothing
    elif not up[max(hit - 1, 0)]:
        out["ended"] = "off_its_feet"
    elif hit > 15 and usual > 0.05:
        out.update(contact=float((tr["com"][hit - 1, :2] - tr["com"][hit - 16, :2]) @ to[hit - 1]) / (15 * DT) / usual, ended="measured")
    # arms: the last time each goes past 45 degrees and stays there until contact (or until within reach, if it never touches)
    e = hit if hit is not None else end
    if e < n or hit is not None:
        best = None
        for k in arms:
            raised = debounce(ang[k][a:e] > 45, 2, 5)
            if e - a < 10 or not raised[-5:].any():
                continue
            i = [r for r in runs(raised)][-1][0]
            if best is None or i < best[0]:
                best = (i, k)
        if best is None:
            out.update(never_up=True, onset=0.0)
        else:
            i, k = a + best[0], best[1]
            out["onset"] = float(tr["dist"][i])
            if best[0] == 0:
                out["always_up"] = True
            else:
                final = float(ext[k][max(e - 5, i) : e].mean())
                there = np.flatnonzero(ext[k][i:e] >= 0.8 * final)
                if final > 0.1 and len(there):
                    out["reach_time"] = float(there[0] * DT)
    return out


def pool_approach(rs: list[dict | None], trials: int | None = None) -> dict:
    """pause_fraction pools frames; surge, contact and reach are medians over trials. Arms that never came up count as 0 m, arms held up
    all the way as the distance at which the approach began. contact_trials and reach_trials each add up to the number of trials run."""
    trials = len(rs) if trials is None else trials
    rs = [r for r in rs if r]
    ended = lambda k: sum(r["ended"] == k for r in rs)
    arms = dict(raised=sum(r["onset"] is not None and not (r["never_up"] or r["always_up"]) for r in rs), up_all_the_way=sum(r["always_up"] for r in rs), never_up=sum(r["never_up"] for r in rs))
    g = lambda k: [r[k] for r in rs if r[k] is not None]
    fr = sum(r["frames"] for r in rs)
    near = [[v for r in rs for v in r["near"][k]] for k in range(2)]
    return dict(pause_fraction=sum(r["paused"] for r in rs) / fr if fr else None, surge_ratio=med(g("surge")), contact_speed_ratio=med(g("contact")),
                contact_trials={k: ended(k) for k in ("measured", "stopped_short", "off_its_feet", "never_got_there")} | dict(not_measured=trials - sum(ended(k) for k in ("measured", "stopped_short", "off_its_feet", "never_got_there"))),
                reach_onset_m=med(g("onset")), reach_trials=arms | dict(not_measured=trials - sum(arms.values())),
                reach_time_s=med(g("reach_time")), arm_extension_near=[float(np.average([v[0] for v in x], weights=[v[1] for v in x])) if x else None for x in near])


# ------------------------------------------------------------------ turning: does the head go first?
def head_turn(tr, info, i, sign) -> dict | None:
    """Frame i: the player starts to run sideways (sign +1 = to the zombie's left). Time at which the head and the pelvis have each made
    half of their own turn; the lead is the difference. None if either did not turn at least half as far as the player's bearing moved, or
    swung back and forth over its halfway mark for more than 0.3 s: then the moment is chance (a body that twists with every step)."""
    n = len(tr["t"])
    if i < 25 or n - i < 100 or not tr["standing"][i - 25 :].all():
        return None
    yaw = lambda v: smooth(np.degrees(np.unwrap(np.arctan2(v[:, 1], v[:, 0]))), 25)  # over half a second, which takes out most of the twist of each step
    b = yaw(tr["player"] - tr["pelvis"][:, :2])
    move = lambda x: float(x[-25:].mean() - x[i - 25 : i].mean())
    turn = move(b)
    if turn * sign < 20:
        return None
    half = []
    for x in (yaw(tr["head_x"]), yaw(tr["pel_x"])):
        d = move(x)
        if d * sign < 0.5 * abs(turn):
            return None
        past = (x[i:] - x[i - 25 : i].mean()) / d >= 0.5
        first, last = int(np.argmax(past)), len(past) - int(np.argmin(past[::-1]))  # past the mark, and past it for good
        if (last - first) * DT > 0.3:
            return None
        half.append(first * DT)
    return dict(lead=half[1] - half[0], head_half_s=half[0], pelvis_half_s=half[1], bearing_deg=abs(turn))


def pool_head_turn(rs: list[dict | None], trials: int) -> dict:
    """The lead is given only if it can be trusted: at least five usable turns and half of all trials, whose middle half agrees within 0.5 s."""
    x = [r["lead"] for r in rs if r]
    iqr = float(np.subtract(*np.percentile(x, [75, 25]))) if x else None
    ok = len(x) >= max(5, trials / 2) and iqr <= 0.5
    why = None if ok else f"{len(x)} of {trials} trials had a clean turn of both head and pelvis, and it takes half of them and at least 5" if len(x) < max(5, trials / 2) else f"the trials disagree: middle half spreads over {iqr:.2f} s"
    return dict(trials=trials, usable=len(x), head_lead_s=float(np.median(x)) if ok else None, middle_half_spread_s=iqr, not_measured_because=why,
                head_half_turn_s=med([r["head_half_s"] for r in rs if r]), pelvis_half_turn_s=med([r["pelvis_half_s"] for r in rs if r]), bearing_change_deg=med([r["bearing_deg"] for r in rs if r]))


# ------------------------------------------------------------------ falling
def fall(tr, info, hit, limit=5.0) -> dict:
    """From the frame of first contact to the first frame with 5% of body weight on pelvis, belly, chest or back (thighs do not count), and
    whether a hand carried 5% before that. For hits that felled it. Both None if the trunk did not come down within `limit` seconds: it can end up on head, arms and feet."""
    x = np.flatnonzero(tr["part"][hit : hit + int(limit / DT), [PELVIS, CHEST]].sum(1) > 0.05 * info.weight)
    if not len(x):
        return dict(stagger_s=None, braced=None)
    return dict(stagger_s=float(x[0] * DT), braced=bool((tr["fz"][hit : hit + int(x[0]), HAND] > 0.05 * info.weight).any()))


def pool_fall(rs: list[dict]) -> dict:
    n = len(rs)
    rs = [r for r in rs if r["stagger_s"] is not None]
    return dict(falls=n, trunk_came_down=len(rs), stagger_s=med([r["stagger_s"] for r in rs]), braced_with_hand_fraction=float(np.mean([r["braced"] for r in rs])) if rs else None)


# ------------------------------------------------------------------ crawling
CRAWL = dict(  # what the verdict rests on
    face_down=0.5,      # the chest counts as facing the floor within 60 degrees of straight down (sine)
    upright_deg=45.0,   # the spine rises more steeply than this: sitting or standing on the stump
    load=0.05,          # body weights: "carrying load"
    touch=0.02,         # body weights: an arm that is on the floor at all
    air=0.02,           # less than this on the floor in all: airborne
    stroke=0.10,        # arm lengths swept with the hand planted before it counts as a pull
    bounce_m=0.02,      # smallest rise of the pelvis that counts as a bounce
    drags=dict(belly_down=0.80, belly_loaded=0.80, air_or_stump=0.05, turned=0.05, pitch_deg=30.0, bounce_m=0.06, pulls_per_min=10.0, stroke=0.25, head_first=0.80, speed_mps=0.05, trials=0.80),
    hops=dict(air_or_stump=0.30, belly_never=0.25, off_belly=0.50, belly_loaded=0.50, bounce_m=0.06, bounce_hz=0.5),
)


def crawl(tr, info, mask=None, min_s=1.0) -> dict:
    """Raw counts of one trial for a body without legs.

    Belly down: chest within 60 degrees of facing the floor, and the middle of the spine (between pelvis and neck) lower than two trunk radii.
    What it rests on, exactly one of five in every frame:
      belly    floor force on the chest body (belly and chest) while the chest faces down, or on the front of the hips. With the trunk
               propped on the arms only the hips touch; how often the belly or chest itself does is given apart ("belly_itself")
      stump    spine steeper than 45 degrees, weight on the pelvis, none on belly or chest
      air      next to no floor force at all
      held_up  on hands, arms or head, the trunk clear of the floor
      turned   the trunk carries weight, but on its side or back
    Every load on an arm is what its forearm and hand together put on the floor, as arm_load in zfast/zenv.c: people crawl on a planted forearm.
    A pull: the hand, or forearm, is on the floor and sweeps back past the shoulder by at least 0.1 arm lengths while the body moves
    forward by at least a third of that. Sweeps that move nothing are counted apart, and so are taps: the hand is put down for 0.06 s or
    more without a pull or a sweep. In the usual stroke a tap counts as a stroke of no length. A reach: a free hand going forward, no pull
    going on. Head first: the share of the way covered with the head end within 60 degrees of the way it moves.
    Left out are the first second and the time within reach of the player; what it rests on during the latter is counted under "near"."""
    C, W = CRAWL, info.weight
    mask = walking_mask(tr, info) if mask is None else mask
    out = {k: 0 for k in ("frames", "belly_down", "belly", "belly_itself", "air", "stump", "held_up", "turned", "head_down", "bounces", "empty_sweeps", "alternate", "pairs", "together", "pull_frames", "reach_frames")}
    out.update(start=[[], []], end=[[], []], elbow=[[], []], elbow_planted=[[], []], reach_t=[[], []], fall_t=[0, 0], rise_t=[0, 0], arm_down=0, roll=[], swing=[], nod=[], facing=[])
    out.update(pitch=[], height=[], bob=[], head=[], pulls=[0, 0], taps=[0, 0], stroke=[[], []], slip=[[0.0, 0.0], [0.0, 0.0]], pull_way=0.0, reach_way=0.0, way=0.0, path=0.0, head_first=0.0, cycles=[], near=None)
    part, fz = tr["part"] / W, tr["fz"] / W
    line = tr["neck"] - tr["pelvis"]
    pitch = np.degrees(np.arctan2(line[:, 2], np.linalg.norm(line[:, :2], axis=1)))
    down = tr["chest_x"][:, 2] < -C["face_down"]
    itself = part[:, CHEST] * (tr["chest_x"][:, 2] < 0)
    belly = itself + part[:, PELVIS] * ((tr["pel_x"][:, 2] < -C["face_down"]) & (pitch <= C["upright_deg"])) > C["load"]
    trunk = part[:, PELVIS] + part[:, CHEST]
    air = fz.sum(1) < C["air"]
    stump = ~air & (pitch > C["upright_deg"]) & (part[:, PELVIS] > C["load"]) & (part[:, CHEST] <= C["load"])
    held = ~air & ~stump & (trunk <= C["load"])
    rests = dict(belly=belly, air=air, stump=stump, held_up=held, turned=~(belly | air | stump | held))
    flags = dict(belly_down=down & (tr["pelvis"][:, 2] + 0.5 * line[:, 2] < 2 * info.trunk_r), belly_itself=itself > C["load"], head_down=fz[:, HEAD] > C["load"], **rests)
    to = toward_player(tr)
    vto = (np.diff(tr["pelvis"][:, :2], axis=0, prepend=tr["pelvis"][:1, :2]) / DT * to).sum(1)  # over the same 20 ms as the forces
    way = np.cumsum(vto) * DT
    going = smooth(np.gradient(tr["pelvis"][:, :2], DT, axis=0), 25) if len(vto) > 2 else np.zeros((len(vto), 2))
    ahead_ = (going * line[:, :2]).sum(1) > 0.5 * np.linalg.norm(going, axis=1) * np.linalg.norm(line[:, :2], axis=1)
    going = np.linalg.norm(going, axis=1) * DT
    side_axis = cross(tr["chest_z"], tr["chest_x"])  # points to its left
    roll = np.degrees(np.arcsin(np.clip(side_axis[:, 2] / np.maximum(np.linalg.norm(side_axis, axis=1), 1e-9), -1, 1)))
    heading = np.degrees(np.arctan2(to[:, 0] * line[:, 1] - to[:, 1] * line[:, 0], (to * line[:, :2]).sum(1)))  # of the spine, against the way to the player
    nod = head_on_chest(tr)[0]
    touch = (part[:, [L_ARM, R_ARM]] > C["touch"]).any(1)
    seen = np.zeros(len(vto), bool)
    for a, b in runs(mask):
        seen[a:b] = (b - a) * DT >= min_s
    rest = ~seen & (tr["t"] > 1.0)
    out["near"] = dict(frames=int(rest.sum()), **{k: int(f[rest].sum()) for k, f in rests.items()})
    for a, b in runs(seen):
        s = slice(a, b)
        out["frames"] += b - a
        out["way"] += float(way[b - 1] - way[a])
        out["path"] += float(going[s].sum()); out["head_first"] += float(going[s][ahead_[s]].sum())
        for k, f in flags.items():
            out[k] += int(f[s].sum())
        z = tr["pelvis"][s, 2]
        out["pitch"].append(pitch[s]); out["head"].append(tr["head"][s, 2]); out["height"].append(z)
        out["bob"].append((2 * spread(z - smooth(z, 101)), b - a))
        out["arm_down"] += int(touch[s].sum())
        out["roll"].append((spread(roll[s]), b - a)); out["swing"].append((spread(np.degrees(np.unwrap(np.radians(heading[s])))), b - a)); out["nod"].append((nod[s].mean(), b - a)); out["facing"].append((np.abs(heading[s]).mean(), b - a))
        tp = turning_points(smooth(z, 3), C["bounce_m"])
        out["bounces"] += sum(z[j] > z[i] for i, j in zip(tp, tp[1:]))
        pulls, reaching = [], np.zeros(b - a, bool)
        for k in range(2):
            if not info.has_hand[k]:
                continue
            on = debounce(part[s, L_ARM + k] > C["load"], 1, 3)
            ahead = smooth(((tr["hand"][s, k, :2] - tr["shoulder"][s, k, :2]) * to[s]).sum(1) / info.arm_len[k], 3)
            reaching |= ~on & (np.gradient(ahead, DT) > 0.2)
            h = part[s, L_ARM + k] > C["load"]
            if info.elbow_act[k] is not None:
                bend = np.degrees(tr["q"][s, info.elbow_act[k]])
                out["elbow"][k].append(bend); out["elbow_planted"][k].append(bend[on])
            out["slip"][k][0] += float(tr["hand_slip_num"][s, k][h].sum()); out["slip"][k][1] += float(tr["hand_slip_den"][s, k][h].sum())
            tp = turning_points(ahead, C["stroke"])
            for i, j in zip(tp, tp[1:]):  # reaching forward and drawing back, on the floor or not, as seen in the footage
                out["rise_t" if ahead[j] > ahead[i] else "fall_t"][k] += j - i
                if ahead[j] > ahead[i]:
                    out["reach_t"][k].append((j - i) * DT)
            idle = on.copy()  # floor time that belongs to no sweep
            for i, j in zip(tp, tp[1:]):
                f = i + np.flatnonzero(on[i : j + 1])
                if ahead[j] > ahead[i] or len(f) < 3:
                    continue
                p, q = int(f[0]), int(f[-1])
                sweep = float(ahead[p] - ahead[q])
                if sweep < C["stroke"] or len(f) < 0.6 * (q - p + 1):
                    continue
                for x, y in runs(on):
                    if x <= q and y > p:
                        idle[x:y] = False
                if way[a + q] - way[a + p] >= sweep * info.arm_len[k] / 3:
                    pulls.append((p, q, k, sweep))
                    out["pulls"][k] += 1
                    out["stroke"][k].append(sweep)
                    out["start"][k].append(float(ahead[p])); out["end"][k].append(float(ahead[q]))
                else:
                    out["empty_sweeps"] += 1
            out["taps"][k] += sum(y - x >= 3 for x, y in runs(idle))
        pulls.sort()
        both = [any(x[2] != y[2] and min(x[1], y[1]) - max(x[0], y[0]) > 0.5 * min(x[1] - x[0], y[1] - y[0]) for y in pulls) for x in pulls]
        out["together"] += sum(both)
        for i, (x, y) in enumerate(zip(pulls, pulls[1:])):
            if (y[0] - x[0]) * DT < 4:
                out["pairs"] += 1
                out["alternate"] += x[2] != y[2] and not both[i] and not both[i + 1]
        pulling = np.zeros(b - a, bool)
        for p, q, *_ in pulls:
            pulling[p : q + 1] = True
        reaching &= ~pulling
        out["pull_frames"] += int(pulling.sum()); out["reach_frames"] += int(reaching.sum())
        out["pull_way"] += float(vto[s][pulling].sum() * DT); out["reach_way"] += float(vto[s][reaching].sum() * DT)
        for k in range(2):  # whole cycles, for the contact sheet: from one pull of a hand to its next
            own = [x for x in pulls if x[2] == k]
            out["cycles"] += [(a + x[0], a + y[0], k) for x, y in zip(own, own[1:])]
    return out


def pool_crawl(raws: list[dict | None], trials: int | None = None) -> dict:
    """The crawl report over all trials run. Trials that gave nothing to measure are counted, and none may be missing from a good verdict."""
    trials = len(raws) if trials is None else trials
    raws = [r for r in raws if r and r["frames"]]
    if not raws:
        return dict(trials=0, trials_run=trials, seconds=0.0, verdict="NOT MEASURED", why=["no second of crawling to look at"])
    n = sum(r["frames"] for r in raws)
    T = n * DT
    tot = lambda k: sum(r[k] for r in raws)
    share = lambda k: tot(k) / n
    cat = lambda k: np.concatenate([x for r in raws for x in r[k]])
    rng = lambda x: [float(v) for v in (np.mean(x), *np.percentile(x, [5, 95]))]
    pulls, taps = [[sum(r[key][k] for r in raws) for k in range(2)] for key in ("pulls", "taps")]
    np_ = sum(pulls)
    slip = [[sum(r["slip"][k][j] for r in raws) for j in range(2)] for k in range(2)]
    way = lambda k: tot(f"{k}_way") / (tot(f"{k}_frames") * DT) if tot(f"{k}_frames") >= 10 else None
    alt, tog = tot("alternate") / tot("pairs") if tot("pairs") else None, tot("together") / np_ if np_ else None
    pattern = ("no pulls" if np_ < 3 else "mostly the left hand" if pulls[1] < 0.2 * np_ else "mostly the right hand" if pulls[0] < 0.2 * np_
               else "both hands together" if tog >= 0.5 else "hands alternate" if alt is not None and alt >= 0.7 else "irregular")
    strokes = [[v for r in raws for v in r["stroke"][k]] for k in range(2)]
    busy = int(pulls[1] > pulls[0])  # the hand that does most of the pulling; the other may be dead weight
    wm = lambda k: float(np.average([v[0] for r in raws for v in r[k]], weights=[v[1] for r in raws for v in r[k]]))
    ends = lambda key, q: [None if not (x := [v for r in raws for v in r[key][k]]) or not sum(map(len, x)) else [float(v) for v in np.percentile(np.concatenate(x), q)] for k in range(2)]
    mids = lambda key: [med([v for r in raws for v in r[key][k]]) for k in range(2)]
    fall_t, rise_t = [[sum(r[key][k] for r in raws) for k in range(2)] for key in ("fall_t", "rise_t")]
    near = {k: sum(r["near"][k] for r in raws) for k in ("frames", "belly", "air", "stump", "held_up", "turned")}
    out = dict(trials=len(raws), trials_run=trials, seconds=round(T, 1), belly_down_fraction=share("belly_down"), belly_loaded_fraction=share("belly"), belly_itself_loaded_fraction=share("belly_itself"),
               airborne_or_on_stump_fraction=share("air") + share("stump"), airborne_fraction=share("air"), on_stump_fraction=share("stump"), held_up_on_hands_fraction=share("held_up"), on_side_or_back_fraction=share("turned"), head_on_floor_fraction=share("head_down"),
               pelvis_bounce_peak_to_peak_m=float(np.average([v[0] for r in raws for v in r["bob"]], weights=[v[1] for r in raws for v in r["bob"]])), pelvis_bounces_per_s=tot("bounces") / T,
               trunk_pitch_deg=dict(zip(("mean", "p5", "p95"), rng(cat("pitch")))), head_height_m=dict(zip(("mean", "p5", "p95"), rng(cat("head")))), pelvis_height_m=dict(zip(("mean", "p5", "p95"), rng(cat("height")))),
               pulls_per_min=[60 * p / T for p in pulls], taps_per_min=[60 * p / T for p in taps], empty_sweeps_per_min=60 * tot("empty_sweeps") / T, pull_pattern=pattern, alternating_fraction=alt, together_fraction=tog,
               stroke_over_arm=[med(x) for x in strokes], usual_stroke_over_arm=med(strokes[busy] + [0.0] * taps[busy]), hand_slip_mps=[s[0] / s[1] if s[1] > 0 else None for s in slip],
               speed_toward_player_mps=tot("way") / T, head_first_fraction=tot("head_first") / tot("path") if tot("path") > 0 else 0.0, speed_during_pull_mps=way("pull"), speed_during_reach_mps=way("reach"), pulling_fraction=share("pull_frames"),
               hand_start_ahead=mids("start"), hand_end_ahead=mids("end"), elbow_deg=ends("elbow", [5, 95]), elbow_planted_deg=[None if x is None else x[0] for x in ends("elbow_planted", [50])], arm_down_fraction=share("arm_down"),
               reach_time_s=mids("reach_t"), pull_share=[f / (f + g) if f and g else None for f, g in zip(fall_t, rise_t)], roll_deg=wm("roll"), trunk_swing_deg=wm("swing"), head_pitch_deg=wm("nod"), spine_off_player_deg=wm("facing"),
               near_player=dict(seconds=round(near["frames"] * DT, 1), **{k: near[k] / near["frames"] if near["frames"] else None for k in ("belly", "air", "stump", "held_up", "turned")}))
    out["verdict"], out["why"] = crawl_verdict(out)
    if len(raws) > 1 or trials > 1:  # averages can hide a few bad trials
        each = [pool_crawl([r])["verdict"] for r in raws] + ["NOT MEASURED"] * (trials - len(raws))
        out["by_trial"] = {v: each.count(v) for v in sorted(set(each), key=each.count, reverse=True)}
        good, hop = each.count("DRAGS ON ITS BELLY"), each.count("HOPS")
        if out["verdict"] == "DRAGS ON ITS BELLY" and (hop or len(raws) < trials or good < CRAWL["drags"]["trials"] * trials):
            out["verdict"], out["why"] = "MIXED", [f"it drags on its belly in {good} of {trials} trials, hops in {hop}" + (f", and {trials - len(raws)} gave nothing to measure" if len(raws) < trials else "")]
    return out


def crawl_verdict(c) -> tuple[str, list[str]]:
    """HOPS if it is off its belly in one of three ways; DRAGS ON ITS BELLY if every test holds; otherwise MIXED. Also why."""
    D, H = CRAWL["drags"], CRAWL["hops"]
    a, l, b, hz, turned = c["airborne_or_on_stump_fraction"], c["belly_loaded_fraction"], c["pelvis_bounce_peak_to_peak_m"], c["pelvis_bounces_per_s"], c["on_side_or_back_fraction"]
    if a >= H["air_or_stump"]:
        return "HOPS", [f"airborne or on its stump {a:.0%} of the time"]
    if l <= H["belly_never"] and a + c["held_up_on_hands_fraction"] >= H["off_belly"]:
        return "HOPS", [f"it travels on hands and stump: belly or hips loaded only {l:.0%} of the time, chest to the floor {c['belly_down_fraction']:.0%}"]
    if l <= H["belly_loaded"] and b >= H["bounce_m"] and hz >= H["bounce_hz"]:
        return "HOPS", [f"belly or hips loaded only {l:.0%} of the time, pelvis bouncing {b * 100:.0f} cm at {hz:.1f} per second"]
    bad = []
    if turned > D["turned"]:
        bad.append(f"on its side or back {turned:.0%} of the time")
    if c["belly_down_fraction"] < D["belly_down"]:
        bad.append(f"belly down only {c['belly_down_fraction']:.1%} of the time")
    if l < D["belly_loaded"]:
        bad.append(f"belly or hips loaded only {l:.1%} of the time")
    if a > D["air_or_stump"]:
        bad.append(f"airborne or on its stump {a:.1%} of the time")
    if c["trunk_pitch_deg"]["mean"] > D["pitch_deg"]:
        bad.append(f"propped up: the spine rises at {c['trunk_pitch_deg']['mean']:.0f} degrees")
    if b > D["bounce_m"]:
        bad.append(f"pelvis bounces {b * 100:.1f} cm")
    if sum(c["pulls_per_min"]) < D["pulls_per_min"]:
        bad.append(f"hardly pulls: {sum(c['pulls_per_min']):.0f} pulls a minute")
    elif c["usual_stroke_over_arm"] < D["stroke"]:
        bad.append(f"patters instead of pulling: the usual stroke is {c['usual_stroke_over_arm']:.3f} of an arm length, taps included")
    if c["head_first_fraction"] < D["head_first"]:
        bad.append(f"goes head first for only {c['head_first_fraction']:.0%} of the way")
    if c["speed_toward_player_mps"] < D["speed_mps"]:
        bad.append(f"gets nowhere: {c['speed_toward_player_mps']:.2f} m/s toward the player")
    return ("MIXED", bad) if bad else ("DRAGS ON ITS BELLY", [])


def crawl_rules() -> str:
    D, H = CRAWL["drags"], CRAWL["hops"]
    return (f"DRAGS ON ITS BELLY needs belly down, and belly or front of the hips loaded, at least {D['belly_down']:.0%} of the time each, on its side or back at most {D['turned']:.0%}, airborne or on the stump at most {D['air_or_stump']:.0%}, the spine rising at {D['pitch_deg']:.0f} degrees or less, "
            f"pelvis bounce at most {D['bounce_m'] * 100:.0f} cm, at least {D['pulls_per_min']:.0f} pulls a minute with a usual stroke (taps count as none) of {D['stroke']:g} arm lengths or more, head first for {D['head_first']:.0%} of the way, and {D['speed_mps']:g} m/s toward the player; "
            f"over several trials also in {D['trials']:.0%} of them one by one, with none that hops or gave nothing to measure. HOPS is airborne or on the stump at least {H['air_or_stump']:.0%}, or belly and hips loaded at most {H['belly_never']:.0%} while in the air or on hands or stump at least {H['off_belly']:.0%}, or loaded at most {H['belly_loaded']:.0%} "
            f"with bounces of {H['bounce_m'] * 100:.0f} cm at {H['bounce_hz']:g} per second or more; anything else is MIXED")


# ------------------------------------------------------------------ film score
ARM_ROWS, LEG_ROWS = ("arm_raise_far", "elbow", "arm_extension_near", "arm_swing"), ("swing_time_s", "swing_knee", "stance_knee", "foot_clearance", "toe_drag", "foot_slip")


def film_values(walk=None, rising=None, falling=None, turning=None) -> dict:
    """Our numbers under the ids of docs/film_motion_targets.json: a number, [left, right], or None if not measured.
    How it rises and falls is taken only from at least three cases that are at least half of all: one lucky rise says little."""
    w, r, f, t = walk or {}, rising or {}, falling or {}, turning or {}
    if r.get("rises", 0) < max(3, r.get("trials_run", 0) / 2):
        r = dict(time_all_trials_s=r.get("time_all_trials_s"))
    if f.get("trunk_came_down", 0) < max(3, f.get("falls", 0) / 2):
        f = {}
    mid = lambda k: (r.get(k) or {}).get("median")
    lr = w.get("step_length_over_leg_lr") or [None, None]
    arm = w.get("arm_raise_far_deg") or [None, None]
    return dict(speed_mps=w.get("speed_mps"), cadence=w.get("cadence_steps_per_min"), step_length_over_leg=w.get("step_length_over_leg"), step_length_each=None if None in lr else min(lr),
                step_time_asymmetry=w.get("step_time_asymmetry"), step_length_asymmetry=w.get("step_length_asymmetry"), step_time_cv=w.get("step_time_cv"), swing_time_s=w.get("swing_time_s"),
                double_support=w.get("double_support_fraction"), swing_knee=w.get("peak_swing_knee_deg"), stance_knee=w.get("mean_stance_knee_deg"), foot_clearance=w.get("foot_clearance_m"), toe_drag=w.get("toe_drag_fraction"),
                foot_slip=w.get("foot_slip_mps"), head_wobble_fore=w.get("head_wobble_fore_deg"), head_wobble_side=w.get("head_wobble_side_deg"), lean=w.get("torso_line_lean_deg"), sway_side=w.get("trunk_sway_side_amp_deg"), sway_fore=w.get("trunk_sway_fore_amp_deg"), sway_hz=w.get("trunk_sway_hz"),
                side_lean=w.get("trunk_side_lean_size_deg"), heading_error=w.get("heading_error_deg"), head_pitch=w.get("head_pitch_deg"), head_lead=t.get("head_lead_s"), arm_raise_far=w.get("arm_raise_far_deg"),
                arm_difference=None if None in arm else abs(arm[0] - arm[1]), elbow=w.get("elbow_flex_far_deg"), arm_swing=w.get("arm_swing_deg"), reach_onset=w.get("reach_onset_m"), reach_time=w.get("reach_time_s"),
                arm_extension_near=w.get("arm_extension_near"), pause_fraction=w.get("pause_fraction"), surge_ratio=w.get("surge_ratio"), contact_speed=w.get("contact_speed_ratio"),
                stagger=f.get("stagger_s"), fall_brace=f.get("braced_with_hand_fraction"), rise_time=r.get("time_all_trials_s"), rise_head_speed=mid("head_up_speed_mps"), rise_hand_share=mid("lift_hand_share"),
                rise_knee_share=mid("lift_knee_share"), rise_all_fours=mid("all_fours_s"))


def range_score(v, lo, hi, tol=None):
    """1 inside the range; outside, a bell curve on the distance to the nearer edge."""
    d = max(lo - v, v - hi, 0.0)
    return float(np.exp(-((d / (tol or max((hi - lo) / 2, 0.1 * max(abs(lo), abs(hi))))) ** 2)))


def film_score(values, metrics, style, size=1.0, limbs=(1, 1, 1, 1), neck=1.0) -> dict:
    """Weighted mean over the measures that were taken, by the rule in docs/film_motion_targets.json. Values are first scaled to the study's
    0.92 m leg (size = leg length / 0.92): speeds, step rates and lengths, by unit. In a weak/strong target the weaker limb is the one with
    the lower strength setting; with equal settings it is whichever side fits better, one choice for the arms and one for the legs.
    With two sides the worse one counts. An 'or' range counts as well as the first. A neck weaker than LOOSE_NECK is held to the ranges
    for loose necks where there are any. "ranges" says what each measure was compared with."""
    scale = {"m/s": size**-0.5, "steps/min": size**0.5, "Hz": size**0.5, "m": 1 / size}
    weak = lambda a, b: [0] if a < b - 0.05 else [1] if b < a - 0.05 else [0, 1]
    best = None
    for arm in weak(limbs[0], limbs[1]):
        for leg in weak(limbs[2], limbs[3]):
            rows, ranges = {}, {}
            for m in metrics:
                t, v = m["targets"].get(style), values.get(m["id"])
                if neck < LOOSE_NECK:
                    t = m.get("targets_loose_neck", {}).get(style) or t
                if t is None or v is None:
                    continue
                other = (m.get("or") or {}).get(style)
                k = scale.get(m["unit"], 1.0)
                pair = v if isinstance(v, (list, tuple)) else None
                if isinstance(t, dict):
                    if pair is None:
                        continue
                    w = arm if m["id"] in ARM_ROWS else leg
                    s = [range_score(pair[j] * k, *t["weak" if j == w else "strong"], m.get("tolerance")) for j in range(2) if pair[j] is not None]
                else:
                    s = [max(range_score(x * k, *r, m.get("tolerance")) for r in (t, other) if r) for x in (pair or [v]) if x is not None]
                if s:
                    rows[m["id"]], ranges[m["id"]] = min(s), [t, other] if other else t
            wt = sum(m["weight"] for m in metrics if m["id"] in rows)
            total = sum(m["weight"] * rows[m["id"]] for m in metrics if m["id"] in rows) / wt if wt else None
            if best is None or total is not None and total > best["score"]:
                best = dict(score=total, rows=rows, ranges=ranges, measured=len(rows), of=len(metrics), weight_measured=wt / sum(m["weight"] for m in metrics))
    return best


def crawl_values(c) -> dict:
    """The crawl report under the ids of docs/film_crawl_targets.json: a number, or one per arm."""
    if not c or not c.get("seconds"):
        return {}
    return dict(pulls_per_min=c["pulls_per_min"], alternating_fraction=c["alternating_fraction"], stroke_over_arm=c["stroke_over_arm"], hand_start_ahead=c["hand_start_ahead"], hand_end_ahead=c["hand_end_ahead"], elbow=c["elbow_deg"],
                forearm_down=c["arm_down_fraction"], reach_time=c["reach_time_s"], pull_share=c["pull_share"], trunk_pitch_deg=c["trunk_pitch_deg"]["mean"], roll=c["roll_deg"], trunk_swing=c["trunk_swing_deg"],
                head_height_m=c["head_height_m"]["mean"], belly_down_fraction=c["belly_down_fraction"], speed_toward_player_mps=c["speed_toward_player_mps"], head_pitch=c["head_pitch_deg"])


def crawl_score(values, metrics, arm_len=0.44, limbs=(1, 1), style="legless_crawler") -> dict:
    """As film_score, for a body on its belly. An arm set below 0.3 of its strength is left out of the measures taken arm by arm; a working arm
    that never pulled gets no points for its pulls. Speeds are scaled to the 0.44 m arm the range was worked out for."""
    use = [k for k in range(2) if limbs[k] >= 0.3]
    rows, ranges = {}, {}
    for m in metrics:
        t, v = m["targets"].get(style), values.get(m["id"])
        if t is None or not values:
            continue
        if isinstance(v, (list, tuple)):
            v = [v[k] for k in use]
            s = [0.0 if x is None else min(range_score(y, *t, m.get("tolerance")) for y in (x if isinstance(x, (list, tuple)) else [x])) for x in v]
        elif v is None:
            s = [0.0]  # no two pulls in a row: nothing takes turns
        else:
            s = [range_score(v * (0.44 / arm_len if m["unit"] == "m/s" else 1), *t, m.get("tolerance"))]
        if s:
            rows[m["id"]], ranges[m["id"]] = min(s), t
    wt = sum(m["weight"] for m in metrics if m["id"] in rows)
    return dict(score=sum(m["weight"] * rows[m["id"]] for m in metrics if m["id"] in rows) / wt if wt else None, rows=rows, ranges=ranges, measured=len(rows), of=len(metrics))


# ------------------------------------------------------------------ self-check
def film_selfcheck(I, show):
    """The approach, turning, falls and the score, on made-up traces whose answers follow from how they are made."""
    # uneven steps: 0.5 s give or take 0.1, in trials of different mean pace, which must not count
    show("step-time irregularity", steady_cv([[0.4, 0.6] * 20, [0.8, 1.0] * 20]), 0.1 * np.sqrt(40 / 39) / 0.7, 1e-9)

    # approach from 6 m: 0.8 m/s, a surge at 1.3 m/s, two pauses of 0.9 s at 0.05 m/s, and 1.0 m/s over the last half second. The left arm
    # hangs at 20 degrees until 1.4 m, then goes to 60 while its hand moves out from half to full length over 0.6 s. The right arm hangs.
    n = 900
    v = np.full(n, 0.8)
    v[100:145] = v[230:275] = 0.05
    v[150:200] = 1.3
    x = np.cumsum(v) * DT
    gap = 1.0  # distance of first contact
    hit = int(np.argmax(6 - x <= gap))
    v[hit - 25 : hit] = 1.0
    x = np.cumsum(v) * DT
    hit = int(np.argmax(6 - x <= gap))
    x[hit:] = x[hit]
    com = np.stack([x, 0 * x, 0 * x + 0.9], 1)
    on = int(np.argmax(6 - x <= 1.4))
    ang, r = np.where(np.arange(n) < on, 20.0, 60.0), np.clip(0.5 + 0.5 * (np.arange(n) - on) * DT / 0.6, 0.5, 1.0)
    L = I.arm_len[0]
    hand = np.zeros((n, 2, 3))
    hand[:, 0, 0], hand[:, 0, 2], hand[:, 1, 2] = L * r * np.sin(np.radians(ang)), -L * r * np.cos(np.radians(ang)), -L
    pair = np.zeros((n, 3))
    pair[hit:, 0] = -50.0
    tr = dict(t=(np.arange(n) + 1) * DT, com=com, pelvis=com, player=np.tile([6.0, 0.0], (n, 1)), dist=6 - x, standing=np.ones(n, bool), pair=pair, hand=hand, shoulder=np.zeros((n, 2, 3)))
    g = pool_approach([approach(tr, I)])
    a = max(int(np.argmax(x >= x[0] + 0.3)), 50)
    end = int(np.argmax(6 - x < I.contact_r + 0.3))
    lost = 2 * 0.3 * ((0.8 - 0.24) / 0.75 - 0.5)  # a 0.3 s mean crosses 30% of 0.8 m/s this much inside the ends of a pause
    show("time nearly stopped", g["pause_fraction"], 2 * (0.9 - lost) / ((end - a) * DT), 0.012)
    show("surge", g["surge_ratio"], 1.3 / 0.8, 0.02)
    show("speed kept at contact", g["contact_speed_ratio"], 1.0 / 0.8, 0.02)
    show("arms come up at, m", g["reach_onset_m"], 1.4, 0.03)
    show("time to raise the arm, s", g["reach_time_s"], (0.8 * min((hit - on) * DT / 0.6 * 0.5 + 0.5, 1.0) - 0.5) / 0.5 * 0.6, 0.05)
    ext = [r[i] * np.sin(np.radians(60)) for i in range(n) if 6 - x[i] < I.contact_r + 0.3]
    show("hand ahead of the shoulder, in reach", g["arm_extension_near"], [np.mean(ext), 0], 0.02)
    slow = dict(tr, pair=np.zeros((n, 3)), dist=np.maximum(tr["dist"], I.contact_r - 0.01), hand=np.where(np.arange(n)[:, None, None] >= 0, hand[:1], 0))
    slow["dist"][hit:] = I.contact_r - 0.01  # comes within reach, never touches, arms down
    g = pool_approach([approach(slow, I)])
    show("stops short, arms never up: speed at contact, reach distance", [g["contact_speed_ratio"], g["reach_onset_m"], g["contact_trials"]["stopped_short"], g["reach_trials"]["never_up"]], [0, 0, 1, 1], 0)
    away = dict(slow, dist=tr["dist"] + 2.0)  # gives up two metres short
    g = pool_approach([approach(x, I) for x in (tr, slow, away, dict(tr, standing=np.zeros(n, bool)))], 5)
    show("contact: every trial has one outcome (touched, stopped short, on its way down, never got there, no walk or crashed)", list(g["contact_trials"].values()), [1, 1, 0, 1, 2], 0)
    show("arms: every trial has one outcome", sum(g["reach_trials"].values()), 5, 0)

    # turning: the player runs round to the left; the head swings 45 degrees over 0.4 s from 0.2 s on, the hips do the same 0.5 s later
    n, i = 260, 60
    ramp = lambda t0, deg: np.radians(np.clip((np.arange(n) - i - t0 / DT) * DT / 0.4, 0, 1) * deg)
    flat = lambda a, z=0.0: np.stack([np.cos(a), np.sin(a), np.full(n, z)], 1)
    turn = lambda hips: dict(t=np.arange(n) * DT, standing=np.ones(n, bool), pelvis=np.zeros((n, 3)), player=3 * flat(ramp(0, 45))[:, :2], head_x=flat(ramp(0.2, 45)), pel_x=flat(ramp(0.7, hips) + 0.05 * np.sin(np.arange(n) * DT * 6)))
    show("head turns before the hips by, s", head_turn(turn(45), I, i, 1)["lead"], 0.5, 0.05)
    show("no lead if the hips never turn; none from two trials", [head_turn(turn(5), I, i, 1) is None, pool_head_turn([dict(lead=0.5, head_half_s=0, pelvis_half_s=0, bearing_deg=45)] * 2, 20)["head_lead_s"] is None], [1, 1], 0)
    twist = turn(45)
    twist["pel_x"] = flat(ramp(0.7, 45) + 0.5 * np.sin(np.arange(n) * DT * 2 * np.pi * 1.2))
    show("no lead for hips that twist 29 degrees with every step", head_turn(twist, I, i, 1) is None, True, 0)

    # falls: hit at 1 s, trunk down 1.2 s later; one with a hand down first, one with the hand late
    fz, part = np.zeros((300, 8)), np.zeros((300, 4))
    fz[100:, TRUNK], part[110:, PELVIS] = 0.5 * I.weight, 0.5 * I.weight  # a thigh is down 0.2 s before the seat
    early, late = fz.copy(), fz.copy()
    early[104:, 0], late[112:, 1] = 0.2 * I.weight, 0.2 * I.weight
    g = pool_fall([fall(dict(fz=f, part=q), I, 50) for f, q in ((early, part), (late, part), (0 * fz, 0 * part))])
    few = lambda k: film_values(rising=dict(rises=k, trials_run=16, time_all_trials_s=5.0, time_s=dict(median=5.0), all_fours_s=dict(median=1.0)), falling=dict(falls=16, trunk_came_down=k, stagger_s=1.0, braced_with_hand_fraction=0.5))
    show("one rise or fall in 16 is not a style, 8 are; the time to rise always counts", [few(1)[k] is None for k in ("rise_all_fours", "stagger", "fall_brace", "rise_time")] + [few(8)[k] is None for k in ("rise_all_fours", "stagger")], [1, 1, 1, 0, 0, 0], 0)
    r = pool_rise([], 4)["time_all_trials_s"], film_score(dict(rise_time=np.inf), [dict(id="rise_time", unit="s", weight=3, targets=dict(s=[4, 9]))], "s")["score"]
    show("a body that never rises: endless rise time, no points for it", [np.isinf(r[0]), r[1]], [1, 0], 0)
    show("hit to trunk on the floor, s; falls broken by a hand; falls, with the trunk down", [g["stagger_s"], g["braced_with_hand_fraction"], g["falls"], g["trunk_came_down"]], [1.2, 0.5, 3, 2], 1e-9)

    # the score: one measure inside its range, one a full tolerance outside, one with a weak side; and scaling to a longer leg
    M = [dict(id="lean", unit="deg", weight=1, targets=dict(s=[6, 18])), dict(id="cadence", unit="steps/min", weight=3, targets=dict(s=[60, 95])),
         dict(id="swing_knee", unit="deg", weight=2, targets=dict(s=dict(weak=[20, 40], strong=[50, 65]))), dict(id="elbow", unit="deg", weight=9, targets=dict(s=[15, 45]))]
    val = dict(lean=10.0, cadence=95 + 17.5, swing_knee=[60.0, 30.0], elbow=None)
    e = float(np.exp(-1))
    right_weak, left_weak = film_score(val, M, "s", limbs=(1, 1, 1, 0.5))["score"], film_score(val, M, "s", limbs=(1, 1, 0.5, 1))["score"]
    show("film score, weak right leg", right_weak, (1 + 3 * e + 2) / 6, 1e-9)
    show("film score, wrong leg weak", left_weak, (1 + 3 * e + 2 * np.exp(-((20 / 7.5) ** 2))) / 6, 1e-9)  # the worse side: a strong leg bending 30 degrees, 20 below its range
    M = [dict(id="arm_difference", unit="deg", weight=1, targets=dict(s=[0, 15]), **{"or": dict(s=[40, 60])}), dict(id="head_wobble_fore", unit="deg", weight=1, targets=dict(s=[2, 16]), targets_loose_neck=dict(s=[8, 16]))]
    show("film score: a second range, and a stiff head on a loose neck", [film_score(dict(arm_difference=a, head_wobble_fore=4.0), M, "s", neck=k)["score"] for a, k in ((50.0, 1.0), (50.0, 0.25), (22.5, 0.6))], [1, (1 + e) / 2, (1 + e) / 2], 1e-9)
    M = [dict(id="cadence", unit="steps/min", weight=3, targets=dict(s=[60, 95]))]
    show("film score, a leg 1.21 times as long steps 1.1 times as slowly", film_score(dict(cadence=95 / 1.1), M, "s", size=1.21)["score"], 1.0, 1e-9)


def tilted(x, z, fore, side):
    """The up axis of a head tilted by these angles (rad) on a chest with forward axis x and up axis z."""
    return x * (np.cos(side) * np.sin(fore))[:, None] + cross(z, x) * np.sin(side)[:, None] + z * (np.cos(side) * np.cos(fore))[:, None]


def head_selfcheck(lab, I, show):
    """A head that rocks by known angles on a trunk that sways, turns and leans, while it also looks round; then the real neck joints."""
    n = 500
    t = np.arange(n) * DT
    fore, side = 26 + 12 * np.sin(2 * np.pi * 0.8 * t), 6 * np.sin(2 * np.pi * 0.5 * t)
    yaw, lean, tilt = 0.7 * t, 0.3 * np.sin(t), 0.2 * np.cos(1.7 * t)
    f = np.stack([np.cos(yaw), np.sin(yaw), 0 * t], 1)
    z = f * np.sin(lean)[:, None] + np.stack([-np.sin(yaw), np.cos(yaw), 0 * t], 1) * np.sin(tilt)[:, None] + [0, 0, 1]
    z /= np.linalg.norm(z, axis=1, keepdims=True)
    x = cross(np.stack([-np.sin(yaw), np.cos(yaw), 0 * t], 1), z)
    x /= np.linalg.norm(x, axis=1, keepdims=True)
    a, b = head_on_chest(dict(chest_z=z, chest_x=x, head_up=tilted(x, z, np.radians(fore), np.radians(side))))
    show("head tilt on a moving trunk: largest error fore and aft, sideways, degrees", [np.abs(a - fore).max(), np.abs(b - side).max()], [0, 0], 1e-9)
    show("head wobble, fore and side", [spread(a), spread(b)], [12 * np.sin(0.45 * np.pi), 6 * np.sin(0.45 * np.pi)], 0.1)
    d, rec = lab.data, Recorder(lab, I)
    joint = lambda j: lab.model.joint(j).qposadr[0]
    got = []
    for y, x_, z_ in ((0.4, 0, 0), (0, 0.3, 0), (0, 0, 0.5), (-0.3, 0, 0.5)):
        mujoco.mj_resetData(lab.model, d)
        d.qpos[lab.root_q + 3 : lab.root_q + 7] = [np.cos(0.4), 0.1, np.sin(0.4), 0.2]
        d.qpos[joint("neck_y")], d.qpos[joint("neck_x")], d.qpos[joint("neck_z")] = y, x_, z_
        mujoco.mj_forward(lab.model, d)
        rec.clear()
        rec.frame(np.zeros(lab.n_act))
        got.append([float(v[0]) for v in head_on_chest(rec.arrays())])
    show("real neck: nod 0.4 rad forward; tilt 0.3 sideways; look round only", [got[0], [got[1][0], abs(got[1][1])], got[2]], [[np.degrees(0.4), 0], [0, np.degrees(0.3)], [0, 0]], 1e-6)
    show("real neck: 0.3 rad back while looking round: total tilt", np.degrees(np.arccos(np.prod(np.cos(np.radians(got[3]))))), np.degrees(0.3), 1e-6)


def effort_selfcheck(lab, I, show):
    """Power, speed and load of a made-up rise, then of the real motors against the solver's own numbers."""
    n = 100
    qd = np.zeros((n, lab.n_act))
    qd[40, 3], qd[80, 5] = 9.0, 20.0
    tr = dict(power=np.where(np.arange(n) % 2 == 0, 4.0, 0.0), qd_peak=qd, hit=np.full(n, 900.0), fz=np.full((n, 8), I.weight / 8))
    tr["power"][30] = 18.0
    e = effort(tr, I, np.arange(n) < 60)
    show("effort: peak and mean W/kg, share above 15, fastest joint rad/s, floor load in body weights", [e["power_peak_wkg"], e["power_mean_wkg"], e["power_above_15_fraction"], e["joint_speed_peak_radps"], e["floor_force_peak_bw"]], [18, (29 * 4 + 18) / 60, 1 / 60, 9, 1], 1e-9)
    g = pool_effort([e, None, dict(e, power_peak_wkg=30.0, seconds=0.6, power_mean_wkg=0.0)])
    show("effort over trials: median and worst peak, mean weighted by time", [g["power_peak_wkg"]["median"], g["power_peak_wkg"]["max"], g["power_mean_wkg"]], [24, 30, e["power_mean_wkg"] * 2 / 3], 1e-9)


def crawl_selfcheck(show):
    """Two made-up crawlers and a hopper, then the real body lying on its belly, on its back and propped on its stump."""
    from .core import ROOT, Lab

    lab = Lab(ROOT / "model" / "bodies" / "legless.xml")
    I = BodyInfo(lab)
    n, W = 1500, I.weight
    t = (np.arange(n) + 1) * DT
    L, back = np.array(I.arm_len), 0.385

    def crawler(shift, pitch=10.0, plant=0.6, period=1.6, stroke=0.6, slide=0.04, hop=0.0, stump=False, moving=True, facing=0.0, spin=0.0, hips_only=False, off=0.0, rock=0.0, swing=0.0):
        """Each hand is planted for `plant` s in every `period`, 0.7 arm lengths ahead, and the body slides past it by `stroke`; it drifts at 0.05 m/s otherwise.
        facing: degrees from the way it goes to its head end. spin: turns a second about its own spine. hips_only: belly and chest clear of the floor. off: moves the hands back.
        rock, swing: degrees it rolls and turns its trunk each way in every cycle. The head is tilted back 20 degrees; the elbows bend 120 degrees give or take 15."""
        phase = np.stack([(t / period) % 1, (t / period + shift) % 1], 1) * period
        on = (phase < plant) & (not stump)
        v = np.where(on.any(1), stroke * L[0] / plant, 0.05) * moving
        x = np.cumsum(v) * DT
        f = phase / plant
        ahead = np.where(on, 0.7 - stroke * f, 0.7 - stroke + stroke * np.clip((phase - plant) / (period - plant), 0, 1))
        p = (t * 2.0) % 1  # two hops a second, in the air for 60% of each
        z = 0.10 + hop * np.where(p < 0.6, 4 * (p / 0.6) * (1 - p / 0.6), 0)
        beat = np.sin(2 * np.pi * t / period)
        a, h, roll = np.radians(pitch), np.radians(facing + swing * beat), (2 * np.pi * spin * t + np.radians(rock) * beat)[:, None]
        spine, across = np.stack([np.cos(a) * np.cos(h), np.cos(a) * np.sin(h), 0 * h + np.sin(a)], 1), np.stack([-np.sin(h), np.cos(h), 0 * h], 1)
        q = np.zeros((n, lab.n_act))
        q[:, I.elbow_act] = np.radians(120 + 15 * beat)[:, None]
        pel = np.stack([x, 0 * x, z], 1)
        sh = pel + 0.35 * spine
        hand = np.stack([sh + np.stack([(ahead[:, k] - off) * L[k], 0 * x, 0 * x], 1) for k in range(2)], 1)
        part, fz = np.zeros((n, 4)), np.zeros((n, 8))
        ground = ~((p < 0.6) & (hop > 0))
        if stump:
            part[:, PELVIS] = W * ground / 0.4
        else:
            part[:, [L_ARM, R_ARM]] = 0.2 * W * on
            part[:, CHEST], part[:, PELVIS] = 0.4 * W * (not hips_only), (1.0 if hips_only else 0.6) * W - part[:, [L_ARM, R_ARM]].sum(1)
        fz[:, HAND], fz[:, TRUNK] = part[:, [L_ARM, R_ARM]], part[:, PELVIS] + part[:, CHEST]
        fwd = np.cos(roll) * -np.cross(spine, across) + np.sin(roll) * across  # the way the chest faces
        den = (part[:, [L_ARM, R_ARM]] > 0).astype(float)
        return dict(t=t, q=q, chest_z=spine, head_up=np.cos(np.radians(20)) * spine - np.sin(np.radians(20)) * fwd, pelvis=pel, com=pel, neck=pel + back * spine, chest_x=fwd, pel_x=fwd, head=pel + [0.5, 0, 0.1], hand=hand, shoulder=np.stack([sh, sh], 1), part=part, fz=fz,
                    hand_slip_num=slide * den, hand_slip_den=den, player=np.tile([60.0, 0.0], (n, 1)), dist=60 - x, pair=np.zeros((n, 3)), standing=np.zeros(n, bool))

    c = pool_crawl([crawl(crawler(0.5), I)])
    show("crawl: belly down, belly loaded, airborne or on stump", [c["belly_down_fraction"], c["belly_loaded_fraction"], c["airborne_or_on_stump_fraction"]], [1, 1, 0], 0)
    show("crawl: pulls per minute, left and right", c["pulls_per_min"], [60 / 1.6] * 2, 2.5)
    show("crawl: stroke over arm length", c["stroke_over_arm"], [0.6 * 0.58 / 0.6] * 2, 0.04)  # from the first to the last planted frame, lightly smoothed
    show("crawl: hand slip, m/s", c["hand_slip_mps"], [0.04, 0.04], 1e-9)
    show("crawl: speed during pull and during reach", [c["speed_during_pull_mps"], c["speed_during_reach_mps"]], [0.6 * L[0] / 0.6, 0.05], 0.012)
    r = crawl(crawler(0.5, rock=8.0, swing=12.0), I)
    c = pool_crawl([r])
    amp = np.sin(0.45 * np.pi)
    show("crawl: hand ahead at the start and the end of a pull, arm lengths", [*c["hand_start_ahead"], *c["hand_end_ahead"]], [0.7, 0.7, 0.1, 0.1], 0.05)
    show("crawl: time to reach forward s, share of the cycle drawing back", [*c["reach_time_s"], *c["pull_share"]], [1.0, 1.0, 0.375, 0.375], 0.04)
    show("crawl: roll, trunk swing, head tipped back, spine off the player, degrees", [c["roll_deg"], c["trunk_swing_deg"], c["head_pitch_deg"], c["spine_off_player_deg"]], [np.degrees(np.arcsin(np.cos(np.radians(10)) * np.sin(np.radians(8)))) * amp, 12 * amp, -20, 12 * 2 / np.pi], 0.1)
    show("crawl: elbow, 5th and 95th percentile", c["elbow_deg"], [[120 - 15 * amp, 120 + 15 * amp]] * 2, 0.3)
    show("crawl: an arm on the floor, share of the time", c["arm_down_fraction"], 1.2 / 1.6, 0.02)
    M = [dict(id="elbow", unit="deg", weight=2, targets=dict(s=[100, 140])), dict(id="pulls_per_min", unit="1/min", weight=1, targets=dict(s=[18, 32])), dict(id="roll", unit="deg", weight=1, targets=dict(s=[3, 6]))]
    v = dict(crawl_values(c), roll=9.0, pulls_per_min=[20.0, 0.0])
    show("crawl score: a bent arm, one that never pulls, a roll twice its tolerance too large; then with that arm dead", [crawl_score(v, M, limbs=x, style="s")["score"] for x in ((1, 1), (1, 0))],
         [(2 + np.exp(-((7 / 7) ** 2 * (18 / 7) ** 2)) + np.exp(-4)) / 4, (2 + 1 + np.exp(-4)) / 4], 1e-9)
    c = pool_crawl([crawl(crawler(0.5), I)])
    show("crawl: trunk pitch, head height, bounce", [c["trunk_pitch_deg"]["mean"], c["head_height_m"]["mean"], c["pelvis_bounce_peak_to_peak_m"], c["pelvis_bounces_per_s"]], [10, 0.2, 0, 0], 1e-6)
    show(f"crawl: alternate hands -> {c['pull_pattern']}; verdict {c['verdict']}", [c["alternating_fraction"], c["pull_pattern"] == "hands alternate", c["verdict"] == "DRAGS ON ITS BELLY"], [1, 1, 1], 0)
    c = pool_crawl([crawl(crawler(0.0), I)])
    show(f"crawl: both hands at once -> {c['pull_pattern']}; verdict {c['verdict']}", [c["together_fraction"], c["pull_pattern"] == "both hands together", c["verdict"] == "DRAGS ON ITS BELLY"], [1, 1, 1], 0)
    c = pool_crawl([crawl(crawler(0.5, plant=0.16, period=0.4, stroke=0.18), I)])
    show(f"crawl: quick little paddles -> verdict {c['verdict']} ({'; '.join(c['why'])})", [c["belly_loaded_fraction"], c["usual_stroke_over_arm"] < 0.2, c["verdict"] == "MIXED"], [1, 1, 1], 0)
    # the same strokes and the same speed, but not a belly drag
    for name, kw, key, want in (("stump first, pushing itself backwards", dict(facing=180, off=0.6), "head_first_fraction", 0), ("sideways like a crab", dict(facing=90), "head_first_fraction", 0),
                                ("rolling over once in 2 s", dict(spin=0.5), "belly_down_fraction", 1 / 3), ("leaning at 40 degrees on its stump", dict(pitch=40, hips_only=True), "belly_down_fraction", 0),
                                ("balanced at 50 degrees on its stump", dict(pitch=50, hips_only=True), "on_stump_fraction", 1), ("propped at 32 degrees, hips on the floor", dict(pitch=32, hips_only=True), "belly_itself_loaded_fraction", 0)):
        c = pool_crawl([crawl(crawler(0.5, **kw), I)])
        rests = sum(c[k] for k in ("belly_loaded_fraction", "airborne_fraction", "on_stump_fraction", "held_up_on_hands_fraction", "on_side_or_back_fraction"))
        show(f"crawl: {name} -> verdict {c['verdict']} ({'; '.join(c['why'])}): {key}, five ways of resting add up", [c[key], rests, c["verdict"] == "DRAGS ON ITS BELLY"], [want, 1, 0], 0.01)
    tap = crawler(0.5)  # three landings in four are taps: the hand is put down, but stays where it is against the shoulder
    for k in range(2):
        for i, (a, b) in enumerate(runs(tap["part"][:, L_ARM + k] > 0)):
            if i % 4:
                tap["hand"][a:b, k, 0] = tap["shoulder"][a:b, k, 0] + 0.1 * L[k]
                tap["part"][a + 5 : b, L_ARM + k] = 0
    c = pool_crawl([crawl(tap, I)])
    show(f"crawl: a real pull now and then between taps -> verdict {c['verdict']} ({'; '.join(c['why'])})", [c["stroke_over_arm"][0] > 0.5, sum(c["taps_per_min"]) > 2 * sum(c["pulls_per_min"]), c["verdict"] == "DRAGS ON ITS BELLY"], [1, 1, 0], 0)
    good, hops = crawl(crawler(0.5), I), crawl(crawler(0.5, pitch=85.0, hop=0.12, stump=True), I)
    c = [pool_crawl([good] * 20)["verdict"], pool_crawl([good] * 19 + [hops])["verdict"], pool_crawl([good] * 19, 20)["verdict"], pool_crawl([good] * 19 + [dict(hops, frames=0)])["verdict"], pool_crawl([], 3)["verdict"]]
    show(f"crawl, 20 trials: all drag, one hops, one crashed, one empty; three crashed -> {', '.join(c)}", [v == w for v, w in zip(c, ("DRAGS ON ITS BELLY", "MIXED", "MIXED", "MIXED", "NOT MEASURED"))], [1] * 5, 0)
    lifted = crawler(0.5)  # the same strokes with the trunk carried clear of the floor
    lifted["part"][:, [PELVIS, CHEST]] = lifted["fz"][:, TRUNK, None] = 0
    lifted["part"][:, L_ARM] += 0.5 * W
    lifted["fz"][:, HAND] = lifted["part"][:, [L_ARM, R_ARM]]
    c = pool_crawl([crawl(lifted, I)])
    show(f"walks on its hands with the belly clear -> verdict {c['verdict']}", [c["belly_loaded_fraction"], c["held_up_on_hands_fraction"], c["verdict"] == "HOPS"], [0, 1, 1], 0)
    c = pool_crawl([crawl(crawler(0.5, moving=False), I)])
    show(f"crawl: hands scrabble, body stays -> verdict {c['verdict']} ({'; '.join(c['why'])})", [sum(c["pulls_per_min"]), c["empty_sweeps_per_min"] > 60, c["verdict"] == "MIXED"], [0, 1, 1], 0)
    c = pool_crawl([crawl(crawler(0.5, pitch=85.0, hop=0.12, stump=True), I)])
    show("hop: airborne, on the stump, belly loaded", [c["airborne_fraction"], c["on_stump_fraction"], c["belly_loaded_fraction"]], [0.6, 0.4, 0], 0.01)
    show(f"hop: bounce peak to peak, bounces per second; verdict {c['verdict']}", [c["pelvis_bounce_peak_to_peak_m"], c["pelvis_bounces_per_s"], 0.1 * (c["verdict"] == "HOPS")], [0.12, 2.0, 0.1], 0.03)

    # the real body, motors holding the pose, on the floor for a second
    m, d = lab.model, lab.data
    for name, tilt_deg, want in (("on its belly", 90, [1, 1, 0]), ("on its back", -90, [0, 0, 0]), ("upright on its stump", 0, [0, 0, 1])):
        mujoco.mj_resetData(m, d)
        a = np.radians(tilt_deg) / 2
        d.qpos[lab.px_q], d.qpos[lab.root_q + 2] = 5.0, 0.5
        d.qpos[lab.root_q + 3 : lab.root_q + 7] = [np.cos(a), 0, np.sin(a), 0]
        for k in range(2):
            d.qpos[lab.jq[I.shoulder_act[k]]] = 2.6 if tilt_deg == 90 else 1.5  # arms ahead, or held out clear of the floor
        mujoco.mj_kinematics(m, d)
        d.qpos[lab.root_q + 2] += 0.002 - geom_low(m, d, I.zgeoms).min()
        lab.prev_action[:] = 0
        d.ctrl[: lab.n_act] = d.qpos[lab.jq]
        mujoco.mj_forward(m, d)
        rec = Recorder(lab, I)
        for i in range(60 if tilt_deg else 6):  # upright it topples soon, as it should
            for _ in range(lab.substeps):
                mujoco.mj_step(m, d)
                rec.sub()
            rec.frame(np.zeros(lab.n_act))
        tr = rec.arrays()
        k = 30 if tilt_deg else 2
        r = crawl(tr, I, np.arange(len(tr["t"])) >= k, min_s=0.05)
        show(f"real body {name}: belly down, belly loaded, on the stump", [r["belly_down"] / r["frames"], r["belly"] / r["frames"], r["stump"] / r["frames"]], want, 0)


def selfcheck():
    """Known answers: a synthetic walker with a chosen gait, and the solver's own numbers for real contacts. python -m zlab.metrics"""
    from .core import Lab

    lab = Lab()
    I = BodyInfo(lab)
    bad = 0

    def show(name, got, want, tol):
        nonlocal bad
        ok = bool(np.all(np.abs(np.asarray(got, float) - np.asarray(want, float)) <= tol))
        bad += not ok
        print(f"{'ok  ' if ok else 'FAIL'} {name}: {np.round(np.asarray(got, float), 4).tolist()} expected {np.round(np.asarray(want, float), 4).tolist()} within {tol}")

    # 1. walker: left steps take 0.40 s and reach 0.30 m past the right foot, right steps 0.60 s and 0.50 m; swing knees 60 and 20 degrees.
    # It rocks 5 degrees from side to side at 0.7 Hz round a 3 degree tilt, nods 0.3 rad further than its chest, swings its shoulders 20 and 4
    # degrees, and scrapes the left toe over the last half of each swing.
    st, sl, sw, kn, slip = (0.40, 0.60), (0.30, 0.50), 0.24, (60.0, 20.0), 0.05
    rock, rock_hz, tilt, nod, arm_sw, scrape = 5.0, 0.7, 3.0, 0.3, (20.0, 4.0), 0.5
    T, n = sum(st), 1000
    speed = sum(sl) / T
    t = (np.arange(n) + 1) * DT
    land = {0: [st[0] + T * k for k in range(-2, 25)], 1: [T * (k + 1) for k in range(-2, 25)]}
    pos = {0: [speed * 0 + sum(sl) * (k + 1) - sl[1] for k in range(-2, 25)], 1: [sum(sl) * (k + 1) for k in range(-2, 25)]}
    foot, low, fz, q, toe = np.zeros((n, 2, 3)), np.zeros((n, 2)), np.zeros((n, 8)), np.zeros((n, lab.n_act)), np.zeros((n, 2))
    for k in range(2):
        for i, x in enumerate(t):
            j = int(np.searchsorted(land[k], x + 1e-6, "right")) - 1
            nxt = land[k][j + 1]
            foot[i, k, 0] = pos[k][j]
            if x > nxt - sw - 1e-6:
                p = (x - nxt + sw) / sw
                foot[i, k, 0] += p * (pos[k][j + 1] - pos[k][j])
                low[i, k] = 0.08 * np.sin(np.pi * p)
                q[i, I.knee_act[k]] = np.radians(kn[k]) * np.sin(np.pi * p)
                fz[i, 3 + k] = 0.02 * (k == 0)
            else:
                fz[i, 3 + k] = 1.0
            mid = x - DT / 2  # the toe is pressed during the 20 ms before this frame if their middle lies in the last half of a swing
            nxt = land[k][int(np.searchsorted(land[k], mid, "right"))]
            toe[i, k] = 20.0 * (k == 0 and mid > nxt - scrape * sw)
        q[:, I.shoulder_act[k]] = np.radians(arm_sw[k]) * np.sin(2 * np.pi * 0.9 * t)
    fz[:, [3, 4]] *= I.weight / np.maximum(fz.sum(1, keepdims=True), 1)
    com = np.stack([speed * t, 0 * t, 0 * t + 0.9], 1)
    lean = 0.2
    hand = np.tile(np.array([I.arm_len[0] * 0.8, 0, -I.arm_len[0] * 0.6]), (n, 2, 1))
    cz = np.stack([np.full(n, np.tan(lean)), np.tan(np.radians(tilt + rock * np.sin(2 * np.pi * rock_hz * t))), np.ones(n)], 1)  # x and y give the two tilts exactly
    nose = lambda a: np.tile([np.cos(a), 0, -np.sin(a)], (n, 1))
    wob = 9.0, 4.0  # degrees the head rocks on the chest, fore and aft round the nod, and sideways
    up = cz / np.linalg.norm(cz, axis=1, keepdims=True)
    up = tilted(nose(lean), up, nod + np.radians(wob[0]) * np.sin(2 * np.pi * 0.8 * t), np.radians(wob[1]) * np.sin(2 * np.pi * 0.5 * t))
    tr = dict(t=t, com=com, pelvis=com.copy(), neck=com + [0.5 * np.tan(lean), 0, 0.5], chest_z=cz, chest_x=nose(lean), head_x=nose(lean + nod), head_up=up, toe=toe, pel_x=np.tile([1.0, 0, 0], (n, 1)),
              player=np.tile([40.0, 0], (n, 1)), dist=40 - com[:, 0], pair=np.zeros((n, 3)), standing=np.ones(n, bool), fallen=np.zeros(n, bool), q=q, qd=np.zeros((n, lab.n_act)),
              act=np.tile(np.where(np.arange(n) % 2 == 0, 0.1, -0.1)[:, None], (1, lab.n_act)), raw=np.zeros((n, lab.n_act)), sat=np.zeros(n), fz=fz,
              slip_num=slip * fz[:, 3:5], slip_den=fz[:, 3:5], foot=foot, foot_low=low, hand=hand, shoulder=np.zeros((n, 2, 3)))
    g = pool_gait([gait(tr, I)], I)
    show("speed", g["speed_mps"], speed, 0.005)
    show("step time left, right", g["step_time_s"], st, 0.021)
    show("step length / leg", g["step_length_over_leg_lr"], np.array(sl) / I.leg_len, 0.02)
    show("cadence", g["cadence_steps_per_min"], 120, 3)
    show("swing time", g["swing_time_s"], [sw, sw], 0.021)
    show("peak swing knee", g["peak_swing_knee_deg"], kn, 1.0)
    show("foot clearance", g["foot_clearance_m"], [0.08, 0.08], 0.002)
    show("foot slip", g["foot_slip_mps"], [slip, slip], 1e-6)
    show("double support", g["double_support_fraction"], 1 - 2 * sw / T, 0.03)
    show("flight", g["flight_fraction"], 0, 1e-9)
    show("trunk lean, degrees", [g["trunk_lean_deg"], g["torso_line_lean_deg"]], [np.degrees(lean)] * 2, 0.01)
    show("arm extension", g["arm_extension"], [0.8, 0.8], 1e-6)
    show("action jitter", g["action_jitter_rms"], 0.2, 1e-9)
    # the study takes the rock after removing a 2 s mean, which by itself makes a rock of this frequency read 1 - sinc(2 f) = 1.22 times its size
    show("rock size, constant tilt", [g["trunk_sway_side_amp_deg"], g["trunk_side_lean_deg"]], [rock * np.sin(0.45 * np.pi) * (1 - np.sinc(2 * rock_hz)), tilt], 0.1)
    show("rock frequency, Hz", g["trunk_sway_hz"], rock_hz, 0.03)
    show("head pitch against the chest", g["head_pitch_deg"], np.degrees(nod), 0.01)
    show("arm swing", g["arm_swing_deg"], np.array(arm_sw) * np.sin(0.45 * np.pi), 0.3)
    show("arm angle, player far", g["arm_raise_far_deg"], [np.degrees(np.arctan2(0.8, 0.6))] * 2, 0.01)
    show("toe drag", g["toe_drag_fraction"], [scrape, 0], 0.03)
    show("step-time irregularity of an even walk", g["step_time_cv"], 0, 0.03)
    still = main_frequency([(spectrum(0.1 * np.sin(t)), n)])
    show("no rock frequency for a body that does not rock", still is None, True, 0)
    show("head wobble on the walker, fore and side", [g["head_wobble_fore_deg"], g["head_wobble_side_deg"]], np.array(wob) * np.sin(0.45 * np.pi), 0.1)
    film_selfcheck(I, show)
    neck = Lab(__import__("pathlib").Path(__file__).resolve().parents[2] / "model" / "bodies" / "office_worker.xml")
    head_selfcheck(neck, BodyInfo(neck), show)
    effort_selfcheck(lab, I, show)
    crawl_selfcheck(show)

    # 2. real contacts: a body dropped with its motors thrashing while the player runs into it
    for name in ("lab.xml", "bodies/bloated_giant.xml", "bodies/legless.xml", "bodies/one_arm.xml"):
        lab = Lab(__import__("pathlib").Path(__file__).resolve().parents[2] / "model" / name)
        I, m, d, rng = BodyInfo(lab), lab.model, lab.data, np.random.default_rng(3)
        rec = Recorder(lab, I)
        d.qpos[lab.px_q] = 2.5
        mujoco.mj_forward(m, d)
        ef = ev = ep = 0.0
        slip, jac = np.zeros((4, 2)), np.zeros((3, m.nv))  # this step's foot and hand contacts with the velocity after the step
        got = np.zeros((4, 2))
        split = 0.0
        work, fast, force = np.zeros(2), 0.0, 0.0  # positive joint work by both routes; fastest joint; largest contact force
        biggest = J = 0.0
        com_v = lambda: float(m.body_mass[lab.zombie_bodies] @ rec.body_velocity(lab.zombie_bodies, d.xipos[lab.zombie_bodies])[:, 2])  # vertical momentum
        p0 = com_v()
        r6, steps = np.zeros(6), 1200
        for i in range(steps // 4):
            if i % 10 == 0:
                lab.set_action(rng.uniform(-1, 1, lab.n_act))
            for _ in range(4):
                to = lab.pelvis_pos()[:2] - lab.player_xy()
                lab.drive_player(4.5 * to / np.linalg.norm(to), 650.0)
                before = d.qvel[lab.jv].copy()
                mujoco.mj_step(m, d)
                work[0] += np.maximum(d.qfrc_actuator[lab.jv] * before, 0).sum() * m.opt.timestep
                fast = max(fast, float(np.abs(before).max()))
                a, b = contact_forces(m, d, True), contact_forces(m, d, False)
                if len(a[0]):
                    ef = max(ef, float(np.abs(a[3] - b[3]).max()))
                    ours = (I.group[a[0]] >= 0) | (I.group[a[1]] >= 0)
                    force = max(force, float(b[2][ours].max(initial=0)))
                f = rec.sub()
                for k in {x[0] for x in rec._planted}:
                    on = []
                    for j, bb, _, pos, fn in rec._planted:
                        if j == k:
                            mujoco.mj_jac(m, d, jac, None, pos, int(bb))
                            on.append((fn, float(np.hypot(*(jac @ d.qvel)[:2]))))
                    tot = sum(x for x, _ in on)
                    if tot > 0.02 * I.weight:
                        slip[k] += sum(x * y for x, y in on) / tot, 1
                ep, biggest = max(ep, float(np.abs(f - lab.pair_force_on_zombie()).max())), max(biggest, float(np.abs(f).max()))
                v = rec.body_velocity(lab.zombie_bodies, d.xipos[lab.zombie_bodies])
                for k, bb in enumerate(lab.zombie_bodies):
                    mujoco.mj_objectVelocity(m, d, mujoco.mjtObj.mjOBJ_BODY, int(bb), r6, 0)
                    ev = max(ev, float(np.abs(r6[3:] - v[k]).max()))
            got += rec._slip
            r = rec.frame(np.zeros(lab.n_act))
            J += (r["fz"].sum() + r["pair"][2]) * DT
            work[1] += r["power"] * I.mass * DT
            if I.crawler:  # every contact is on the head, an upper arm or one of the four parts; the upper arms are what the parts leave over
                split = max(split, r["part"][[PELVIS, CHEST]].sum() - r["fz"][TRUNK], r["fz"][HAND].sum() - r["part"][[L_ARM, R_ARM]].sum(), r["part"][[L_ARM, R_ARM]].sum() - r["fz"][HAND + [ARM]].sum())
        # what the floor and the player gave it, less gravity, is its change of momentum (joint damping and motors are internal)
        change = com_v() - p0
        show(f"{name}: contact force against mj_contactForce, N (largest push {biggest:.0f} N)", ef, 0, 1e-6)
        got_ = rec.arrays()
        show(f"{name}: joint work, J; fastest joint, rad/s; largest contact force, N", [work[1], got_["qd_peak"].max(), got_["hit"].max()], [work[0], fast, force], 1e-6 * max(work[0], force))
        show(f"{name}: player force against Lab.pair_force_on_zombie, N", ep, 0, 1e-6)
        show(f"{name}: body speed against mj_objectVelocity, m/s", ev, 0, 1e-9)
        k = np.flatnonzero(slip[:, 1] > 20)
        show(f"{name}: mean sliding speed of feet and hands against the Jacobian, m/s", got[k, 0] / got[k, 1], slip[k, 0] / slip[k, 1], 0.05 * float((slip[k, 0] / slip[k, 1]).max()))
        if I.crawler:
            show(f"{name}: belly, stump and arm forces add up to the groups, N", split, 0, 1e-6)
        show(f"{name}: vertical impulse by support group minus gravity equals the momentum gained, N s (of {J:.0f})", J - I.weight * steps * m.opt.timestep, change, 0.01 * J)
    print("all checks passed" if not bad else f"{bad} checks FAILED")
    return bad


if __name__ == "__main__":
    raise SystemExit(selfcheck())
