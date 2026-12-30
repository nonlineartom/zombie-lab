"""Reduce matched trials and continuous runs. Layout is the sampling unit."""

import argparse
import json
from pathlib import Path

import numpy as np

from fit import SEEDS

BOOTSTRAPS = 4096


def rounded(x):
    return round(float(x), 7) if np.isfinite(x) else None


class Study:
    def __init__(self, folder, prefix):
        files = [json.loads((folder/f"{prefix}-{s}.json").read_text()) for s in SEEDS]
        self.data = []
        layouts = [r["seed"] for r in files[0]["records"]]
        assert len(set(layouts)) == len(layouts)
        for fit, f in zip(SEEDS, files):
            assert f["fit"] == fit
            assert [r["seed"] for r in f["records"]] == layouts
            self.data.append([r["by"] for r in f["records"]])
        self.layouts = layouts
        self.keys = list(self.data[0][0])
        self.weights = np.random.default_rng(99218).multinomial(
            len(layouts), np.full(len(layouts), 1/len(layouts)), BOOTSTRAPS)
        self.stats = {}
        for k in self.keys:
            values = {"n": int(self.matrix(k, "n").sum())}
            for field in self.data[0][0][k]:
                if field != "n":
                    values[field] = rounded(self.rate(k, field))
            self.stats[k] = values

    def matrix(self, k, field):
        return np.array([[a[k][field] for a in row] for row in self.data], dtype=np.float64)

    def rate(self, k, field):
        n = self.matrix(k, "n").sum()
        return self.matrix(k, field).sum()/n if n else np.nan

    def difference(self, a, b, field):
        n, m = self.matrix(a, "n"), self.matrix(b, "n")
        assert np.array_equal(n, m), (a, b)
        diff = self.matrix(a, field)-self.matrix(b, field)
        totals = self.weights @ n.sum(0)
        good = totals > 0
        samples = (self.weights @ diff.sum(0))[good]/totals[good]
        assert len(samples) >= BOOTSTRAPS*.95
        limits = np.quantile(samples, [.025, .975])
        return dict(arm=a, control=b, measure=field, difference=rounded(diff.sum()/n.sum()),
                    interval=list(map(rounded, limits)), validResamples=len(samples),
                    byFit=list(map(rounded, diff.sum(1)/n.sum(1))))

    def result(self, arms, pairs):
        return dict(starts=len(self.layouts), first=self.layouts[0], last=self.layouts[-1],
                    trials=len(self.layouts)*len(self.data)*arms, pooled=self.stats,
                    contrasts=[self.difference(*pair) for pair in pairs])


def matched(folder, prefix):
    s = Study(folder, prefix)
    tests = []
    for key in ["", "/persistent", "/gradual", "/quick", "/quickSocial"]:
        for k in ["held", "committed"]:
            tests += [("five"+key, "fresh"+key, k), ("five"+key, "quietPersistent"+key, k)]
    for k in ["held", "diverted", "committed"]:
        for a,b in [("leaders", "muted"), ("partial", "partialMute")]:
            for group in ["social", "others"]:
                tests.append((a+"/"+group, b+"/"+group, k))
    for arm in ("novel", "gap180", "similar", "unchecked", "twoHits", "sameKey"):
        tests.append((arm, "five", "held"))
    assert s.stats["five"] == s.stats["sameKey"]
    assert all(s.stats["fresh"][k] == s.stats["zero"][k] for k in ("held", "diverted", "calls"))
    assert s.stats["five/quick"]["held"] < s.stats["five/persistent"]["held"]
    assert s.stats["partial/others"]["direct"] == 0
    assert s.stats["partialMute/others"]["held"] == 0
    return s.result(1+sum("/" not in k for k in s.keys), tests)


def continuous(folder, n, shape):
    s = Study(folder, f"loop-{n}-{shape}")
    tests = []
    added = "recallOnly/all" in s.keys
    fields = ["held", "diverted", "committed"]
    controls = ["muted", "without", "unfamiliar"]
    if added:
        fields += ["later", "laterCommitted"]
        controls += ["noExcitement", "noJoining", "recallOnly"]
    for field in fields:
        for key in ["all", "prior", "quickSocial"]:
            for control in controls:
                tests.append(("repeat/"+key, control+"/"+key, field))
    return s.result(8 if added else 5, tests)


def transitions(folder, shape):
    s = Study(folder, "changes-"+shape)
    totals = {}
    for key in s.keys:
        totals[key] = {k: int(s.matrix(key, k).sum()) for k in s.stats[key]}
    # These are replays of matched cells plus the excitement ablation.
    result = s.result(6, [])
    result["counts"] = totals
    return result


def individual(folder, shape):
    s = Study(folder, "individual-"+shape)
    tests = []
    for arm, control, key in [("oneOnly", "none", "audience"), ("repeat", "muteOne", "audience"),
                              ("repeat", "muteRandom", "randomAudience")]:
        for field in ("held", "committed", "laterCommitted"):
            for group in (key, "quick", "social"):
                tests.append((arm+"/"+group, control+"/"+group, field))
    return s.result(7, tests)


def place(folder, offset):
    s = Study(folder, f"place-{offset}")
    tests = []
    fields = ("held", "committed", "laterCommitted", "inward", "outward")
    for key in ["all", "prior", "quickSocial"]:
        for field in fields:
            tests.append(("repeat/"+key, "muted/"+key, field))
    result = s.result(3, tests)
    result["source"] = dict(start=[4+offset, 4], end=[14+offset, 4], radius=26)
    # Keep crowd counts alongside conditional rates. The size of an exposed
    # subgroup can change when the path moves to a different part of town.
    result["perRun"] = {k: {field: rounded(s.matrix(k, field).mean()) for field in s.stats[k]}
                        for k in s.keys}
    result["runs"] = [dict(fit=SEEDS[i], seed=s.layouts[j], calls=trial["repeat/all"],
                           muted=trial["muted/all"])
                      for i, rows in enumerate(s.data) for j, trial in enumerate(rows)]
    return result


def save(path, obj):
    obj = {"fitOrder": SEEDS, "bootstrapReplicates": BOOTSTRAPS, **obj}
    path.write_text(json.dumps(obj, indent=2, allow_nan=False)+"\n")
    print(path.name, sum(x["trials"] for x in obj.values() if isinstance(x, dict)), "trials")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--matched", action="store_true")
    parser.add_argument("--both", action="store_true",
                        help="write separate files for the optional renewal model")
    parser.add_argument("--loop", type=int, nargs="+")
    parser.add_argument("--changes", action="store_true")
    parser.add_argument("--place", action="store_true")
    parser.add_argument("--individual", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    suffix = "-both.json" if args.both else ".json"
    if args.matched:
        save(args.out/("matched"+suffix), dict(moving=matched(args.folder, "matched"),
                                          fixed=matched(args.folder, "fixed")))
    if args.changes:
        save(args.out/"changes.json", {scene: transitions(args.folder, scene)
                                      for scene in ("moving", "fixed")})
    if args.place:
        save(args.out/"placement.json", {f"offset-{x}": place(args.folder, x) for x in (0, 12, 24)})
    if args.individual:
        save(args.out/"individual.json", {scene: individual(args.folder, scene)
                                         for scene in ("moving", "fixed")})
    if args.loop:
        save(args.out/("continuous"+suffix),
             {f"{n}-{scene}": continuous(args.folder, n, scene)
              for n in args.loop for scene in ("moving", "fixed")})
