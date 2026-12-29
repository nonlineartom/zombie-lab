"""One evaluator for every controller and every body. Runs the exported file bundles/<id>/policy.json, as the browser does.

  .venv/bin/python score.py combo_e_132M --trials 20
  .venv/bin/python score.py dev_one_arm --only rise,run_frontal --trials 10 --json /tmp/x.json
  .venv/bin/python score.py combo_e_132M --video out.mp4 --cond run_frontal
  .venv/bin/python score.py NEW --style shambler        (or limper, aggressor: settings of the film study)

Native MuJoCo, full motor strength, no assistance. The zombie is moved by its motors and by contact only. The player is
moved only by Lab.drive_player, with the speeds and force caps of spec/controller_spec.json (standing still = the walking cap,
as in the browser). Starting scenes are set up before a trial begins; after that nothing writes a body position.
A bundle is scored on the body file it was trained on (by the hash it records); a note says when that is no longer the current one.
New controllers get the speed request the browser gives them, surges and pauses included (--lurch 0: a steady one).
Seeds are held out: 50000 and up. A timeout stays in every denominator and in every percentile (shown as ">12").
"Up" means standing on its feet for 0.5 s without a break; sizes scale with the body (see BodyInfo in zlab/metrics.py).
Ends with a film score per style (rule and ranges: docs/film_motion_targets.json), or, for a body without legs, a crawl report scored
against docs/film_crawl_targets.json and a verdict: does it drag itself on its belly or hop on its stump. The effort table sets motor
power, joint speed and floor load beside what people do. scoreboard.py runs this for every zombie at once.
"""
from __future__ import annotations

import os

