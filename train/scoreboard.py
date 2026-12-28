"""How every zombie is doing, in one command. Takes the newest checkpoint of each run, here and on ogma, and scores every body with score.py.

  .venv/bin/python scoreboard.py                                   for each body, the run that saved a checkpoint last
  .venv/bin/python scoreboard.py --runs t2_family,t2_one_arm       these runs, wherever they are
  .venv/bin/python scoreboard.py --bodies farmer,legless --trials 10 --out /tmp/x      a quick look that leaves the evidence alone

Two settings: full strength with a floppy 0.25 neck, the same for all, so that runs can be compared; and, once model/characters.json
exists, each zombie with its own values. Writes evidence/SCOREBOARD.md, evidence/scores/latest.json, and one line per run to
evidence/scores/history.jsonl. Training runs are only read: checkpoints are copied, turned into temporary bundles and deleted.
"""
from __future__ import annotations

import os

os.environ.setdefault("OMP_NUM_THREADS", "1")

import argparse
import json
import multiprocessing as mp
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

import score
from zlab.bundle import body_file
from zlab.core import ROOT
from zlab.metrics import HUMAN

TRAIN = ROOT / "train"
HOST, HOST_LAB = "ogma", "~/zombie-lab"
RUN_INS = ["walk_bump", "run_frontal", "run_offset"]
CONDS = ["rise", "pursue", *RUN_INS, "sidestep"]
STAMP_LIMIT = 2.0  # body weights on the floor while walking: a person reaches 1.1 to 1.3
WANT = 0.9  # share of tries that should succeed
EFFORT_LIMIT = 15.0  # W/kg while getting up: well over a person's 3 to 6, still far from a jump
LIMBS = ("l_arm", "r_arm", "l_leg", "r_leg")
FLOPPY, OWN = "neck 0.25", "own values"
ORDER = {b: i for i, b in enumerate(("office_worker", "nurse", "builder", "hoodie_teen", "farmer", "hoodie_premium", "one_arm", "mutant_arm", "lanky_stalker", "bloated_giant", "legless"))}


# ------------------------------------------------------------------ finding and fetching the runs
def sh(*cmd, timeout=60, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **kw)


LIST = """cd {0}/train/runs && for d in */; do d=${{d%/}}; [ -f $d/latest.pt ] && [ -f $d/config.json ] && echo "RUN $(stat -f '%m' $d/latest.pt) $(stat -f '%m' $d/config.json) $d $(grep -m1 '"bodies"' $d/config.json | tr -d ' "' | cut -d: -f2-)"; done; cd ../../model/bodies && for f in *.xml; do echo "BODY $(stat -f '%m' $f) $(shasum -a 256 $f | cut -c1-64) ${{f%.xml}}"; done"""


def list_runs(host):
    """({run: dict(saved, started, bodies, host)}, {body: (changed, sha256)}) on one machine. Raises if it cannot be reached."""
    text = LIST.format(HOST_LAB if host else str(ROOT))
    r = sh("ssh", "-o", "ConnectTimeout=10", "-o", "BatchMode=yes", HOST, text) if host else sh("/bin/zsh", "-c", text)
    runs, bodies = {}, {}
    for line in r.stdout.splitlines():
        w = line.split()
        if w and w[0] == "RUN" and len(w) == 5:
            runs[w[3]] = dict(run=w[3], host=host, saved=int(w[1]), started=int(w[2]), bodies=[b for b in w[4].split(",") if b])
        elif w and w[0] == "BODY" and len(w) == 4:
            bodies[w[3]] = int(w[1]), w[2]
    if not bodies:
        raise RuntimeError((r.stderr or "no answer").strip().splitlines()[-1])
    return runs, bodies


def choose(names, found, bodies):
    """[(run, its bodies to score)]. Without names: for each body the run that saved last."""
    problems = []
    if names:
        out = []
        for n in names:
            c = [r[n] for r in found if n in r]
            if not c:
                problems.append(f"{n}: no checkpoint yet, or no such run")
                continue
            r = max(c, key=lambda x: x["saved"])
            out.append((r, [b for b in r["bodies"] if not bodies or b in bodies]))
        return [x for x in out if x[1]], problems
    best = {}
    for r in (r for f in found for r in f.values()):
        for b in r["bodies"]:
            if (bodies and b not in bodies) or not body_file(b).exists() or body_file(b).parent.name != "bodies":
                continue
            if b not in best or r["saved"] > best[b]["saved"]:
                best[b] = r
    groups = {}
    for b, r in best.items():
        groups.setdefault((r["run"], r["host"]), (r, []))[1].append(b)
    want = bodies or sorted(p.stem for p in (ROOT / "model" / "bodies").glob("*.xml"))
    problems += [f"{b}: no run with a checkpoint was found" for b in want if b not in best]
    return list(groups.values()), problems


