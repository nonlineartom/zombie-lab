"""Aggregate paired crowd starts, keeping fits and interacting walkers together."""

import argparse
import csv
import json
from pathlib import Path

import numpy as np

PROFILES = ["obsessive", "impulsive", "social", "suspicious", "instigator"]
ROLES = ["aggressive", "fast", "boisterous", "clever"]
FITS = [661, 947, 1511]
STARTS = list(range(92001, 92129))
WHOLE = {"split", "bothGroups"}
METRICS = ["first", "ever", "held", "visible", "diverted", "engagedDiverted", "driftOnly",
           "switches", "repeatedSwitch", "late", "sent", "remaining", "sight", "memory", "cleared"]


def report(folder, out):
    runs = [json.loads((folder / f"starts-{s}.json").read_text()) for s in FITS]
    columns = runs[0]["columns"]
    groups = list(runs[0]["runs"][str(STARTS[0])])
    for d, seed in zip(runs, FITS):
        assert d["fit"] == seed and d["columns"] == columns
        assert list(map(int, d["runs"])) == STARTS
        assert all(list(v) == groups for v in d["runs"].values())
    values = np.array([[list(d["runs"][str(s)].values()) for s in STARTS] for d in runs])
    assert np.isfinite(values).all()
    assert (values[:, :, groups.index("moving"), 0] == 48).all()
    rng = np.random.default_rng(78101)
    n = len(STARTS)
    boot = rng.multinomial(n, [1/n] * n, size=10000).astype(float)

    def counts(key):
        group, field = key.split(".")
        series = values[:, :, groups.index(group)]
        denom = np.ones_like(series[:, :, 0]) if field in WHOLE else series[:, :, 0]
        numer = series[:, :, columns.index(field)]
        if field == "late":
            denom = 10 * denom  # ten decisions from 4.4 s to 6.4 s
        if field == "sent":
            denom = 22 * denom
        return numer, denom

    def rate(key):
        x, y = counts(key)
        return round(float(x.sum() / y.sum()), 6)

    def interval(key, other=None):
        def parts(k):
            x, y = counts(k)
            by_fit = x.sum(1)/y.sum(1)
            return x.sum()/y.sum(), (boot @ x.sum(0))/(boot @ y.sum(0)), by_fit
        v, p, by_fit = parts(key)
        if other:
            w, q, other_fit = parts(other)
            v, p, by_fit = v-w, p-q, by_fit-other_fit
        lo, hi = np.quantile(p, [.025, .975])
        return dict(mean=round(float(v), 6), low=round(float(lo), 6), high=round(float(hi), 6),
                    byFit=by_fit.round(6).tolist())

    tests = [
        ("moving.diverted", None), ("fixed.diverted", None), ("shuffled.diverted", None),
        ("moving.diverted", "fixed.diverted"), ("moving.diverted", "shuffled.diverted"),
        ("moving.diverted", "solo.diverted"), ("moving.diverted", "near.diverted"),
        ("moving.diverted", "weak.diverted"), ("moving.diverted", "cross.diverted"),
        ("moving.remaining", None), ("moving.sight", "moving.baselineSight"),
        ("rotated/impulsive.first", "rotated/instigator.first"),
        ("rotated/impulsive.first", "rotated/obsessive.first"),
        ("rotated/impulsive.diverted", "rotated/obsessive.diverted"),
        ("moving/social.held", "solo/social.held"),
        ("corroborated/suspicious.held", "duplicate/suspicious.held"),
        ("corroborated/suspicious.diverted", "duplicate/suspicious.diverted"),
        ("partial/social.diverted", "muted/social.diverted"),
        ("partial/social.diverted", "leaders/social.diverted"),
        ("partial/unheard.diverted", "muted/unheard.diverted"),
        ("facing/unheard.diverted", "muted/unheard.diverted"),
        ("partialNoise/unheard.diverted", "mutedNoise/unheard.diverted"),
        ("partial/unheard.diverted", "partialNoise/unheard.diverted"),
        ("reject.late", "fixed.late"), ("reject.diverted", "fixed.diverted"),
        ("renewed.renewed", "reject.renewed"),
        ("split.split", None), ("split.bothGroups", None),
        ("late/impulsive.both", "late/instigator.both"),
        ("late/impulsive.switchedSide", "moving/impulsive.switchedSide"),
    ]
    ci = {k + (" minus "+b if b else ""): interval(k, b) for k, b in tests}
    def table(seq, metrics):
        return {g: {m: rate(g+"."+m) for m in metrics} for g in seq}
    result = {
        "firstStart": STARTS[0], "lastStart": STARTS[-1], "fits": FITS,
        "conditions": runs[0]["conditions"], "rotations": 5,
        "crowdRuns": len(STARTS)*len(FITS)*(len(runs[0]["conditions"])+4),
        "units": "fractions, counts of changes per walker, metres for remaining",
        "intervals": ci,
        "mixed": table([g for g in groups if "/" not in g], METRICS+["baselineSight", "renewed"]),
        "rotated": table(["rotated/"+p for p in PROFILES], METRICS),
        "crossed": table(["role/"+r+"/"+p for r in ROLES for p in PROFILES],
                         ["first", "held", "diverted"]),
        "partialHearing": table([g for g in groups if g.endswith(("/unheard", "/audible", "/social"))
                                 and g.split("/")[0] in ["partial", "muted", "leaders", "facing",
                                                        "weakPartial", "partialNoise", "mutedNoise"]],
                                ["ever", "peer", "held", "diverted", "sent", "remaining"]),
        "byProfile": table([g for g in groups if "/" in g and g.split("/")[0] in
                            ["moving", "fixed", "shuffled", "solo", "duplicate", "corroborated",
                             "weak", "near", "reject", "renewed", "split", "late"]],
                           ["first", "held", "diverted", "late", "both", "switchedSide", "renewed"]),
        "twoSides": table(["split"], ["towardA", "towardB", "both", "split", "bothGroups"]),
    }
    out.mkdir(exist_ok=True, parents=True)
    (out/"summary.json").write_text(json.dumps(result, indent=2, allow_nan=False)+"\n")
    # Enough integer numerators and denominators to independently resample
    # all published intervals without running the solver or reading weights.
    keys = list(dict.fromkeys(k for pair in tests for k in pair if k))
    data = {k: counts(k) for k in keys}
    with (out/"pairs.csv").open("w", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(["fit", "start"]+[k+"."+s for k in keys for s in ("sum", "n")])
        for i, fit in enumerate(FITS):
            for j, start in enumerate(STARTS):
                writer.writerow([fit, start]+[f"{v[i,j]:.7f}".rstrip("0").rstrip(".")
                                               for k in keys for v in data[k]])
    for key, stats in ci.items():
        print(key, *[stats[k] for k in ("mean", "low", "high")])
    print("Number of simulations", result["crowdRuns"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    report(args.folder, args.out)