for _v in ("VECLIB_MAXIMUM_THREADS", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

import argparse
import hashlib
import json
import multiprocessing as mp
import time
from contextlib import contextmanager
from pathlib import Path

import mujoco
import numpy as np

from zlab.bundle import BundleActor, body_file, bundle_path, set_context
from zlab.core import ROOT, Lab
from zlab.metrics import (DT, HUMAN, STYLES, BodyInfo, Recorder, Rules, approach, crawl, crawl_rules, crawl_score, crawl_values, effort, fall, film_score, film_values, gait, geom_low, head_turn, walking_mask, pool_approach, pool_crawl, pool_effort, pool_fall,
                          pool_gait, pool_head_turn, pool_rise, rise)

SEED0 = 50_000
LIMIT = 12.0
PRESS_S, RETREAT_S = 0.25, 1.1
KEEP_S = 1.0  # a success counts once the zombie has then stayed on its feet this long
LOOSE_S = 0.3  # off its feet for this long: no longer "up", even if it has not fallen
ENCOUNTERS = {  # run?, sideways aim offset (m, on the first body; scaled by body width)
    "walk_bump": (False, 0.0), "run_frontal": (True, 0.0), "run_offset": (True, 0.22), "run_graze": (True, 0.42),
}
CONDS = ["pursue", "chase_moving", "sidestep", "rise", *ENCOUNTERS, "hit_while_rising", "pinned"]
LIMB_CASES = [("l_arm", 0, 0.3), ("r_arm", 1, 0.3), ("l_leg", 2, 0.3), ("r_leg", 3, 0.3), ("l_arm", 0, 0.0), ("r_arm", 1, 0.0)]
TARGETS = {"pursue": 0.9, "saved": 0.9, "fell": 0.8}  # starting targets of docs/PHASE_1_ACCEPTANCE.md, section 4

DEFINITIONS = dict(
    up="on its feet: head, pelvis height and pelvis tilt above the body's own limits (see body.up_when), at most 10% of its weight on anything but the feet, for 0.5 s without a break",
    reached="on its feet (a body with legs) with the pelvis within the body's contact radius of the player's axis, which is arm's length; reached_any_posture drops the first part; touched = the first real contact force between them, watched for up to 3 s after reaching",
    denominators="trials = trials run. A trial that crashed, never walked or never got there stays in that number and is listed as such (contact_trials, reach_trials, trials_run, by_trial); it is never taken out of a rate or a time",
    foot_slip="mean speed over the floor of the loaded spot of the foot (or hand), every moment under load counting the same; weighted by force instead it reads 1.5 to 1.8 times as high, because feet slide most as they land",
    pursue_limits="12 s, and separately 3 s to turn plus 1.5 x (distance to cover / requested speed)",
    rise="from a limp random heap at rest. rose = stood for 0.5 s; stayed_up = did not fall in the 2.5 s after that, and rise_s is the start of that lasting stretch, counted from the motors switching on; after a relapse it may try again. reengaged = then closed 1 m on the player from where it stood up, or reached it; target: within 12 s. A body with no legs is scored on closing 1 m or reaching the player from the heap",
    fell="head below half its rest height, pelvis below 0.4 of its own, or more than 10% of its weight on seat, trunk or head, at any time from the hit to the end of the trial. Trials in which it was already down at the hit are listed apart and are neither falls nor saves",
    knockback_m="peak centre-of-mass travel along the player-to-zombie direction fixed at first contact, in the 1.5 s after it",
    pushed_beyond_control_m="the same travel at its peak, less where the zombie was at that instant when the trial is replayed with the pair unable to touch",
    impulse_Ns="contact force of the player on the zombie, integrated from first contact until the player is clear, along that direction",
    clear="the player presses for 0.25 s, runs for 1.1 s and, if still within contact radius + 0.5 m, runs straight away for up to 2 s more. clear_after_s = time from the end of the push to standing clear; all times below start there",
    support_s="to the start of the first standing stretch of 0.5 s; 0 = already standing",
    pursuit_s="until the zombie, on its feet (a body with legs), has closed 1 m on the player by its own travel, measured from where the player got clear or from where it last stood up if that was later, or is within contact radius after having been out of it; and it then stays on its feet for 1 s, otherwise the clock runs on. 12 s limit. Toppling or crawling toward the player does not count; closed_1m_any_posture_s records it. The 4 s and 12 s targets are counted from the end of the push: pursuit_s + clear_after_s",
    sidestep="walks at the player, who then runs round to one side by about 50 degrees and stops. head_lead_s = time at which the pelvis has made half of its turn less the same for the head; given only if at least half the trials show a clean turn of both (each passes its halfway mark once, not back and forth for more than 0.3 s) and their middle half agrees within 0.5 s",
    approach="pursue trials, from the first 0.3 m closed until contact radius + 0.3 m, on its feet. pause_fraction = share with 0.3 s mean speed under 30% of the trial's median; surge_ratio = 95th / 50th percentile of 0.5 s mean speed; contact_speed_ratio = speed toward the player in the 0.3 s before contact / median approach speed, 0 if it came within contact radius and never touched; reach_onset_m = distance when the first arm passes 45 degrees for good before contact (0 if none does; the starting distance if one is up all the way); reach_time_s = from there to 80% of that arm's extension at contact; arm_extension_near = forward hand-to-shoulder distance / arm length within contact radius + 0.3 m",
    gait_extras="step_time_cv = SD / mean of step time inside a trial, each side, then averaged; steps across a pause left out. trunk_sway_hz = highest peak in the spectrum of side tilt. toe_drag_fraction = share of the time a foot moves forward faster than the body in which its toe sensor is pressed. arm_swing_deg, arm_raise_far_deg, elbow_flex_far_deg: player beyond 1.8 m (scaled by leg length). The rock size takes off a 2 s mean, as the study says, so it reads about half at 0.3 Hz and 1.2 times at 0.7 Hz",
    falling="over all encounter trials that felled it: stagger_s = first contact to 5% of body weight on pelvis, belly, chest or back (thighs do not count), within 5 s; braced = a hand carried 5% before that",
    effort="power = joint torque x joint speed summed over the joints that push (positive power only), per kg of body mass, each value a 20 ms mean. While rising: from the motors switching on to the start of the standing that lasted, or the whole trial if it never rose. While walking or crawling: pursue trials, player out of reach. Peaks: median trial, then the worst. floor_force = whole load on the floor in body weights, 20 ms mean; contact_peak = largest force between two touching parts in one physics step (5 ms), which spikes far above what a force plate would show",
    head_wobble="half the 5th-95th percentile range of the head's tilt against the chest while walking, fore-aft and sideways, from the head's up axis seen from the chest: turning the head does not count",
    film_score="rule of docs/film_motion_targets.json; speeds, step rates and lengths first scaled to a 0.92 m leg. Measures that were not taken are left out, so compare scores only when the same measures were taken. The time from floor to standing is the median over all rise trials, a failed one counting as endless (no points); the other rise and fall measures are used only from at least three cases that are at least half of all",
    crawling=crawl_rules(),
    censored="medians and percentiles run over all trials of the row; a trial that never succeeded counts as longer than the limit",
)


sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()


def trained_body(b, body):
    """(file, note): the body file whose hash the bundle recorded. Bodies are regenerated now and then; old ones are kept in model/bodies_v1."""
    now = body_file(body)
    want = b["meta"].get("model_sha256")
    want = want.get(body) if isinstance(want, dict) else want
    if want is None:
        return now, f"{body}: the bundle does not record which body file it was trained on"
    if sha(now) == want:
        return now, None
    for p in sorted((ROOT / "model").glob(f"bodies_*/{now.name}")):
        if sha(p) == want:
            return p, f"{body}: scored on {p.relative_to(ROOT)}, the body it was trained on; {now.relative_to(ROOT)} has changed since"
    return now, f"{body}: {now.relative_to(ROOT)} is NOT the body this controller was trained on, and that file was not found"


# ------------------------------------------------------------------ one world
@contextmanager
def motors_at(lab, share):
    """Every zombie motor at this share of its strength for a while (0 = limp). The muscle law of zlab/core.py sets the model's limits anew
    before each physics step from lab.limit, so scaling the model alone would leave the body at full strength."""
    m = lab.model
    keep, limit = m.actuator_forcerange.copy(), lab.limit.copy()
    m.actuator_forcerange[: lab.n_act] *= share
    lab.limit[:] *= share
    try:
        yield
    finally:
        m.actuator_forcerange[:], lab.limit[:] = keep, limit


class SpeedRequest:
    """The pursuit layer's intent: surges and pauses, as SpeedRequest in web/src/traits.ts and speed_request in zfast/zenv.c."""

    def __init__(self, seed):
        self.rng = np.random.default_rng([seed, 7])  # its own stream, so the scene of a trial does not depend on it
        self.going, self.factor, self.left = True, 1.0, self.rng.uniform(1, 4)

    def next(self, speed, lurch):
        self.left -= DT
        if self.left <= 0:
            u, f = self.rng.uniform(), self.rng.uniform
            if not self.going:
                self.going, self.factor, self.left = True, f(1.0, 1.6), f(0.8, 3.0)
            elif u < 0.5 * lurch:
                self.going, self.left = False, f(1.0, 2.8)
            elif u < 0.5 * lurch + 0.3:
                self.factor, self.left = f(0.35, 0.7), f(0.7, 2.5)
            else:
                self.factor, self.left = f(1.0, 1.6), f(0.7, 2.5)
        return speed * (1 + lurch * (self.factor - 1)) if self.going else 0.0


class World:
    def __init__(self, ref, body, speed=None, lean=None, reach=None, limbs=None, passive=False, rules=None, friction=(0.8, 1.2), vigour=None, lurch=None, style=None, neck=None):
        self.actor = BundleActor(ref)
        b = self.actor.b
        self.body = body
        self.file, self.note = trained_body(b, body)
        self.lab = Lab(self.file, obs_version=self.actor.obs_version)
        if self.actor.b.get("terrain"):  # a terrain controller: its 35 ground heights read 0 on this flat floor
            self.lab.feels = 35 if self.actor.b["terrain"] is True else int(self.actor.b["terrain"]); self.lab.obs_dim += self.lab.feels
        self.lab.action_filter = float(b.get("action_filter", 0.0))
        self.lab.vig_muscle, self.lab.limp_flex = float(b.get("vig_muscle", 0.0)), float(b.get("limp_flex", 0.0))
        own = json.loads((ROOT / "model" / "characters.json").read_text()).get(body, {}) if b.get("tone") else {}
        self.lab.stun, self.spine, self.slack = float(b.get("stun", 0.0)), float(own.get("spine", 1)), float(own.get("slack", 0))
        self.lab.feeble = float(b.get("feeble", 0.0))
        self.lab.stoop_share, self.side = float(b.get("stoop", 0.0)), float(own.get("side", 0))
        self.lab.stir_after = float(own.get("stir", 0))
        if self.lab.obs_dim != b["obs_dim"]:
            raise ValueError(f"{self.actor.id} expects {b['obs_dim']} observations; {self.file.name} with today's zlab/core.py gives {self.lab.obs_dim}")
        self.info = BodyInfo(self.lab, rules)
        # a value given by hand wins, then the style's, then the one stored in the bundle
        st = dict(STYLES[style]) if style else {}
        if style and self.info.crawler:
            st["speed"] *= self.info.speed_scale  # the styles' speeds are for legs; training scales a crawler's the same way
        dflt = {**dict(lean=0.3, reach=0.5, vigour=0.5, lurch=0.0, speed=self.actor.speed), **(b.get("context") or {}).get("defaults", {}), **st}
        self.speed, self.lean, self.reach, self.vigour, self.lurch = (float(dflt[k] if v is None else v) for k, v in dict(speed=speed, lean=lean, reach=reach, vigour=vigour, lurch=lurch).items())
        self.base_limbs = tuple(limbs) if limbs else tuple(st["limbs"]) if style else tuple(float(dflt.get(k, 1)) for k in ("l_arm", "r_arm", "l_leg", "r_leg"))
        if self.actor.obs_version != 2:
            self.base_limbs = (1.0,) * 4
        trained = (b.get("context") or {}).get("trained") or {}
        self.neck = float(dflt.get("neck", 0.3) if neck is None else neck) if trained.get("neck") else 1.0  # as web/src/traits.ts: full strength if it never knew a weak one
        rng, self.clipped = trained.get("speed"), None
        if rng and speed is None and not style:  # the browser keeps the speed stored in the bundle inside what this body was trained on
            v = float(np.clip(self.speed, *(x * self.info.speed_scale for x in rng)))
            if abs(v - self.speed) > 1e-9:
                self.clipped = f"{body}: the bundle asks for {self.speed:g} m/s; held to {v:.2f} m/s, the nearest this body was trained on, as the browser does"
            self.speed = v
        self.passive, self.friction = passive, friction
        self.rec = Recorder(self.lab, self.info)
        self.P = self.lab.spec["player"]
        m = self.lab.model
        self.fric0 = m.geom_friction[:, 0].copy()
        key = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_KEY, "start")
        self.start = m.key_qpos[key].copy() if key >= 0 else None  # a body without legs starts on its belly, not balanced on its stump
        if passive:
            m.actuator_gainprm[: self.lab.n_act, 0] = 0
            m.actuator_biasprm[: self.lab.n_act, 1:3] = 0
        self.on_frame = None

    # ---- setting the scene (before a trial starts)
    def reset(self, rng, limbs=None, seed=0):
        lab, m = self.lab, self.lab.model
        self.seed = seed
        self.fresh()
        self.mu = float(rng.uniform(*self.friction)) if self.friction else 1.0
        # MuJoCo uses the larger friction of a touching pair, so floor and body are scaled together
        g = np.append(self.info.zgeoms, self.info.floor)
        m.geom_friction[g, 0] = self.fric0[g] * self.mu
        self.limbs = tuple(limbs or self.base_limbs)
        if lab.obs_version == 2:
            set_context(lab, self.limbs, self.lean, self.reach, self.vigour, self.neck, self.spine, self.slack, self.side)
        self.request = SpeedRequest(seed)
        self.rec.clear()
        self.ticks = 0
        self.up_from, self.off = None, 0  # first frame of the current unbroken standing stretch; frames in a row off its feet

    def fresh(self):
        lab, d = self.lab, self.lab.data
        mujoco.mj_resetData(lab.model, d)
        lab.prev_action[:] = 0
        lab.rested()
        lab.lying, self.twitch = None, np.random.default_rng([self.seed, 11])  # as in the browser: a controller frozen on the floor gets a twitch (Lab.stir)
        if self.start is not None:
            d.qpos[:] = self.start
            lab.prev_action[:] = np.clip(d.qpos[lab.jq] / lab.scale, -1, 1)

    def place(self, xy=(0.0, 0.0), yaw=0.0, player=(6.0, 0.0)):
        lab, d = self.lab, self.lab.data
        d.qpos[lab.root_q : lab.root_q + 2] = xy
        turn, lying = np.array([np.cos(yaw / 2), 0, 0, np.sin(yaw / 2)]), np.array([1.0, 0, 0, 0]) if self.start is None else self.start[lab.root_q + 3 : lab.root_q + 7]
        mujoco.mju_mulQuat(d.qpos[lab.root_q + 3 : lab.root_q + 7], turn, lying)
        d.qpos[lab.px_q], d.qpos[lab.py_q] = player
        mujoco.mj_forward(lab.model, d)
        self.t0 = d.time
        self.scene, self.keys = (tuple(xy), float(yaw), tuple(player)), []

    def heap(self, rng, player):
        """A limp body dropped in a random tumble and left until it lies still; motors off throughout."""
        lab, I, m, d = self.lab, self.info, self.lab.model, self.lab.data
        q = rng.normal(size=4)
        d.qpos[lab.root_q + 3 : lab.root_q + 7] = q / np.linalg.norm(q)
        d.qpos[lab.jq] = lab.lo + (lab.hi - lab.lo) * rng.uniform(0.1, 0.75, lab.n_act)
        d.qpos[lab.root_q + 2] = 1.0
        d.qpos[lab.px_q], d.qpos[lab.py_q] = player
        mujoco.mj_kinematics(m, d)
        d.qpos[lab.root_q + 2] += rng.uniform(0.02, 0.35) - geom_low(m, d, I.zgeoms).min()
        d.qvel[lab.root_v : lab.root_v + 6] = rng.normal(size=6)
        with motors_at(lab, 0.0):
            mujoco.mj_forward(m, d)
            for i in range(200):
                d.ctrl[: lab.n_act] = np.clip(d.qpos[lab.jq], lab.lo, lab.hi)
                lab.step_control((0, 0), self.P["walk_force_cap"])
                if i > 50 and np.abs(d.qvel[lab.root_v : lab.root_v + 6]).max() < 0.05:
                    break
        lab.prev_action[:] = np.clip(d.qpos[lab.jq] / lab.scale, -1, 1)
        x = d.xmat[I.chest].reshape(3, 3)[2, 0]
        self.t0 = d.time
        return "face down" if x < -0.6 else "face up" if x > 0.6 else "side"

    # ---- one control interval
    def tick(self, v=(0.0, 0.0), run=False):
        lab, d = self.lab, self.lab.data
        speed = self.request.next(self.speed, self.lurch) if self.lurch else self.speed
        if self.keys is not None:
            self.keys.append((np.array(v, float), run, speed))
        a = np.zeros(lab.n_act) if self.passive else lab.stir(self.actor(lab.observe(speed)), self.twitch)
        lab.set_action(a)
        cap = self.P["run_force_cap"] if run else self.P["walk_force_cap"]
        for _ in range(lab.substeps):
            lab.drive_player(v, cap)
            mujoco.mj_step(lab.model, d)
            f = self.rec.sub()
            if self.watch and np.any(f):
                self.watch, self.first_com = False, d.subtree_com[self.info.pelvis][:2].copy()
            self.rec.pair_impulse += f * lab.model.opt.timestep
        self.touching = self.rec.touching
        self.f = self.rec.frame(a)
        if not self.f["standing"]:
            self.up_from, self.off = None, self.off + 1
        elif self.up_from is None:
            self.up_from, self.off = self.ticks, 0
        self.ticks += 1
        if self.on_frame:
            self.on_frame(self)
        return self.f

    watch = False
    keys = None

    def on_feet(self):
        """Has been standing for the last 0.5 s without a break. A body with no legs: always."""
        return self.info.crawler or self.up_from is not None and self.ticks - self.up_from >= int(round(self.info.rules.hold_s / DT))

    def without_contact(self, hit, seconds=1.5):
        """Matched control: the same trial replayed key for key, with the player and the zombie unable to touch each other.
        Travel of the zombie's centre of mass along the hit direction, from the moment of the hit in the real trial."""
        lab, m, d = self.lab, self.lab.model, self.lab.data
        keys, scene, g = self.keys, self.scene, self.info.player_geom
        old = int(m.geom_contype[g]), int(m.geom_conaffinity[g])
        m.geom_contype[g], m.geom_conaffinity[g] = 0, 1  # floor and walls only
        try:
            self.fresh()
            self.place(*scene)
            out = []
            for i, (v, run, speed) in enumerate(keys[: hit["i"] + int(seconds / DT)]):
                lab.set_action(np.zeros(lab.n_act) if self.passive else lab.stir(self.actor(lab.observe(speed)), self.twitch))
                lab.step_control(v, self.P["run_force_cap" if run else "walk_force_cap"])
                if i >= hit["i"]:
                    out.append(float((lab.zombie_com()[:2] - hit["com"]) @ hit["dir"]))
        finally:
            m.geom_contype[g], m.geom_conaffinity[g] = old
            self.keys = None
        return np.array(out)

    @property
    def t(self):
        return self.ticks * DT

    def rel(self):
        """Vector from the player to the zombie's pelvis, and its length."""
        v = self.lab.pelvis_pos()[:2] - self.lab.player_xy()
        return v, max(float(np.linalg.norm(v)), 1e-9)

    def integrity(self):
        lab, d, r = self.lab, self.lab.data, self.rec
        lost = abs((d.time - self.t0) - self.ticks * DT) > 1e-6  # MuJoCo resets a diverged world and its clock
        return dict(max_pair_force_N=round(r.max_pair, 1), max_contact_force_N=round(r.max_contact, 1), max_body_speed_mps=round(r.max_speed, 2), max_speed_body=r.max_speed_body,
                    deepest_player_overlap_m=round(-r.pair_depth, 4), deepest_wall_overlap_m=round(-r.wall_depth, 4),
                    solver_warnings=int(sum(w.number for w in d.warning)), world_reset=bool(lost),
                    applied_forces=bool(np.any(d.xfrc_applied) or np.any(d.qfrc_applied)), friction=round(self.mu, 3), seconds=round(self.t, 2))