def fetch(run, tmp):
    """Copy a checkpoint and export it to a policy.json outside bundles/. Returns its path."""
    ck = tmp / f"{run['run']}.pt"
    if run["host"]:
        r = sh("scp", "-q", "-o", "ConnectTimeout=10", "-o", "BatchMode=yes", f"{HOST}:{HOST_LAB.removeprefix('~/')}/train/runs/{run['run']}/latest.pt", str(ck), timeout=120)
        if r.returncode:
            raise RuntimeError(f"could not be copied from {HOST}: {r.stderr.strip()[-200:]}")
    else:
        shutil.copy(TRAIN / "runs" / run["run"] / "latest.pt", ck)
    name = f"test_scoreboard_{os.getpid()}_{run['run']}"
    out = ROOT / "bundles" / name
    try:
        r = sh(sys.executable, "-m", "zfast.export", str(ck), "--id", name, "--speed", "0.7", "--neck", "0.25", "--lurch", "0.5", cwd=TRAIN, timeout=180)
        if r.returncode:
            raise RuntimeError(f"could not be exported: {(r.stderr.strip().splitlines() or ['no message'])[-1][:200]}")
        path = tmp / f"{run['run']}.json"
        shutil.move(out / "policy.json", path)
    finally:
        shutil.rmtree(out, ignore_errors=True)
        ck.unlink(missing_ok=True)
    return path


# ------------------------------------------------------------------ settings
def characters():
    """{body: values} from model/characters.json, or {}. Takes {body: {...}} at the top or under a key; values direct or one level down."""
    p = ROOT / "model" / "characters.json"
    if not p.exists():
        return {}
    j = json.loads(p.read_text())
    known = {f.stem for f in (ROOT / "model" / "bodies").glob("*.xml")}
    for d in (j, *(v for v in j.values() if isinstance(v, dict))):
        hit = {b: v for b, v in d.items() if b in known and isinstance(v, dict)}
        if hit:
            keys = (*LIMBS, "neck", "lean", "reach", "vigour", "speed", "lurch")
            pick = lambda v: next((x for x in (v, *(y for y in v.values() if isinstance(y, dict))) if "neck" in x or "l_arm" in x), {})
            return {b: {k: float(pick(v)[k]) for k in keys if isinstance(pick(v).get(k), (int, float))} for b, v in hit.items()}
    return {}


def own_settings(values, world):
    """A character's values held inside what this controller was trained on, by the rules of web/src/traits.ts. Also what had to give."""
    b = world.actor.b
    t, d, held = b["context"]["trained"], b["context"]["defaults"], []
    want = {**{k: float(d.get(k, 1)) for k in LIMBS}, "speed": b["speed_cmd"], **{k: float(d[k]) for k in ("neck", "lean", "reach", "vigour", "lurch")}, **values}
    lo_hi = {k: t.get(k) or [0, 1] for k in ("lean", "reach", "vigour")} | dict(neck=t.get("neck") or [1, 1], lurch=[0, 1], speed=[x * world.info.speed_scale for x in t["speed"]])
    for i, k in enumerate(LIMBS):
        lo_hi[k] = [t["min_arm" if i < 2 else "min_leg"] if t.get("limbs") else 1, 1]
    v = {}
    for k, (lo, hi) in lo_hi.items():
        v[k] = float(np.clip(want[k], lo, hi))
        if abs(v[k] - want[k]) > 0.005 and (k not in LIMBS or world.lab.has_limb[LIMBS.index(k)]):
            held.append(f"{k} {want[k]:g} held to {v[k]:.2g}")
    if not world.info.crawler and v["l_leg"] < 0.7 and v["r_leg"] < 0.7:
        better = "l_leg" if v["l_leg"] > v["r_leg"] else "r_leg"
        held.append(f"{better} raised to 0.7, as two bad legs cannot walk")
        v[better] = 0.7
    return dict(limbs=[v[k] for k in LIMBS], **{k: v[k] for k in ("neck", "lean", "reach", "vigour", "speed", "lurch")}), held


# ------------------------------------------------------------------ running the trials
_W: dict = {}
_C: dict = {}


def make_world(c):
    w = score.World(c["file"], c["body"], **c["set"])
    w.on_frame = lambda _: None  # score.py then skips the second run of every encounter without contact, whose numbers are not shown here
    return w


def _init(cfgs):
    _C.update(cfgs)


def _job(task):
    key, cond, trial = task
    try:
        if key not in _W:
            _W[key] = make_world(_C[key])
        return task, *score.run_trial(_W[key], cond, trial)
    except Exception as e:
        return task, dict(trial=trial, error=f"{type(e).__name__}: {e}"), None


# ------------------------------------------------------------------ reading the results
def key_numbers(info, S, motion):
    """The few numbers the table is made of."""
    R, P = S["rise"], S["pursue"]
    n = R["trials"]
    enc = [S[c] for c in RUN_INS]
    e_up, e_go = R.get("effort") or {}, P.get("effort") or {}
    mid = lambda e, k: (e.get(k) or {}).get("median")
    g = motion.get("walking", {}).get("pursue", {})
    k = dict(trials=n, gets_up=[R["reengaged_12s"] if info.crawler else R["stayed_up"], n], rise_s=(R["reengage_s"] if info.crawler else R["rise_s"])["median"],
             reaches=[P["reached_scaled_limit"], P["trials"]], recovers=[sum(s["renewed_pursuit"] for s in enc), sum(s["contacts"] for s in enc)], falls_in_run_ins=sum(s["fell"] for s in enc), falls_while_walking=P["fell"],
             power_peak_rising=mid(e_up, "power_peak_wkg"), power_peak_rising_worst=(e_up.get("power_peak_wkg") or {}).get("max"), power_mean_rising=e_up.get("power_mean_wkg"), power_peak_walking=mid(e_go, "power_peak_wkg"), power_mean_walking=e_go.get("power_mean_wkg"),
             fastest_joint_rising=mid(e_up, "joint_speed_peak_radps"), fastest_joint=e_up.get("fastest_joint"), fastest_joint_walking=mid(e_go, "joint_speed_peak_radps"), floor_force_rising_bw=mid(e_up, "floor_force_peak_bw"), floor_force_walking_bw=mid(e_go, "floor_force_peak_bw"),
             contact_peak_rising_N=mid(e_up, "contact_peak_N"), contact_peak_walking_N=mid(e_go, "contact_peak_N"),
             cadence=g.get("cadence_steps_per_min"), knees=g.get("peak_swing_knee_deg"), facing_off=g.get("heading_error_deg"), speed=g.get("speed_mps"), head_nod=g.get("head_wobble_fore_deg"), head_roll=g.get("head_wobble_side_deg"), head_pitch=g.get("head_pitch_deg"),
             errors=sum(s["errors"] for s in S.values()), solver_warnings=sum(s.get("solver_warnings", 0) for s in S.values()))
    if f := motion.get("film"):
        near = max((x for x in f["styles"] if x != "fast_aggressor_film"), key=lambda x: f["styles"][x]["score"]) if f["nearest"] else None  # nobody is trained to run at 3 m/s
        k.update(film_shambler=f["styles"]["classic_heavy_shambler"]["score"], nearest=near, film_nearest=f["styles"][near]["score"] if near else None)
    if info.crawler:
        c, f = motion["crawling"]["pursue"], motion.get("crawl_film") or {}
        k["facing_off"] = c.get("spine_off_player_deg")  # its hips face the floor; what has to point at the player is the spine
        k.update(verdict=c["verdict"], why=c["why"], crawl_score=f.get("score"), **{x: c.get(x) for x in ("pulls_per_min", "taps_per_min", "stroke_over_arm", "usual_stroke_over_arm", "pull_pattern", "head_first_fraction", "belly_down_fraction", "speed_toward_player_mps")})
    return k


UNIT = {"steps/min": "steps a minute", "deg": "degrees", "deg, half range": "degrees each way", "deg, size": "degrees", "m/s": "m/s", "m": "m", "s": "s", "1/min": "a minute", "arm lengths": "arm lengths"}