# ------------------------------------------------------------------ player scripts
def charge(w, run, side=0.0, limit=6.0):
    """Run (or walk) at the zombie, aimed `side` metres off its axis, until the first contact force. False if it never came."""
    sp = w.P["run_speed" if run else "walk_speed"]
    for _ in range(int(limit / DT)):
        to, dist = w.rel()
        n = to / dist
        aim = n + side * np.array([-n[1], n[0]]) / max(dist, 1.0)
        v = sp * aim / np.linalg.norm(aim)
        com = w.rec.rows.get("com", [])
        pre = (com[-1] - com[-2])[:2] if len(com) > 1 else np.zeros(2)
        w.watch, w.rec.pair_impulse[:] = True, 0
        was = dict(fallen=bool(w.ticks and w.f["fallen"]) and not w.info.crawler, head=float(w.lab.data.site_xpos[w.info.head_site][2] / w.info.head_rest),
                   feet=(w.f["fz"][[3, 4]] / w.info.weight).round(2).tolist() if w.ticks else None)
        w.tick(v, run)
        if w.touching:
            w.hit = dict(i=w.ticks - 1, dir=n, com=w.first_com, v_pre=float(pre @ n) / DT, v=v, **was)
            return True
    w.watch = False
    return False


def hover(w, gap):
    """Keys for staying `gap` metres from the zombie: follow it when it is knocked away, step back when it comes close."""
    to, dist = w.rel()
    return to / dist * np.clip(4.0 * (dist - gap), -w.P["walk_speed"], w.P["run_speed"])


def press_and_leave(w, rng, run_away=True, spread=1.0, legacy=False):
    """Keep pushing for 0.25 s after first contact, then run clear and let go of the keys."""
    for _ in range(int(PRESS_S / DT)):
        w.tick(w.hit["v"], w.hit.get("run", True))
    to, _ = w.rel()
    a = np.arctan2(-to[1], -to[0]) + rng.uniform(-spread, spread)
    v = w.P["run_speed"] * np.array([np.cos(a), np.sin(a)])
    p = w.lab.player_xy()
    if np.max(np.abs(p + v * RETREAT_S)) > 11.0:  # would end in a wall: leave toward the middle, along the wall
        c = -p / max(np.linalg.norm(p), 1e-6)
        s = np.sign(c @ np.array([-v[1], v[0]])) or 1.0
        v = v + s * np.array([-v[1], v[0]])
        v *= w.P["run_speed"] / np.linalg.norm(v)
    leave(w, v, run_away, 0.0 if legacy else 2.0)


def leave(w, v, run=True, more=2.0):
    """Run with keys v for 1.1 s. If the zombie is still at arm's length then (it stood in the way), straight away from it for up to
    `more` seconds: the recovery clock starts when the zombie has space, or a player still leaning on it would count as reached."""
    i0 = w.ticks
    for _ in range(int(round(RETREAT_S / DT))):
        w.tick(v, run)
    for _ in range(int(round(more / DT))):
        to, dist = w.rel()
        if dist > w.info.contact_r + 0.5:
            break
        p, away = w.lab.player_xy(), -to / dist
        if np.max(np.abs(p + away)) > 11.5:  # cornered: slide along the wall toward the middle
            away = away - p / max(np.linalg.norm(p), 1e-6)
        w.tick(w.P["run_speed"] * away / max(np.linalg.norm(away), 1e-6), True)
    w.hit["clear_s"] = (w.ticks - i0) * DT


def recovery(w, limit=LIMIT, extra=0.0, legacy=False, brake_hard=False):
    """The player stands clear. Time to stable support and to renewed pursuit, both from now. Legacy: the looser rules of encounter_eval.py."""
    I, i0, hit = w.info, w.ticks, w.hit["i"]
    com0, p0 = w.f["com"][:2].copy(), w.lab.player_xy()
    origin = com0  # its own travel counts from here, or from where it last stood up
    gap, apart = w.f["dist"], legacy or w.f["dist"] > I.contact_r
    t_up = t_go = t_near = None
    on, again = I.crawler, 0  # on: has stood for 0.5 s since the hit and neither fallen nor been off its feet since
    done, keep = 0, int(round((0.0 if legacy or I.crawler else KEEP_S) / DT))
    k, loose = int(round(I.rules.hold_s / DT)), 10**9 if legacy else int(round(LOOSE_S / DT))
    for _ in range(int(round((limit + I.rules.hold_s + KEEP_S + extra) / DT))):
        w.tick((0, 0), brake_hard)
        t = (w.ticks - i0) * DT
        com, p = w.f["com"][:2], w.lab.player_xy()
        if not I.crawler:
            if on and (w.f["fallen"] or w.off >= loose):
                again += w.f["fallen"]
                on = False
                if done < max(keep, 1):  # it did not last: the clock runs on
                    t_go = None
            elif not on and w.up_from is not None and w.ticks - max(w.up_from, hit) >= k:
                on = True
                t_up = max(t - I.rules.hold_s, 0.0) if t_up is None else t_up
                if w.up_from >= i0 and not legacy:
                    origin = w.rec.rows["com"][w.up_from][:2]
        apart |= w.f["dist"] > I.contact_r
        near = w.f["dist"] < I.contact_r and apart
        closed = lambda c: np.linalg.norm(p - c) - np.linalg.norm(p - com) >= 1.0 or near
        if legacy:
            near = np.linalg.norm(p - com) < I.contact_r
            closed = lambda c: np.linalg.norm(p0 - c) - np.linalg.norm(p - com) >= 1.0 or near
        if t <= limit:
            if t_near is None and closed(com0):
                t_near = t
            if t_go is None and on and (legacy or I.crawler or w.f["standing"]) and closed(origin):
                t_go, done = t, 0
        if t_go is not None:
            done += 1
            if done > keep + extra / DT:
                break
        elif t > limit + I.rules.hold_s:
            break
    if t_up is not None and t_up > limit:
        t_up = None
    return dict(got_clear=bool(gap > I.contact_r), gap_when_clear_m=round(gap, 2), clear_after_s=round(w.hit["clear_s"], 2), support_s=None if t_up is None else round(t_up, 2), pursuit_s=None if t_go is None else round(t_go, 2),
                closed_1m_any_posture_s=None if t_near is None else round(t_near, 2), fell_again=int(again))


# ------------------------------------------------------------------ conditions
def c_pursue(w, rng, trial, extra=1.0):
    yaw, bearing = rng.uniform(-np.pi, np.pi, 2)
    w.place((0, 0), yaw, (6 * np.cos(bearing), 6 * np.sin(bearing)))
    I = w.info
    scaled = 3.0 + 1.5 * (6 - I.contact_r) / max(w.speed, 0.05)
    reached = close = touched = None
    fell, path, prev = False, 0.0, np.zeros(2)
    for _ in range(int((max(LIMIT, scaled) + 3.0) / DT)):
        w.tick()
        p = w.f["com"][:2]
        path += float(np.linalg.norm(p - prev)) if reached is None and w.ticks > 1 else 0.0
        prev = p.copy()
        fell |= w.f["fallen"] and not I.crawler
        if w.touching and touched is None:
            touched = w.t
        if w.f["dist"] < I.contact_r:
            close = w.t if close is None else close
            if reached is None and w.on_feet():
                reached = w.t
        if reached is not None and w.t > reached + extra and (touched is not None or w.t > reached + 3.0):
            break
        if reached is None and w.t > max(LIMIT, scaled):
            break
    off = float(np.degrees((bearing - yaw + np.pi) % (2 * np.pi) - np.pi))
    r = lambda x: None if x is None else round(x, 2)
    return dict(bearing_deg=round(off), reached_s=r(reached), reached_any_posture_s=r(close), scaled_limit_s=round(scaled, 1), touched_s=r(touched), fell=bool(fell), progress_m=r(6 - w.f["dist"]), path_m=r(path))


def c_chase(w, rng, trial, extra=1.0):
    """Circle it, reverse, run round behind it, stop."""
    yaw, a = rng.uniform(-np.pi, np.pi, 2)
    d0 = rng.uniform(3.0, 4.0)
    w.place((0, 0), yaw, (d0 * np.cos(a), d0 * np.sin(a)))
    I, sgn = w.info, rng.choice([-1.0, 1.0])
    ring = max(2.5, I.contact_r + 1.5)
    err, toward, fell, t_stop, caught = [], [], False, None, 0
    reached = None
    limit = None
    while True:
        to, dist = w.rel()
        out = -to / dist
        tan = np.array([-out[1], out[0]]) * sgn
        run, t = False, w.t
        if t < 5:
            v = 1.5 * tan + 1.2 * (ring - dist) * out
        elif t < 9:
            v = -1.5 * tan + 1.2 * (ring - dist) * out
        elif t_stop is None:
            run = True
            v = -3.5 * tan + 1.5 * (ring + 0.5 - dist) * out
            x = w.f["pel_x"][:2]
            behind = float(out @ x) / max(np.linalg.norm(x), 1e-6) < -0.75
            if dist > ring - 0.3 and (behind and t > 9.3 or t > 13) or t > 16:
                t_stop = t
                limit = max(LIMIT, 3.0 + 1.5 * max(dist - I.contact_r, 0) / max(w.speed, 0.05))
                stop_dist = dist
        if t_stop is not None:
            v, run = np.zeros(2), False
        else:
            cap = w.P["run_speed" if run else "walk_speed"]
            s = np.linalg.norm(v)
            v = v * min(1.0, cap / max(s, 1e-9))
            p = w.lab.player_xy()
            if np.abs(p).max() > 9.5:
                v = -p / np.linalg.norm(p) * max(min(s, cap), 1.0)
        w.tick(v, run)
        fell |= w.f["fallen"] and not I.crawler
        to, dist = w.rel()
        n = -to / dist
        if t_stop is None:
            x = w.f["pel_x"][:2]
            err.append(np.degrees(np.arccos(np.clip(float(n @ x) / max(np.linalg.norm(x), 1e-6), -1, 1))))
            toward.append(float(w.lab.data.qvel[w.lab.root_v : w.lab.root_v + 2] @ n))
            caught += dist < I.contact_r
        else:
            if reached is None and dist < I.contact_r and w.on_feet():
                reached = w.t - t_stop
            if (reached is not None and w.t - t_stop > reached + extra) or w.t - t_stop > limit:
                break
    return dict(reached_after_stop_s=None if reached is None else round(reached, 2), stop_distance_m=round(stop_dist, 2), limit_s=round(limit, 1), fell=bool(fell),
                heading_error_deg=round(float(np.mean(err)), 1), speed_toward_mps=round(float(np.mean(toward)), 2), caught_while_moving=bool(caught > 0))


def c_sidestep(w, rng, trial, extra=0.0):
    """It walks at the player, who runs round to one side by about 50 degrees and stops. Does its head go before its hips?"""
    I, a = w.info, rng.uniform(-np.pi, np.pi)
    d0 = 3.0 * I.size + 2.0 * w.speed
    w.place((0, 0), a + rng.uniform(-0.3, 0.3), (d0 * np.cos(a), d0 * np.sin(a)))
    for _ in range(int(rng.uniform(1.5, 2.5) / DT)):
        w.tick()
    w.side = w.ticks, float(rng.choice([-1.0, 1.0]))
    out0 = None
    for _ in range(int(1.2 / DT)):
        to, dist = w.rel()
        out = -to / dist
        out0 = out if out0 is None else out0
        if out @ out0 < np.cos(np.radians(30)):  # the rest is the distance it takes to stop
            break
        w.tick(w.P["run_speed"] * w.side[1] * np.array([-out[1], out[0]]), True)
    for i in range(int((3.0 + extra) / DT)):
        w.tick((0, 0), i * DT < 0.8)
    return dict(player_ran_round_deg=round(float(np.degrees(np.arccos(np.clip(out @ out0, -1, 1))))), fell=any(w.rec.rows["fallen"]))