def words(m, v, t):
    """'cadence 123 steps a minute (film 60 to 95)'"""
    num = lambda x: "-" if x is None else f"{x[0]:.0f}..{x[1]:.0f}" if isinstance(x, (list, tuple)) else x if isinstance(x, str) else f"{x:.0f}" if abs(x) >= 20 else f"{x:.2g}"
    rng = lambda t: ", ".join(f"{k} {rng(x)}" for k, x in t.items()) if isinstance(t, dict) else " or ".join(map(rng, t)) if isinstance(t[0], (list, tuple)) else f"{t[0]:g} to {t[1]:g}"
    label = m["label"][0].lower() + m["label"][1:]
    return f"{label}: {' / '.join(map(num, v)) if isinstance(v, (list, tuple)) else num(v)}{' ' + UNIT[m['unit']] if m['unit'] in UNIT else ''} (film {rng(t)})"


def worst(info, k, motion, most=5):
    """What most needs work, in words, worst first: failures to get up, arrive or recover, then too much muscle, then what films do otherwise."""
    out = []
    for name, (a, b) in (("goes on from a heap" if info.crawler else "gets up", k["gets_up"]), ("reaches the player", k["reaches"]), ("comes back after a run-in", k["recovers"])):
        if b and a / b < WANT:
            out.append((4 + 6 * (WANT - a / b), f"{name} in only {a} of {b} tries"))
    p = k["power_peak_rising"]
    if p and p > EFFORT_LIMIT:
        out.append((2 + p / EFFORT_LIMIT - 1, f"gets up with {p:.0f} W/kg at the peak (a person 3 to 6)"))
    q = k["floor_force_walking_bw"]
    if q and q > STAMP_LIMIT and not info.crawler:
        out.append((q / STAMP_LIMIT, f"stamps: up to {q:.1f} body weights on the floor while walking (a person 1.1 to 1.3)"))
    if info.crawler:
        if k["verdict"] != "DRAGS ON ITS BELLY":
            out.append((9, f"crawl verdict {k['verdict']}" + (f": {k['why'][0]}" if k["why"] else "")))
        f, T = motion.get("crawl_film"), score.CRAWL_FILE
        points, ranges = (f["rows"], f["ranges"]) if f else ({}, {})
    else:
        f, T = motion.get("film"), score.TARGET_FILE
        st = f["styles"][k["ref"]] if f else dict(rows={}, ranges={})
        points, ranges = st["rows"], st["ranges"]
    for m in T["metrics"] if f else []:
        if m["id"] in points and m["weight"] * (1 - points[m["id"]]) > 0.5 and not (m["id"] == "rise_time" and k["gets_up"][0] < WANT * k["gets_up"][1]):
            out.append((m["weight"] * (1 - points[m["id"]]), words(m, f["values"][m["id"]], ranges[m["id"]])))
    return [t for _, t in sorted(out, key=lambda x: -x[0])[:most]]


# ------------------------------------------------------------------ the page
f0 = lambda v, s="{:.0f}": "-" if v is None else v if isinstance(v, str) else s.format(v)
of = lambda p: f"{p[0]}/{p[1]}" if p[1] else "-"
pair = lambda p, s="{:.0f}": "-" if not p else " / ".join(f0(x, s) for x in p)
when = lambda t: time.strftime("%H:%M", time.localtime(t))
SHORT = score.SHORT


def clearly(k):
    """It is another style than the shambler, by more than a hair."""
    return bool(k.get("nearest")) and k["film_nearest"] - k["film_shambler"] >= 0.02