def c_rise(w, rng, trial, extra=0.0):
    a = rng.uniform(-np.pi, np.pi)
    pose = w.heap(rng, (3 * np.cos(a), 3 * np.sin(a)))
    I = w.info
    origin = w.lab.zombie_com()[:2]
    first = t_up = go = None
    lasted, relapses, peak = False, 0, 0.0
    hold = I.rules.hold_s
    end = LIMIT + hold
    while w.t < end - 1e-9:
        w.tick()
        t, com, p = w.t, w.f["com"][:2], w.lab.player_xy()
        peak = max(peak, float(w.f["head"][2]) / I.head_rest)
        if not I.crawler:
            if t_up is not None and (w.f["fallen"] or not lasted and t >= t_up + hold + 2.5 - 1e-9 and np.mean(w.rec.rows["standing"][-25:]) <= 0.8):
                t_up = go = None  # it did not last: try again within the time left
                lasted, relapses, end = False, relapses + 1, LIMIT + hold
            if t_up is None and w.on_feet() and t - hold <= LIMIT:
                t_up = t - hold
                first = t_up if first is None else first
                origin = w.rec.rows["com"][w.up_from][:2]
                end = max(t + 2.5, min(t + 5.0, LIMIT + 5.0))
            lasted |= t_up is not None and t >= t_up + hold + 2.5 - 1e-9
        if go is None and (I.crawler and t <= LIMIT or t_up is not None and w.f["standing"]) and (np.linalg.norm(p - origin) - np.linalg.norm(p - com) >= 1.0 or w.f["dist"] < I.contact_r):
            go = t
        if go is not None and (I.crawler or lasted):
            break
    r = lambda x: None if x is None else round(x, 2)
    return dict(start=pose, first_up_s=r(first), rose_s=r(t_up) if lasted else None, relapses=relapses, reengaged_s=r(go) if lasted or I.crawler else None, peak_head_fraction=round(peak, 2))


def c_encounter(w, rng, trial, run, offset, legacy=False, extra=0.0):
    a = rng.uniform(-np.pi, np.pi)
    w.place((0, 0), a + rng.uniform(-0.4, 0.4), (6 * np.cos(a), 6 * np.sin(a)))
    I = w.info
    side = rng.choice([-1.0, 1.0]) * offset * (1.0 if legacy else (I.half_width + I.player_r) / 0.48)
    for _ in range(int(np.ceil(rng.uniform(1.0, 2.5) / DT - 1e-9))):  # which foot is loaded at the hit varies
        w.tick((0, 0), run and legacy)
    if not charge(w, run, side):
        return dict(contact=False)
    w.hit["run"] = run
    press_and_leave(w, rng, run_away=run if legacy else True, legacy=legacy)
    h, imp = w.hit, w.rec.pair_impulse.copy()
    rec = recovery(w, extra=extra, legacy=legacy, brake_hard=run and legacy)
    return dict(contact=True, fell_before_hit=not I.crawler and any(w.rec.rows["fallen"][: h["i"]]), **hit_result(w, h, imp), **rec)


def hit_result(w, h, imp):
    I, tr = w.info, {k: np.array(w.rec.rows[k][h["i"] :]) for k in ("com", "head", "fallen", "fz")}
    com = tr["com"][:, :2]
    along = (com[: int(1.5 / DT)] - h["com"]) @ h["dir"]
    vel = np.diff(com[: int(0.6 / DT)] @ h["dir"]) / DT
    low = (tr["fz"][: int(2.0 / DT), [0, 1, 5, 6]].sum(1) / I.weight > 0.1).any()
    down = h["fallen"]
    fell = bool(tr["fallen"].any()) and not I.crawler and not down
    return dict(head_at_hit=round(h["head"], 2), down_at_hit=down, feet_load_at_hit=h["feet"], impulse_Ns=round(float(imp[:2] @ h["dir"]), 1), impulse_side_Ns=round(float(imp[1] * h["dir"][0] - imp[0] * h["dir"][1]), 1),
                v_before_mps=round(h["v_pre"], 2), v_peak_after_mps=round(float(vel.max()), 2) if len(vel) else None, knockback_m=round(max(float(along.max()), 0.0), 2),
                fell=fell, saved=bool(not fell and not down and not I.crawler), hand_or_knee_down=bool(low and not fell and not I.crawler), lowest_head_fraction=round(float(tr["head"][:, 2].min() / I.head_rest), 2))


def c_hit_rising(w, rng, trial, extra=0.0):
    """Knock it down (up to five charges), then charge again: even trials while it is still down, odd ones when it is halfway up."""
    a = rng.uniform(-np.pi, np.pi)
    w.place((0, 0), a + rng.uniform(-0.4, 0.4), (5 * np.cos(a), 5 * np.sin(a)))
    I = w.info
    for _ in range(int(rng.uniform(0.8, 1.6) / DT)):
        w.tick()
    want = "still down" if trial % 2 == 0 or I.crawler else "halfway up"
    room = I.contact_r + 0.5  # run-up: it has to come soon after the fall, or a quick riser is already standing
    hits, down, first_down = 0, False, False
    while hits < 5 and not down:
        if not charge(w, True, rng.uniform(-0.2, 0.2)):
            break
        hits += 1
        first_down = first_down or w.hit["fallen"]
        i = w.hit["i"]
        for _ in range(int(PRESS_S / DT)):
            w.tick(w.hit["v"], True)
        for _ in range(int(1.6 / DT)):  # stay close behind it
            down = I.crawler or any(w.rec.rows["fallen"][i:])
            if down and w.rel()[1] > room - 0.15:
                break
            w.tick(hover(w, room), True)
    if not down:
        return dict(knocked_down=False, first_hits=hits)
    wait = rng.uniform(0.0, 0.3)
    hz = [w.f["head"][2]]
    for k in range(int(8 / DT)):
        vz = (hz[-1] - hz[max(len(hz) - 6, 0)]) / (DT * max(min(len(hz) - 1, 5), 1))
        if want == "still down" and k * DT >= wait:
            break
        if want == "halfway up" and (hz[-1] + 0.45 * max(vz, 0.0) > 0.62 * I.head_rest):  # about where it will be when the player arrives
            break
        w.tick(hover(w, room), True)
        hz.append(w.f["head"][2])
    if not charge(w, True, rng.uniform(-0.1, 0.1)):
        return dict(knocked_down=True, first_hits=hits, wanted=want, contact=False)
    w.hit["run"] = True
    h, i = w.hit, w.hit["i"]
    k = int(I.rules.hold_s / DT)
    stage = "no legs" if I.crawler else "standing" if all(w.rec.rows["standing"][max(i - k, 0) : i]) else "down" if h["fallen"] else "halfway"
    press_and_leave(w, rng)
    imp = w.rec.pair_impulse.copy()
    r = recovery(w, extra=extra)
    return dict(knocked_down=True, was_down_before_any_hit=bool(first_down), first_hits=hits, wanted=want, contact=True, stage_at_hit=stage, head_at_hit=round(h["head"], 2), impulse_Ns=round(float(imp[:2] @ h["dir"]), 1), **r)


def c_pinned(w, rng, trial, extra=0.0):
    """Back to a wall, pushed into it for 2 s, then released."""
    I, k = w.info, int(rng.integers(4))
    n = np.array([[-1, 0], [1, 0], [0, -1], [0, 1]], float)[k]  # from the wall into the room
    tan = np.array([-n[1], n[0]])
    along = rng.uniform(-6, 6)
    xy = -n * (12.0 - max(I.trunk_r, 0.12) - 0.35) + tan * along
    yaw = np.arctan2(n[1], n[0]) + rng.uniform(-0.5, 0.5)
    p = xy + n * (I.contact_r + 1.2) + tan * rng.uniform(-0.2, 0.2)
    w.place(xy, yaw, p)
    run = trial % 2 == 1
    for _ in range(int(0.3 / DT)):
        w.tick()
    if not charge(w, run, 0.0):
        return dict(contact=False)
    sp = w.P["run_speed" if run else "walk_speed"]
    wall = 0
    for _ in range(int(2.0 / DT)):
        to, dist = w.rel()
        v = -n * 0.9 + 0.5 * to / dist
        w.tick(sp * v / np.linalg.norm(v), run)
        wall += w.f["wall"] > 0
    i0 = w.ticks
    a = np.arctan2(n[1], n[0]) + rng.uniform(-0.6, 0.6)
    v = w.P["run_speed"] * np.array([np.cos(a), np.sin(a)])
    leave(w, v)
    ex = np.array(w.rec.rows["com"][i0 : i0 + 25])[:, :2]
    eject = float((np.linalg.norm(np.diff(ex, axis=0), axis=1) / DT).max())
    beyond = float(max(np.abs(w.lab.data.xipos[w.lab.zombie_bodies][:, :2]).max(), np.abs(np.array(w.rec.rows["com"])[:, :2]).max()) - 12.0)
    r = recovery(w, extra=extra)
    down = w.hit["fallen"]
    fell = not I.crawler and not down and any(w.rec.rows["fallen"][w.hit["i"] :])
    return dict(contact=True, down_at_hit=bool(down), push="run" if run else "walk", wall_contact_fraction=round(wall / int(2.0 / DT), 2), fell=bool(fell), speed_after_release_mps=round(eject, 2), through_wall=beyond > 0, **r)


def run_trial(w: World, cond: str, trial: int, limbs=None, legacy=False, extra=None):
    seed = (20_000 if legacy else SEED0) + trial
    rng = np.random.default_rng(seed)
    if legacy:  # the old scripts' order of random draws, nominal friction
        w.friction = None
    lim = list(w.base_limbs)
    base = cond
    if cond.startswith("limbs:"):
        _, what, base = cond.split(":")
        name, v = what.split("=")
        lim[("l_arm", "r_arm", "l_leg", "r_leg").index(name)] = float(v)
    w.hit = None
    w.reset(rng, lim, seed)
    w.keys = None
    w.watch = False
    kw = {} if extra is None else dict(extra=extra)
    if base in ENCOUNTERS:
        row = c_encounter(w, rng, trial, *ENCOUNTERS[base], legacy=legacy, **kw)
    else:
        row = dict(pursue=c_pursue, chase_moving=c_chase, sidestep=c_sidestep, rise=c_rise, hit_while_rising=c_hit_rising, pinned=c_pinned)[base](w, rng, trial, **kw)
    if base in ("pursue", "rise"):
        tr = w.rec.arrays()
        n = len(tr["t"])
        row["effort"] = effort(tr, w.info, walking_mask(tr, w.info) if base == "pursue" else np.arange(n) < (n if row["rose_s"] is None else max(int(round(row["rose_s"] / DT)), 5)))
    row = dict(trial=trial, **row, **w.integrity())
    if row["world_reset"]:  # MuJoCo put the body back on its feet: nothing after that counts
        raise RuntimeError("the simulation diverged and MuJoCo reset the world")
    if base in ENCOUNTERS and row["contact"] and not w.on_frame:
        com = np.array(w.rec.rows["com"])[w.hit["i"] :, :2]
        real, ctl = (com - w.hit["com"]) @ w.hit["dir"], w.without_contact(w.hit)
        k = min(len(real), len(ctl))
        j = int(np.argmax(real[:k]))
        row["pushed_beyond_control_m"] = round(float(real[j] - ctl[j]), 2)
    motion = None
    if base == "pursue":
        tr = w.rec.arrays()
        motion = dict(gait(tr, w.info), approach=approach(tr, w.info), crawl=crawl(tr, w.info) if w.info.crawler else None)
    elif base == "sidestep":
        motion = head_turn(w.rec.arrays(), w.info, *w.side)
    elif base in ENCOUNTERS and row["contact"] and row["fell"]:
        motion = fall(w.rec.arrays(), w.info, w.hit["i"])
    elif base == "rise" and row["rose_s"] is not None:
        motion = rise(w.rec.arrays(), w.info, 0, max(int(round(row["rose_s"] / DT)), 2))
    return row, motion


# ------------------------------------------------------------------ process pool
_W: dict = {}
_CFG: dict = {}


def _init(cfg):
    _CFG.update(cfg)


def _job(task):
    body, cond, trial = task
    if body not in _W:
        c = _CFG
        _W[body] = World(c["ref"], body, c["speed"], c["lean"], c["reach"], c["limbs"], c["passive"], Rules.legacy() if c["legacy"] else None, vigour=c["vigour"], lurch=c["lurch"], style=c["style"], neck=c["neck"])
    try:
        return task, *run_trial(_W[body], cond, trial, legacy=_CFG["legacy"])
    except Exception as e:  # a broken trial is a failure in the table, not a missing row
        import traceback

        return task, dict(trial=trial, error=f"{type(e).__name__}: {e}", trace=traceback.format_exc()), None


# ------------------------------------------------------------------ summaries
def quantiles(values, n, limit=LIMIT):
    """Median and 95th percentile over n trials; a missing value counts as longer than the limit."""
    if n == 0:
        return dict(median=None, p95=None)
    x = sorted(v for v in values if v is not None) + [np.inf] * (n - sum(v is not None for v in values))
    mid = (x[(n - 1) // 2] + x[n // 2]) / 2
    f = lambda v: round(float(v), 2) if np.isfinite(v) else f">{limit:g}"
    return dict(median=f(mid), p95=f(x[int(np.ceil(0.95 * n)) - 1]))


def finite(v):
    """For the file: JSON has no infinity and no NaN."""
    if isinstance(v, dict):
        return {k: finite(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [finite(x) for x in v]
    if isinstance(v, (float, np.floating)) and not np.isfinite(v):
        return None if np.isnan(v) else "never"
    return v


def verdict(k, n, target):
    return None if n == 0 else dict(rate=round(k / n, 3), target=target, met=bool(k / n >= target - 1e-9))


def worst(rows):
    r = [x for x in rows if "max_pair_force_N" in x]
    if not r:
        return {}
    top = max(r, key=lambda x: x["max_body_speed_mps"])
    return dict(max_pair_force_N=max(x["max_pair_force_N"] for x in r), max_contact_force_N=max(x["max_contact_force_N"] for x in r),
                max_body_speed_mps=top["max_body_speed_mps"], max_speed_body=top["max_speed_body"],
                deepest_player_overlap_m=max(x["deepest_player_overlap_m"] for x in r), deepest_wall_overlap_m=max(x["deepest_wall_overlap_m"] for x in r),
                solver_warnings=sum(x["solver_warnings"] for x in r), world_resets=sum(x["world_reset"] for x in r), applied_forces=sum(x["applied_forces"] for x in r))


def summarise(cond, rows, crawler):
    base = cond.split(":")[-1]
    n_all = len(rows)
    errors = [x for x in rows if "error" in x]
    rows = [x for x in rows if "error" not in x]
    n = n_all  # a crashed trial stays in the denominator
    some = lambda k, rr=rows: [x[k] for x in rr if x.get(k) is not None]
    s = dict(trials=n_all)
    if base == "pursue":
        s.update(reached_12s=sum(v <= LIMIT for v in some("reached_s")), reached_12s_any_posture=sum(v <= LIMIT for v in some("reached_any_posture_s")), reached_scaled_limit=sum(x["reached_s"] is not None and x["reached_s"] <= x["scaled_limit_s"] for x in rows),
                 scaled_limit_s=max(some("scaled_limit_s"), default=None), touched=len(some("touched_s")), fell=sum(x["fell"] for x in rows),
                 behind=f'{sum(x["reached_s"] is not None and x["reached_s"] <= LIMIT for x in rows if abs(x["bearing_deg"]) > 120)}/{sum(abs(x["bearing_deg"]) > 120 for x in rows)}',
                 reach_s=quantiles([v if v <= LIMIT else None for v in some("reached_s")], n), mean_progress_m=round(float(np.mean(some("progress_m") or [0])), 2))
        s["target"] = verdict(s["reached_12s"], n, TARGETS["pursue"])
    elif base == "chase_moving":
        s.update(reached_after_stop=len(some("reached_after_stop_s")), fell=sum(x["fell"] for x in rows), caught_while_moving=sum(x["caught_while_moving"] for x in rows),
                 reach_s=quantiles(some("reached_after_stop_s"), n), heading_error_deg=round(float(np.median(some("heading_error_deg") or [np.nan])), 1), speed_toward_mps=round(float(np.median(some("speed_toward_mps") or [np.nan])), 2))
        s["target"] = verdict(s["reached_after_stop"], n, TARGETS["pursue"])
    elif base == "sidestep":
        s.update(fell=sum(x["fell"] for x in rows), player_ran_round_deg=float(np.median(some("player_ran_round_deg") or [np.nan])))
    elif base == "rise":
        again = sum(v <= LIMIT for v in some("reengaged_s"))
        s.update(rose=None if crawler else len(some("first_up_s")), stayed_up=None if crawler else len(some("rose_s")), relapses=None if crawler else sum(some("relapses")), reengaged_12s=again,
                 rise_s=None if crawler else quantiles(some("rose_s"), n), reengage_s=quantiles(some("reengaged_s"), n, LIMIT if crawler else LIMIT + 5),
                 by_start={p: f'{sum((x["reengaged_s"] if crawler else x["rose_s"]) is not None for x in rows if x["start"] == p)}/{sum(x["start"] == p for x in rows)}' for p in ("face down", "face up", "side")},
                 median_peak_head_fraction=round(float(np.median(some("peak_head_fraction") or [np.nan])), 2))
        s["target"] = verdict(again, n, TARGETS["fell"])
    elif base in ENCOUNTERS:
        r = [x for x in rows if x["contact"]]
        falls, saves, down = [x for x in r if x["fell"]], [x for x in r if x["saved"]], [x for x in r if x["down_at_hit"]]
        ok = lambda rr: sum(x["pursuit_s"] is not None for x in rr)
        soon = lambda rr, lim: sum(x["pursuit_s"] is not None and x["pursuit_s"] + x["clear_after_s"] <= lim + 1e-9 for x in rr)  # from the end of the push
        s.update(contacts=len(r), missed=n - len(r), already_down_at_hit=len(down), fell_before_hit=sum(x["fell_before_hit"] for x in r), fell=len(falls), saved=len(saves), saved_with_hand_or_knee_down=sum(x["hand_or_knee_down"] for x in saves),
                 renewed_pursuit=ok(r), timeouts=len(r) - ok(r), renewed_after_fall=ok(falls), renewed_after_save=ok(saves), renewed_within_4s_of_release_after_save=soon(saves, 4.0), renewed_within_12s_of_release_after_fall=soon(falls, 12.0),
                 support_s=None if crawler else quantiles(some("support_s", r), len(r)), pursuit_s=quantiles(some("pursuit_s", r), len(r)), pursuit_s_after_fall=quantiles(some("pursuit_s", falls), len(falls)),
                 closed_1m_any_posture=len(some("closed_1m_any_posture_s", r)), fell_again_later=sum(x["fell_again"] > 0 for x in r), player_never_got_clear=sum(not x["got_clear"] for x in r))
        for k in ("knockback_m", "pushed_beyond_control_m", "impulse_Ns", "v_before_mps", "v_peak_after_mps"):
            x = some(k, r)
            s[k] = dict(median=round(float(np.median(x)), 2), min=min(x), max=max(x)) if x else None
        if crawler:
            s["target"] = verdict(soon(r, 12.0), len(r), TARGETS["fell"])
        else:
            s["target_saves_within_4s"] = verdict(s["renewed_within_4s_of_release_after_save"], len(saves), TARGETS["saved"])
            s["target_falls_within_12s"] = verdict(s["renewed_within_12s_of_release_after_fall"], len(falls), TARGETS["fell"])
    elif base == "hit_while_rising":
        r = [x for x in rows if x.get("contact")]
        s.update(knocked_down=sum(x["knocked_down"] for x in rows), never_knocked_down=sum(not x["knocked_down"] for x in rows), second_hits=len(r),
                 stage_at_hit={k: sum(x["stage_at_hit"] == k for x in r) for k in sorted({x["stage_at_hit"] for x in r})},
                 renewed_pursuit=len(some("pursuit_s", r)), timeouts=len(r) - len(some("pursuit_s", r)),
                 renewed_by_stage={k: f'{sum(x["pursuit_s"] is not None for x in r if x["stage_at_hit"] == k)}/{sum(x["stage_at_hit"] == k for x in r)}' for k in sorted({x["stage_at_hit"] for x in r})},
                 support_s=None if crawler else quantiles(some("support_s", r), len(r)), pursuit_s=quantiles(some("pursuit_s", r), len(r)))
        s["target"] = verdict(s["renewed_pursuit"], len(r), TARGETS["fell"])
    elif base == "pinned":
        r = [x for x in rows if x["contact"]]
        s.update(contacts=len(r), missed=n - len(r), held_against_wall_fraction=round(float(np.median(some("wall_contact_fraction", r) or [np.nan])), 2), already_down_at_hit=sum(x["down_at_hit"] for x in r), fell=sum(x["fell"] for x in r), through_wall=sum(x["through_wall"] for x in r), player_never_got_clear=sum(not x["got_clear"] for x in r),
                 speed_after_release_mps=dict(median=round(float(np.median(some("speed_after_release_mps", r) or [np.nan])), 2), max=max(some("speed_after_release_mps", r), default=None)),
                 renewed_pursuit=len(some("pursuit_s", r)), timeouts=len(r) - len(some("pursuit_s", r)), support_s=None if crawler else quantiles(some("support_s", r), len(r)), pursuit_s=quantiles(some("pursuit_s", r), len(r)))
        s["target"] = verdict(s["renewed_pursuit"], len(r), TARGETS["fell"])
    if base in ("pursue", "rise"):
        s["effort"] = pool_effort([x.get("effort") for x in rows])
    s.update(errors=len(errors), **worst(rows))
    return s


# ------------------------------------------------------------------ text
def fmt(v, nd=2):
    if v is None:
        return "-"
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, (list, tuple)):
        return " / ".join(fmt(x, nd) for x in v)
    if isinstance(v, dict):
        if "median" in v:
            hi = v.get("p95", v.get("max"))
            return f'{fmt(v["median"], nd)} ({fmt(hi, nd)})'
        return ", ".join(f"{k} {fmt(x, nd)}" for k, x in v.items()) or "-"
    if isinstance(v, float):
        return f"{v:.{nd}f}" if np.isfinite(v) else "never" if v > 0 else "-"
    return str(v)


SHORT = {"classic_heavy_shambler": "shambler", "one_sided_limper": "limper", "fast_aggressor_now": "aggressor", "fast_aggressor_film": "film runner"}


def show_range(t):
    if isinstance(t, dict):
        return ", ".join(f"{k} {show_range(v)}" for k, v in t.items())
    return " or ".join(map(show_range, t)) if isinstance(t[0], (list, tuple)) else f"{t[0]:g}..{t[1]:g}"


def print_effort(rows):
    """rows: (what it was doing, pooled effort)."""
    print(f'\n{"effort (median trial, worst)":34}{"peak W/kg":>16}{"mean W/kg":>11}{"over 15 W/kg":>14}{"fastest joint rad/s":>30}{"load on floor BW":>18}{"any contact N":>17}')
    for c, e in rows:
        print(f'{c:34}{fmt(e["power_peak_wkg"], 0):>16}{e["power_mean_wkg"]:>11.1f}{e["power_above_15_fraction"]:>14.0%}{fmt(e["joint_speed_peak_radps"], 0) + " " + e["fastest_joint"]:>30}{fmt(e["floor_force_peak_bw"], 1):>18}{fmt(e["contact_peak_N"], 0):>17}')
    print(f'  people: peak power {HUMAN["power_peak_wkg"]} W/kg; joints {HUMAN["joint_speed_peak_radps"]} rad/s; load {HUMAN["floor_force_peak_bw"]} body weights')


def print_crawl_film(f, targets):
    print(f'\ncrawl film score (1 = every measure inside the range of docs/film_crawl_targets.json): {fmt(f["score"])}, from {f["measured"]} of {f["of"]} measures')
    print(f'  {"measure":44}{"weight":>7}{"measured":>26}{"":4}{"target":14}{"points":>7}')
    for m in sorted((m for m in targets["metrics"] if m["id"] in f["rows"]), key=lambda m: -m["weight"] * (1 - f["rows"][m["id"]])):
        v = f["values"][m["id"]]
        text = " / ".join("-" if x is None else f"{x[0]:.0f}..{x[1]:.0f}" if isinstance(x, (list, tuple)) else fmt(x) for x in v) if isinstance(v, (list, tuple)) else fmt(v)
        print(f'  {m["label"][:43]:44}{m["weight"]:>7}{text:>26}{"":4}{show_range(f["ranges"][m["id"]]):14}{f["rows"][m["id"]]:>7.2f}')


def print_film(f, targets, asked):
    """Score per style, then every measure with the points it lost for the style that was asked for, or the nearest one."""
    order = [k for k in targets["styles"] if f["styles"][k]["score"] is not None]
    if not order:
        print("\nfilm score: nothing was measured")
        return
    print("\nfilm score (1 = every measure inside its range): " + ", ".join(f'{SHORT.get(k, k)} {f["styles"][k]["score"]:.2f}' for k in order) + "   (film runner needs 3 m/s, which today's controllers are not trained for)")
    near = f["nearest"]
    ref = STYLES[asked]["target"] if asked else near or order[0]
    top = f["styles"][near or ref]
    print((f'it moves most like: {SHORT.get(near, near)}' if near else "too little was measured to say which style it is nearest, or to compare these scores with others") + (f'; asked for: {asked}' if asked else "") + f'. Measured {top["measured"]} of {top["of"]} measures, {top["weight_measured"]:.0%} of the weight' + (f'; missing: {", ".join(f["missing"])}' if f["missing"] else ""))
    show = show_range
    print(f'  {"measure":34}{"weight":>7}{"measured":>17}{"":4}{"target, " + SHORT.get(ref, ref):36}' + "".join(f"{SHORT.get(k, k):>12}" for k in order))
    rows = [m for m in targets["metrics"] if m["id"] in f["styles"][ref]["rows"]]
    for m in sorted(rows, key=lambda m: -m["weight"] * (1 - f["styles"][ref]["rows"][m["id"]])):
        v = f["values"][m["id"]]
        print(f'  {m["label"][:33]:34}{m["weight"]:>7}{fmt(v, 2):>17}{"":4}{show(f["styles"][ref]["ranges"][m["id"]]):36}' + "".join(f'{fmt(f["styles"][k]["rows"].get(m["id"])):>12}' for k in order))


def print_crawl(c, name):
    print(f'\ncrawling ({name}): {c["seconds"]} s, {c["trials"]} of {c["trials_run"]} trials measured; pairs are left / right hand')
    if c["seconds"]:
        mid = lambda d, k=1.0, u="": f'{d["mean"] * k:.0f}{u} (5th to 95th percentile {d["p5"] * k:.0f} to {d["p95"] * k:.0f})'
        for label, text in (
            ("chest to the floor, spine low", f'{c["belly_down_fraction"]:.0%} of the time'), ("belly, chest or hips carrying load", f'{c["belly_loaded_fraction"]:.0%} of the time; the belly or chest itself {c["belly_itself_loaded_fraction"]:.0%}, otherwise the front of the hips'),
            ("airborne or on its stump", f'{c["airborne_or_on_stump_fraction"]:.0%} (airborne {c["airborne_fraction"]:.0%}, on its stump {c["on_stump_fraction"]:.0%}); held up on its hands {c["held_up_on_hands_fraction"]:.0%}; on its side or back {c["on_side_or_back_fraction"]:.0%}'),
            ("pelvis bounce", f'{c["pelvis_bounce_peak_to_peak_m"] * 100:.1f} cm peak to peak; {c["pelvis_bounces_per_s"]:.2f} rises of 2 cm or more per second'),
            ("trunk pitch (0 flat, 90 upright)", mid(c["trunk_pitch_deg"], 1, " degrees")), ("head height", mid(c["head_height_m"], 100, " cm") + f'; head on the floor {c["head_on_floor_fraction"]:.0%}'),
            ("pulls per minute", f'{fmt(c["pulls_per_min"], 0)}: {c["pull_pattern"]}' + (f' ({c["alternating_fraction"]:.0%} follow the other hand, {c["together_fraction"]:.0%} are both at once)' if c["alternating_fraction"] is not None else "") + f'; {c["empty_sweeps_per_min"]:.0f} sweeps a minute that move nothing'),
            ("taps without a pull, per minute", fmt(c["taps_per_min"], 0)), ("stroke of a pull over arm length", fmt(c["stroke_over_arm"]) + f'; usual stroke of the busier hand with its taps counted as none: {fmt(c["usual_stroke_over_arm"])}'), ("hand slip while loaded, m/s", fmt(c["hand_slip_mps"])),
            ("speed toward the player, m/s", f'{c["speed_toward_player_mps"]:.2f} overall; {fmt(c["speed_during_pull_mps"])} during a pull, {fmt(c["speed_during_reach_mps"])} during a reach; pulling {c["pulling_fraction"]:.0%} of the time; head first for {c["head_first_fraction"]:.0%} of the way')):
            print(f"  {label:36}{text}")
        if (p := c["near_player"])["seconds"]:
            print(f'  {"within reach of the player":36}not part of the verdict: {p["seconds"]} s; belly or hips loaded {p["belly"]:.0%}, airborne or on its stump {p["air"] + p["stump"]:.0%}, held up on its hands {p["held_up"]:.0%}, on its side or back {p["turned"]:.0%}')
        if "by_trial" in c:
            print(f'  {"verdict of each trial":36}{fmt(c["by_trial"])}')
    print(f'VERDICT: {c["verdict"]}' + (f' ({"; ".join(c["why"])})' if c["why"] else "") + f'\n  rule: {crawl_rules()}')


def print_crawl_limbs(rows):
    print(f'\n{"crawling with a weak arm":34}{"m/s":>6}{"belly or hips":>14}{"pulls/min l / r":>18}{"stroke l / r":>15}   verdict')
    for c, g in rows:
        print(f'{c:34}' + (f'{g["speed_toward_player_mps"]:>6.2f}{g["belly_loaded_fraction"]:>14.0%}{fmt(g["pulls_per_min"], 0):>18}{fmt(g["stroke_over_arm"]):>15}' if g["seconds"] else " " * 53) + f'   {g["verdict"]}' + (f' ({"; ".join(g["why"])})' if g["why"] else ""))


def print_body(name, info, S, motion, film, asked=None):
    print(f'\n=== {name}: {info["mass_kg"]} kg, head {info["rest_head_m"]} m, pelvis {info["rest_pelvis_m"]} m, contact radius {info["contact_radius_m"]} m' + (", no legs" if info["crawler"] else ""))
    base = lambda c: c.split(":")[-1]
    t = lambda v: "" if not v else f'{"PASS" if v["met"] else "FAIL"} ({v["rate"]:.0%} of {v["target"]:.0%})'
    walk = [(c, s) for c, s in S.items() if base(c) in ("pursue", "chase_moving")]
    if walk:
        print(f'\n{"pursuit":34}{"reached":>9}{"own limit":>11}{"touched":>9}{"behind":>8}{"falls":>7}{"time s, median (95%)":>23}   target')
        for c, s in walk:
            k = s["reached_12s"] if base(c) == "pursue" else s["reached_after_stop"]
            print(f'{c:34}{k:>5}/{s["trials"]:<3}{str(s.get("reached_scaled_limit", "-")):>11}{str(s.get("touched", "-")):>9}{s.get("behind", "-"):>8}{s["fell"]:>7}{fmt(s["reach_s"]):>23}   {t(s["target"])}')
    rs = [(c, s) for c, s in S.items() if base(c) == "rise"]
    if rs:
        print(f'\n{"rise from a heap":34}{"rose":>9}{"stayed":>8}{"re-engaged":>12}{"rise s, median (95%)":>23}   by start; target')
        for c, s in rs:
            print(f'{c:34}{("n/a" if s["rose"] is None else str(s["rose"]) + "/" + str(s["trials"])):>9}{fmt(s["stayed_up"]):>8}{str(s["reengaged_12s"]) + "/" + str(s["trials"]):>12}{fmt(s["rise_s"]):>23}   {fmt(s["by_start"])}; {t(s["target"])}')
    en = [(c, s) for c, s in S.items() if base(c) in ENCOUNTERS]
    if en:
        print(f'\n{"encounter":18}{"hits":>5}{"was down":>9}{"fell":>5}{"saved":>6}{"pursues":>9}{"timeout":>8}{"knock-back m":>14}{"over control":>14}{"impulse Ns":>14}{"standing s":>15}{"pursuit s (95%)":>17}   targets')
        for c, s in en:
            tg = t(s["target"]) if s.get("target") else f'saves in 4 s: {t(s.get("target_saves_within_4s")) or "none"}; falls in 12 s: {t(s.get("target_falls_within_12s")) or "none"}'
            print(f'{c:18}{s["contacts"]:>5}{s["already_down_at_hit"]:>9}{s["fell"]:>5}{s["saved"]:>6}{str(s["renewed_pursuit"]) + "/" + str(s["contacts"]):>9}{s["timeouts"]:>8}{fmt(s["knockback_m"]):>14}{fmt(s["pushed_beyond_control_m"]):>14}{fmt(s["impulse_Ns"], 0):>14}{fmt(s["support_s"]):>15}{fmt(s["pursuit_s"]):>17}   {tg}')
    for c, h in motion.get("turning", {}).items():
        lead = f'the head leads the hips by {h["head_lead_s"]:.2f} s' if h["head_lead_s"] is not None else f'head lead not measured: {h["not_measured_because"]}'
        print(f'\n{c}: {lead} (usable {h["usable"]}/{h["trials"]}, half turned after {fmt(h["head_half_turn_s"])} s head, {fmt(h["pelvis_half_turn_s"])} s hips), falls {S[c]["fell"]}')
    if motion.get("falling"):
        f = motion["falling"]["all"]
        print(f'\nfalls after a hit: {f["falls"]}; the trunk came down within 5 s in {f["trunk_came_down"]}' + (f', {fmt(f["stagger_s"])} s after first contact, a hand down first in {f["braced_with_hand_fraction"]:.0%} of those' if f["trunk_came_down"] else ""))
    if "hit_while_rising" in S:
        s = S["hit_while_rising"]
        print(f'\nhit_while_rising  knocked down {s["knocked_down"]}/{s["trials"]}, second hits {s["second_hits"]}, pursues again {s["renewed_pursuit"]}/{s["second_hits"]} [{fmt(s["renewed_by_stage"])}], timeouts {s["timeouts"]}, pursuit s {fmt(s["pursuit_s"])}   {t(s["target"])}')
    if "pinned" in S:
        s = S["pinned"]
        print(f'pinned            hits {s["contacts"]}/{s["trials"]}, on the wall {fmt(s["held_against_wall_fraction"])} of the push, was down {s["already_down_at_hit"]}, fell {s["fell"]}, through the wall {s["through_wall"]}, speed after release {fmt(s["speed_after_release_mps"])} m/s, pursues again {s["renewed_pursuit"]}/{s["contacts"]}, pursuit s {fmt(s["pursuit_s"])}   {t(s["target"])}')
    print(f'\n{"integrity":34}{"player force N":>15}{"any contact N":>15}{"body speed m/s":>22}{"overlap m":>11}{"warnings":>10}{"resets":>8}{"errors":>8}')
    for c, s in S.items():
        if "max_pair_force_N" in s:
            print(f'{c:34}{s["max_pair_force_N"]:>15.0f}{s["max_contact_force_N"]:>15.0f}{fmt(s["max_body_speed_mps"], 1) + " " + str(s["max_speed_body"]):>22}{s["deepest_player_overlap_m"]:>11.3f}{s["solver_warnings"]:>10}{s["world_resets"] + s["applied_forces"]:>8}{s["errors"]:>8}')
        else:
            print(f'{c:34} no trial finished; errors {s["errors"]}')
    if ef := [(c + (" (rising)" if base(c) == "rise" else " (crawling)" if info["crawler"] else " (walking)"), s["effort"]) for c, s in S.items() if s.get("effort")]:
        print_effort(ef)
    lw = [(c, g) for c, g in motion.get("walking", {}).items() if c.startswith("limbs:")]
    if lw:
        print(f'\n{"walking with a weak limb":30}{"speed m/s":>10}{"cadence":>9}{"step/leg l / r":>17}{"time asym":>11}{"swing knee l / r":>18}{"arm reach l / r":>17}')
        for c, g in lw:
            print(f'{c:30}{fmt(g.get("speed_mps")):>10}{fmt(g.get("cadence_steps_per_min"), 0):>9}{fmt(g.get("step_length_over_leg_lr")):>17}{fmt(g.get("step_time_asymmetry")):>11}{fmt(g.get("peak_swing_knee_deg"), 0):>18}{fmt(g.get("arm_extension")):>17}')
    lr = [(c, g) for c, g in motion.get("rising", {}).items() if c.startswith("limbs:")]
    if lr:
        print(f'\n{"rising with a weak limb":30}{"rises":>6}{"time s (95%)":>16}{"hands share, l / r":>20}{"peak on hands, BW":>19}{"head speed m/s":>16}')
        for c, g in lr:
            print(f'{c:30}{g["rises"]:>6}{fmt(g.get("time_s")):>16}{fmt([g["hand_share_l"]["median"], g["hand_share_r"]["median"]]) if g["rises"] else "-":>20}{fmt(g.get("hand_peak_bw")):>19}{fmt(g.get("head_up_speed_mps")):>16}')
    for part in ("rising",) if info["crawler"] else ("walking", "rising"):  # the walking numbers mean little for a body without legs
        for c, g in motion.get(part, {}).items():
            if c.startswith("limbs:"):
                continue
            if not g.get("trials_with_walking") and not g.get("rises"):
                print(f"\n{part} ({c}): nothing to measure (in {g['trials_run']} trials it never {'walked for a second' if part == 'walking' else 'rose and stayed up'})")
                continue
            print(f'\n{part} ({c})' + (f': {g["seconds"]} s; {g["trials_with_walking"]} of {g["trials_run"]} trials had a second of walking; pairs are left / right' if part == "walking" else f': {g["rises"]} of {g["trials_run"]} trials rose and stayed up; median (95th percentile) of those'))
            for k, v in g.items():
                if k in ("trials_run", "trials_with_walking", "seconds", "rises"):
                    continue
                ref = film.get((part, k))
                print(f"  {k:36}{fmt(v, 3 if isinstance(v, float) and abs(v) < 0.2 else 2):<34}" + (f'  film: {ref}' if ref else ""))
    if motion.get("film"):
        print_film(motion["film"], TARGET_FILE, asked)
    crawls = list(motion.get("crawling", {}).items())
    if weak := [x for x in crawls if x[0].startswith("limbs:")]:
        print_crawl_limbs(weak)
    for c, g in crawls:
        if not c.startswith("limbs:"):
            print_crawl(g, c)
            if motion.get("crawl_film") and c == "pursue":
                print_crawl_film(motion["crawl_film"], CRAWL_FILE)


# ------------------------------------------------------------------ film targets
FILM_PATH = ROOT / "docs" / "film_motion_targets.json"
TARGET_FILE = json.loads(FILM_PATH.read_text()) if FILM_PATH.exists() else None
CRAWL_PATH = ROOT / "docs" / "film_crawl_targets.json"
CRAWL_FILE = json.loads(CRAWL_PATH.read_text()) if CRAWL_PATH.exists() else None


def score_crawl(motion, info, limbs):
    """A crawler's numbers against the measured soldiers: score, points and range of every measure."""
    c = motion.get("crawling", {}).get("pursue")
    if CRAWL_FILE is None or not c or not c.get("seconds"):
        return None
    v = crawl_values(c)
    arm = float(np.mean([x for x in info.arm_len if x]))
    return dict(values=v, arm_length_m=round(arm, 3), **crawl_score(v, CRAWL_FILE["metrics"], arm, [limbs[k] if info.has_hand[k] else 0 for k in range(2)]))


def score_film(motion, info, limbs, neck=1.0):
    """The film part of a body's results: our values, the score for every style, and the nearest style."""
    if TARGET_FILE is None or info.crawler:
        return None
    v = film_values(motion.get("walking", {}).get("pursue"), motion.get("rising", {}).get("rise"), motion.get("falling", {}).get("all"), motion.get("turning", {}).get("sidestep"))
    none = lambda x: x is None or isinstance(x, list) and all(y is None for y in x)
    styles = {k: film_score(v, TARGET_FILE["metrics"], k, info.size, limbs, neck) for k in TARGET_FILE["styles"]}
    can = [k for k in styles if styles[k]["score"] is not None]
    fair = [k for k in can if styles[k]["weight_measured"] >= 0.5]  # a few measures alone do not make a likeness
    v = {k: f">{LIMIT:g}" if isinstance(x, float) and np.isinf(x) else x for k, x in v.items()}  # half of the trials or more never rose
    return dict(values=v, styles=styles, nearest=max(fair, key=lambda k: styles[k]["score"]) if fair else None, missing=[k for k, x in v.items() if none(x)], leg_scale=round(info.size, 3)) if can else None


def film_targets():
    """{(part, metric): "style lo..hi; ..."} from the film study, which names our metric for each of its rows (metrics_py)."""
    if TARGET_FILE is None:
        return {}
    show = lambda t: f"{t[0]:g}..{t[1]:g}" if isinstance(t, list) and len(t) == 2 else ", ".join(f"{k} {show(v)}" for k, v in t.items()) if isinstance(t, dict) else str(t)
    out = {}
    for m in TARGET_FILE["metrics"]:
        key = tuple(str(m.get("metrics_py") or "").split("."))
        if len(key) == 2 and key[0] in ("walking", "rising") and key[1].isidentifier():
            out[key] = "; ".join(f"{k.replace('classic_heavy_', '').replace('_', ' ')} {show(v)}" for k, v in m["targets"].items() if v is not None and k != "fast_aggressor_film")
    return out


def combine(info, conds, get, trials, limbs, neck):
    """One body's trials put together: summary per condition, motion measures, and the rows. get(condition, i) gives (row, motion) of trial i."""
    S, motion, allrows = {}, {}, {}
    for c in conds:
        rows, mots = [get(c, i)[0] for i in range(trials)], [m for i in range(trials) if (m := get(c, i)[1]) is not None]
        S[c], allrows[c] = summarise(c, rows, info.crawler), rows
        base = c.split(":")[-1]
        if base == "pursue":
            g = pool_gait(mots, info, trials)
            motion.setdefault("walking", {})[c] = g if info.crawler else {**g, **pool_approach([m["approach"] for m in mots], trials)}
            if info.crawler:
                motion.setdefault("crawling", {})[c] = pool_crawl([m["crawl"] for m in mots], trials)
        elif base == "sidestep":
            motion.setdefault("turning", {})[c] = pool_head_turn(mots, trials)
        elif base in ENCOUNTERS and not info.crawler:
            felled = motion.setdefault("falling", {}).setdefault("all", [])
            felled += mots
            motion["falling"][c] = pool_fall(mots)
        elif base == "rise" and not info.crawler:
            motion.setdefault("rising", {})[c] = pool_rise(mots, trials)
    if "falling" in motion:
        motion["falling"]["all"] = pool_fall(motion["falling"]["all"])
    if f := score_film(motion, info, limbs, neck):
        motion["film"] = f
    if f := score_crawl(motion, info, limbs):
        motion["crawl_film"] = f
    return S, motion, allrows


def body_list(actor, arg):
    named = [b or "v1" for b in actor.bodies]
    if arg == "all":
        return named
    return arg.split(",") if arg else named[:1]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("bundle", help="bundle id, or a path to a policy.json")
    ap.add_argument("--body", default=None, help="body name, several with commas, or all (every body the bundle lists); default: its first body")
    ap.add_argument("--trials", type=int, default=20)
    ap.add_argument("--only", default=None, help="comma list of: " + ", ".join(CONDS) + ", limbs, or one limb case such as limbs:l_leg=0.3:rise")
    ap.add_argument("--style", choices=list(STYLES), default=None, help="settings of one film style: " + "; ".join(f"{k}: speed {v['speed']:g}, lean {v['lean']:g}, reach {v['reach']:g}, vigour {v['vigour']:g}, limbs {','.join(f'{x:g}' for x in v['limbs'])}" for k, v in STYLES.items()) + ". Single values given as well win. Lurch stays as stored in the bundle")
    ap.add_argument("--limbs", default=None, help="strengths of left arm, right arm, left leg, right leg, e.g. 0.3,1,1,1 (new controllers only)")
    ap.add_argument("--lean", type=float, default=None)
    ap.add_argument("--reach", type=float, default=None)
    ap.add_argument("--vigour", type=float, default=None)
    ap.add_argument("--lurch", type=float, default=None, help="how strongly the speed request surges and pauses, 0..1; default: the one stored in the bundle, as in the browser")
    ap.add_argument("--neck", type=float, default=None, help="neck strength 0..1, low is floppy; default: the one stored in the bundle")
    ap.add_argument("--speed", type=float, default=None, help="requested speed in m/s; default: the one stored in the bundle")
    ap.add_argument("--json", default=None, help="default for a complete run: evidence/scores/<bundle>.json; otherwise nothing is written")
    ap.add_argument("--video", default=None)
    ap.add_argument("--cond", default=None, help="condition to film (default: the first one run)")
    ap.add_argument("--video-trials", type=int, default=3)
    ap.add_argument("--procs", type=int, default=4)
    ap.add_argument("--passive", action="store_true", help="motors off: integrity control, must score zero")
    ap.add_argument("--legacy", action="store_true", help="cross-check with encounter_eval.py: its seeds, fixed limits and nominal friction; first body only, not a held-out score")
    args = ap.parse_args()

    actor = BundleActor(args.bundle)
    b = actor.b
    ctx = b.get("context") or {}
    trained = ctx.get("trained", {})
    limbs = [float(x) for x in args.limbs.split(",")] if args.limbs else None
    if limbs and (len(limbs) != 4 or actor.obs_version != 2):
        ap.error("--limbs takes four numbers and needs a controller of the new format (obs_version 2)")
    if actor.obs_version != 2 and any(x is not None for x in (args.lean, args.reach, args.vigour, args.lurch, args.neck)):
        ap.error("this controller has no lean, reach, vigour, lurch or neck strength")
    if args.neck is not None and not trained.get("neck"):
        ap.error("this controller was not trained with weaker necks")
    bodies = body_list(actor, args.body)
    if args.legacy and bodies != ["v1"]:
        ap.error("--legacy compares with encounter_eval.py, which only knows the first body")
    want = args.only.split(",") if args.only else CONDS + (["limbs"] if trained.get("limbs") else [])
    for c in want:
        if c not in CONDS and c != "limbs" and not c.startswith("limbs:"):
            ap.error(f"unknown condition {c}")
        if c.startswith("limbs") and actor.obs_version != 2:
            ap.error("limb strengths need a controller of the new format (obs_version 2)")

    cfg = dict(ref=args.bundle, speed=args.speed, lean=args.lean, reach=args.reach, limbs=limbs, passive=args.passive, legacy=args.legacy, vigour=args.vigour, lurch=args.lurch, style=args.style, neck=args.neck)
    worlds = {}
    tasks, conds, infos, notes = [], {}, {}, []
    for body in bodies:
        w = worlds[body] = World(args.bundle, body, args.speed, args.lean, args.reach, limbs, args.passive, Rules.legacy() if args.legacy else None, vigour=args.vigour, lurch=args.lurch, style=args.style, neck=args.neck)
        notes += [x for x in (w.note, w.clipped) if x]
        if actor.obs_version == 2 and args.style in ("shambler", "limper") and w.lurch < 0.75:  # pauses ask for 0 to 0.3 of the speed, softened by lurch
            notes.append(f"{body}: with lurch {w.lurch:g} the speed request never falls under {1 - w.lurch:.0%} of the usual speed, so it cannot stop as the film study's shambler and limper do (under 30%); --lurch 1 asks for full pauses")
        if args.style and actor.obs_version != 2:
            notes.append(f"{body}: this controller takes no lean, reach, vigour or limb strengths; of the style only the speed was used")
        infos[body] = w.info
        cs = []
        for c in want:
            if c == "limbs":
                cs += [f"limbs:{n}={v:g}:{base}" for base in ("pursue", "rise") for n, k, v in LIMB_CASES if w.lab.has_limb[k]]
            elif c != "sidestep" or not w.info.crawler:  # its head and hips do not turn one after the other as a walker's do
                cs.append(c)
        conds[body] = cs
        tasks += [(body, c, i) for c in cs for i in range(args.trials)]
        if trained.get("speed"):
            lo, hi = [x * w.info.speed_scale for x in trained["speed"]]
            if not 0.98 * lo <= w.speed <= 1.02 * hi:
                notes.append(f"{body}: requested speed {w.speed:.2f} m/s is outside what it was trained on ({lo:.2f} to {hi:.2f} m/s for this body)")
        for k, name in enumerate(("left arm", "right arm", "left leg", "right leg")):
            lo = (trained.get("min_arm" if k < 2 else "min_leg", 1.0) if trained.get("limbs") else 1.0) if trained else 0.0
            if w.lab.has_limb[k] and w.base_limbs[k] < lo - 1e-9:
                notes.append(f"{body}: {name} strength {w.base_limbs[k]:g} is below the {lo:g} it was trained down to")
        if any(c.startswith("limbs") for c in want) and not trained.get("limbs"):
            notes.append(f"{body}: this controller was not trained with weakened limbs")
    tasks.sort(key=lambda t: (t[1] not in ("rise",), t[1]))
    t0 = time.time()
    results = {}
    if args.video is None or args.only or args.json:
        if args.procs > 1:
            with mp.get_context("spawn").Pool(min(args.procs, len(tasks)), _init, (cfg,)) as pool:
                for task, row, mot in pool.imap_unordered(_job, tasks):
                    results[task] = (row, mot)
        else:
            _init(cfg)
            for task in tasks:
                _, row, mot = _job(task)
                results[task] = (row, mot)
    film = film_targets()
    x = worlds[bodies[0]]
    speed = x.speed
    print(f'{actor.id}: format {actor.obs_version}, {b["meta"].get("train_steps", 0) / 1e6:.0f}M steps, ' + (f"style {args.style}, " if args.style else "") + f'requested speed {speed:.2g} m/s' + (f", lean {x.lean:g}, reach {x.reach:g}, vigour {x.vigour:g}, lurch {x.lurch:g}, neck {x.neck:g}, limbs {x.base_limbs}" if actor.obs_version == 2 else "")
          + f', {args.trials} trials per condition, seeds from {20000 if args.legacy else SEED0}' + (", MOTORS OFF" if args.passive else "") + (", LEGACY RULES" if args.legacy else ""))
    for n in notes:
        print("note:", n)
    out = dict(bundle=actor.id, file=str(args.bundle), policy_sha256=sha(bundle_path(args.bundle)), exported=b["meta"].get("exported"), train_steps=b["meta"].get("train_steps"), obs_version=actor.obs_version, scored=time.strftime("%Y-%m-%dT%H:%M:%S"),
               mujoco=mujoco.__version__, trials=args.trials, seeds=[SEED0, SEED0 + args.trials - 1] if not args.legacy else [20000, 20000 + args.trials - 1], style=args.style, speed_cmd=speed,
               lean=x.lean if actor.obs_version == 2 else None, reach=x.reach if actor.obs_version == 2 else None, limbs=x.base_limbs if actor.obs_version == 2 else None,
               vigour=x.vigour if actor.obs_version == 2 else None, lurch=x.lurch if actor.obs_version == 2 else None, neck=x.neck if actor.obs_version == 2 else None,
               motors_off=args.passive, legacy_rules=args.legacy, strength="full", assistance="none", friction_scale=None if args.legacy else [0.8, 1.2], notes=notes, definitions=DEFINITIONS, bodies={})
    failed = 0
    for body in bodies:
        if not results:
            break
        S, motion, allrows = combine(infos[body], conds[body], lambda c, i: results[(body, c, i)], args.trials, worlds[body].base_limbs, worlds[body].neck)
        failed += sum(x["errors"] for x in S.values())
        print_body(body, infos[body].summary(), S, motion, film, args.style)
        out["bodies"][body] = dict(body_file=str(worlds[body].file.relative_to(ROOT)), body_sha256=sha(worlds[body].file), body=infos[body].summary(), summary=S, motion=motion, rows=allrows)
        for c, rows in allrows.items():
            for r in rows:
                if "error" in r:
                    print(f'\nERROR in {body} {c} trial {r["trial"]}:\n{r["trace"]}')
                    break
    if results:
        print(f"\n{len(tasks)} trials in {time.time() - t0:.0f} s")
        path = args.json
        if path is None and not args.only and not args.passive and not args.legacy and limbs is None and args.speed is None and args.lean is None and args.reach is None and args.vigour is None and args.lurch is None and args.neck is None:
            path = ROOT / "evidence" / "scores" / f'{actor.id}{"" if args.body in (None, "all") else "__" + args.body.replace(",", "_")}{"__" + args.style if args.style else ""}.json'
        if path:
            Path(path).parent.mkdir(parents=True, exist_ok=True)
            Path(path).write_text(json.dumps(finite(out), indent=1, allow_nan=False, default=lambda v: v.item() if hasattr(v, "item") else str(v)))
            print("wrote", path)
    if args.video:
        film_trials(worlds[bodies[0]], args.cond or conds[bodies[0]][0], args.video, args.video_trials, args.legacy)
    if failed:
        raise SystemExit(1)


def film_trials(w, cond, path, n, legacy):
    """Render the first n trials of a condition, exactly the ones that are scored."""
    import imageio.v2 as imageio

    r = mujoco.Renderer(w.lab.model, 480, 640)
    cam = mujoco.MjvCamera()
    cam.elevation, cam.azimuth, cam.distance = -14, 110, 3.6 + 1.6 * w.info.head_rest / 1.6
    m = w.lab.model  # looks only: brighter, with a metre grid so sliding feet show
    m.vis.headlight.ambient[:], m.vis.headlight.diffuse[:] = 0.45, 0.55
    m.geom_rgba[w.info.floor] = [0.42, 0.43, 0.40, 1]
    frames = []

    def grid(c):
        for k in range(-7, 8):
            for ax in range(2):
                g = r.scene.geoms[r.scene.ngeom]
                p = [round(c[0]) + (k if ax == 0 else 0), round(c[1]) + (k if ax else 0), 0.001]
                size = [0.008, 7, 0.001] if ax == 0 else [7, 0.008, 0.001]
                mujoco.mjv_initGeom(g, mujoco.mjtGeom.mjGEOM_BOX, np.array(size, float), np.array(p, float), np.eye(3).ravel(), np.array([0.25, 0.26, 0.24, 1], np.float32))
                r.scene.ngeom += 1

    def shoot(w):
        if w.ticks % 2 == 0:
            p, q = w.f["pelvis"], w.f["player"]
            near = min(w.f["dist"], 3.0)
            c = p[:2] + (q - p[:2]) / max(w.f["dist"], 1e-6) * near * 0.4
            cam.lookat[:] = [*(0.9 * cam.lookat[:2] + 0.1 * c if len(frames) and w.ticks > 2 else c), 0.5 * w.info.head_rest]
            r.update_scene(w.lab.data, cam)
            grid(cam.lookat)
            frames.append(r.render().copy())

    w.on_frame = shoot
    for i in range(n):
        row, _ = run_trial(w, cond, i, legacy=legacy, extra=1.5)
        print(f"filmed {cond} trial {i}:", {k: v for k, v in row.items() if k in ("reached_s", "rose_s", "relapses", "fell", "saved", "support_s", "pursuit_s", "reached_after_stop_s", "stage_at_hit", "start")})
    w.on_frame = None
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    imageio.mimsave(path, frames, fps=25, quality=7)
    print("wrote", path, len(frames), "frames")


if __name__ == "__main__":
    main()