def table(rows):
    out = ["| Zombie | Run, steps | Gets up unaided | Seconds to rise | Reaches you | Recovers after run-ins | Peak W/kg, rising / moving | Steps a minute | Knee bend, L / R | Facing off by | Head nod / roll | Film score | Crawl verdict |",
           "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    for r in rows:
        k = r["key"]
        crawler = "verdict" in k
        film = f"{f0(k['crawl_score'], '{:.2f}')} crawler" if crawler else f"{f0(k.get('film_shambler'), '{:.2f}')} shambler" + (f", {k['film_nearest']:.2f} {SHORT[k['nearest']]}" if clearly(k) else "")
        out.append("| " + " | ".join([r["body"].replace("_", " "), f"{r['run']}, {r['steps'] / 1e6:.0f}M", of(k["gets_up"]) + (" (crawls on)" if crawler else ""), f0(k["rise_s"], "{:.1f}"), of(k["reaches"]), of(k["recovers"]), f"{f0(k['power_peak_rising'])} / {f0(k['power_peak_walking'])}",
                                      f"{pair(k['pulls_per_min'])} pulls" if crawler else f0(k["cadence"]), "-" if crawler else pair(k["knees"]), "-" if k["facing_off"] is None else f"{k['facing_off']:.0f}°", f"{f0(k['head_nod'])}° / {f0(k['head_roll'])}°", film, k["verdict"].lower() if crawler else "-"]) + " |")
    return out


def run_line(name, rows, own, at):
    """One history line: a run's bodies averaged at the common setting, then each body apart, also with its own values."""
    few = lambda r: {x: r["key"].get(x) for x in ("gets_up", "rise_s", "reaches", "recovers", "power_peak_rising", "cadence", "head_nod", "head_roll", "film_shambler", "crawl_score", "verdict")}
    k = [r["key"] for r in rows]
    mean = lambda key: float(np.mean(x)) if (x := [v for q in k if isinstance(v := q.get(key), (int, float))]) else None
    share = lambda key: float(np.sum([q[key][0] for q in k]) / b) if (b := np.sum([q[key][1] for q in k])) else None
    film = [x for q in k if (x := q.get("film_shambler", q.get("crawl_score"))) is not None]
    rs = [q["rise_s"] for q in k]
    return dict(time=at, run=name, steps=rows[0]["steps"], harness=rows[0]["harness"], setting=FLOPPY, trials=k[0]["trials"], bodies=[r["body"] for r in rows], gets_up=share("gets_up"), rise_s=float(np.median(rs)) if all(isinstance(x, float) for x in rs) else None, reaches=share("reaches"), recovers=share("recovers"),
                power_peak_rising=mean("power_peak_rising"), cadence=mean("cadence"), head_nod=mean("head_nod"), head_roll=mean("head_roll"), film=float(np.mean(film)) if film else None, verdict=k[0].get("verdict"),
                by_body={r["body"]: few(r) for r in rows}, by_body_own_values={r["body"]: few(r) for r in own})


def page(res, history):
    pc = lambda v: "-" if v is None else f"{v:.0%}"
    common, own = [r for r in res["rows"] if r["setting"] == FLOPPY], [r for r in res["rows"] if r["setting"] == OWN]
    L = ["# Scoreboard", "", f"{res['time']}. {res['trials']} tries of everything for each zombie, no harness, in {res['seconds']:.0f} s. Made by `python scoreboard.py` in `train/`; do not edit by hand.", "",
         "## Every zombie at full strength, with a floppy neck (0.25)", "", *table(common), ""]
    if own:
        L += ["## Every zombie with its own values (`model/characters.json`)", "", *table(own), ""]
    else:
        L += ["`model/characters.json` does not exist yet, so nobody has values of its own to be scored with.", ""]
    L += ["## What is worst for each", "", f"Worst first, {'with its own values' if own else 'with the 0.25 neck'}. \"Film\" gives the range measured or judged in the film study.", ""]
    for r in own or common:
        L += [f"- **{r['body'].replace('_', ' ')}**: " + ("; ".join(r["worst"]) if r["worst"] else "nothing below its target") + "."]
    L += ["", "## Progress over the night", "", "One line per run each time it was scored, grouped by zombie: averages over its zombies, with the 0.25 neck. \"Harness\" is how much the training still held them up then; the scores never use it.", "",
          "| Scored | Run | Steps | Harness | Zombies | Gets up | Seconds to rise | Reaches you | Recovers | Peak W/kg rising | Steps a minute | Head nod / roll | Film score |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    for h in history:
        L += [f"| {h['time'][11:16]} | {h['run']} | {h['steps'] / 1e6:.0f}M | {f0(h['harness'], '{:.2f}')} | {len(h['bodies'])} | {pc(h['gets_up'])} | {f0(h['rise_s'], '{:.1f}')} | {pc(h['reaches'])} | {pc(h['recovers'])} | {f0(h['power_peak_rising'])} | {f0(h['cadence'])} | {f0(h['head_nod'])}° / {f0(h['head_roll'])}° | {f0(h['film'], '{:.2f}')}{' ' + h['verdict'].lower() if h.get('verdict') else ''} |"]
    if res["problems"]:
        L += ["", "## Problems and remarks", "", *[f"- {p}" for p in res["problems"]]]
    L += ["", "## How to read it", "",
          f"- **Gets up unaided**: from a limp random heap, on its feet within 12 s and still up 2.5 s later. A body with no legs has to close 1 m on the player instead. **Seconds to rise** is the middle try, failures counting as longer than 12 s.",
          "- **Reaches you**: from 6 m away, any direction, within 3 s plus one and a half times what its own walking speed needs.",
          f"- **Recovers after run-ins**: walked into, run into head on, run into off centre. It has to be on its feet and 1 m closer again within 12 s of the player standing clear.",
          f"- **Peak W/kg**: the most power its joint motors put out, per kg of body, over 20 ms; the middle try. People: {HUMAN['power_peak_wkg']}. Joint speeds, floor load and contact force are in `scores/latest.json`; people: joints {HUMAN['joint_speed_peak_radps']} rad/s, load on the floor {HUMAN['floor_force_peak_bw']} body weights.",
          "- **Knee bend**: the most each knee bends in a swing. **Facing off by**: the angle between where the hips point (the crawler: the spine) and the player.",
          "- **Head nod / roll**: how far the head swings against the chest each way, forward and back, and sideways. Film, loose necks: 8 to 16 and 3 to 10.",
          "- **Film score**: 1 means every measure is inside the film study's range (`docs/film_motion_targets.json`; for the crawler `docs/film_crawl_targets.json`). It shows the slow shambler, and the style it is nearest to if that is another one.", ""]
    return "\n".join(L)


# ------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--runs", default=None, help="run names with commas, looked up on both machines; default: for each body the run that saved last")
    ap.add_argument("--bodies", default=None, help="only these bodies, with commas")
    ap.add_argument("--trials", type=int, default=20)
    ap.add_argument("--procs", type=int, default=4, help="at most 4")
    ap.add_argument("--no-own", action="store_true", help="leave out the second setting, model/characters.json")
    ap.add_argument("--out", default=str(ROOT / "evidence"), help="folder for SCOREBOARD.md and scores/")
    a = ap.parse_args()
    os.nice(10)  # training goes first
    t0, at = time.time(), time.strftime("%Y-%m-%d %H:%M:%S")
    split = lambda s: [x for x in s.split(",") if x] if s else None
    problems, found, there = [], [], {}
    for host in (None, HOST):
        try:
            runs, there[host] = list_runs(host)
            found.append(runs)
        except Exception as e:
            problems.append(f"{host or 'this laptop'}: could not list its runs ({str(e)[:160]}); its zombies are missing or come from older runs here")
    jobs, more = choose(split(a.runs), found, split(a.bodies))
    problems += more
    own = {} if a.no_own else characters()
    with tempfile.TemporaryDirectory(prefix="scoreboard_") as tmp:
        tmp = Path(tmp)

        def get(run):
            try:
                return fetch(run, tmp)
            except Exception as e:
                return e

        with ThreadPoolExecutor(min(4, max(len(jobs), 1))) as ex:
            files = list(ex.map(get, [r for r, _ in jobs]))
        cfgs, infos, meta = {}, {}, {}
        for (run, bodies), file in zip(jobs, files):
            if isinstance(file, Exception):
                problems.append(f"{run['run']}: {file}")
                continue
            b = json.loads(file.read_text())
            for body in bodies:
                here = there.get(None, {}).get(body)
                far = there.get(run["host"], {}).get(body)
                if far and here and far[1] != here[1]:
                    problems.append(f"{body}: its body file on {run['host']} differs from the one here, so {run['run']} was trained on another body than it is scored on")
                elif far and far[0] > run["started"]:
                    problems.append(f"{body}: its body file changed after {run['run']} started, so it is scored on a body it did not train on")
                base = dict(neck=0.25, limbs=(1, 1, 1, 1))
                try:
                    w = make_world(dict(file=str(file), body=body, set=base))
                    if w.info.crawler:
                        base["lurch"] = 0.0  # as the browser's legless bundle
                    sets = {FLOPPY: base}
                    if body in own:
                        sets[OWN], held = own_settings(own[body], w)
                        if held:
                            problems.append(f"{body}, own values: {'; '.join(held)} ({run['run']} was not trained beyond that)")
                    elif own:
                        problems.append(f"{body}: not in model/characters.json")
                except Exception as e:
                    problems.append(f"{body}: {run['run']} cannot drive it ({type(e).__name__}: {str(e)[:160]})")
                    continue
                for name, s in sets.items():
                    key = f"{run['run']}|{body}|{name}"
                    cfgs[key] = dict(file=str(file), body=body, set=s)
                    infos[key] = w.info
                    meta[key] = dict(run=run["run"], host=run["host"] or "laptop", saved=when(run["saved"]), steps=b["meta"]["train_steps"], harness=round(b["meta"]["assist_level"], 3), body=body, setting=name, values=s, conds=[c for c in CONDS if c != "sidestep" or not w.info.crawler])
        t1 = time.time()
        tasks = [(k, c, i) for k in cfgs for c in meta[k]["conds"] for i in range(a.trials)]
        results = {}
        if tasks:
            with mp.get_context("spawn").Pool(min(a.procs, 4), _init, (cfgs,)) as pool:
                for task, row, mot in pool.imap_unordered(_job, tasks, chunksize=2):
                    results[task] = row, mot
    rows, full = [], {}
    for key, m in meta.items():
        v = m["values"]
        S, motion, _ = score.combine(infos[key], m["conds"], lambda c, i: results[(key, c, i)], a.trials, v["limbs"], v["neck"])
        k = key_numbers(infos[key], S, motion)
        k["ref"] = k["nearest"] if m["setting"] == OWN and clearly(k) else "classic_heavy_shambler"
        r = dict({x: m[x] for x in ("run", "host", "saved", "steps", "harness", "body", "setting", "values")}, key=k)
        r["worst"] = worst(infos[key], k, motion)
        rows.append(r)
        full[key] = dict(summary=S, motion=motion)
        if k["errors"]:
            e = next(results[(key, c, i)][0]["error"] for c in m["conds"] for i in range(a.trials) if "error" in results[(key, c, i)][0])
            problems.append(f"{m['body']} ({m['setting']}): {k['errors']} tries crashed and count as failures; the first: {e}")
        if k["solver_warnings"]:
            problems.append(f"{m['body']} ({m['setting']}): {k['solver_warnings']} solver warnings")
    rows.sort(key=lambda r: (ORDER.get(r["body"], 99), r["run"]))
    out = Path(a.out)
    (out / "scores").mkdir(parents=True, exist_ok=True)
    log = out / "scores" / "history.jsonl"
    lines = []
    for name in dict.fromkeys(r["run"] for r in rows):
        lines.append(run_line(name, *([r for r in rows if r["run"] == name and r["setting"] == s] for s in (FLOPPY, OWN)), at))
    with open(log, "a") as f:
        for h in lines:
            f.write(json.dumps(score.finite(h)) + "\n")
    old = {}
    for h in map(json.loads, log.read_text().splitlines()):  # scoring the same checkpoint and zombies again replaces its line on the page
        old[(h["run"], h["steps"], tuple(h["bodies"]))] = h
    res = dict(time=at, seconds=time.time() - t0, trials=a.trials, seeds_from=score.SEED0, conditions=CONDS, human=HUMAN, problems=problems, rows=rows, details=full, definitions=score.DEFINITIONS)
    default = lambda v: v.item() if hasattr(v, "item") else str(v)
    for path, text in ((out / "scores" / "latest.json", json.dumps(score.finite(res), indent=1, allow_nan=False, default=default)), (out / "SCOREBOARD.md", page(res, sorted(old.values(), key=lambda h: (min(ORDER.get(b, 99) for b in h["bodies"]), h["time"]))))):
        path.with_suffix(".tmp").write_text(text)
        os.replace(path.with_suffix(".tmp"), path)
    print("\n".join(table([r for r in rows if r["setting"] == FLOPPY])))
    for p in problems:
        print("!", p)
    print(f"{len(tasks)} trials in {time.time() - t1:.0f} s, {time.time() - t0:.0f} s in all; wrote {out / 'SCOREBOARD.md'} and {out / 'scores' / 'latest.json'}")


if __name__ == "__main__":
    main()
