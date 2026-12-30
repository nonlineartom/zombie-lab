"""Timed comparisons with whole-crowd confidence intervals."""
import argparse
import csv
import json
from pathlib import Path

import numpy as np

FITS = (661, 947, 1511)
STARTS = list(range(73001, 73097))


def report(folder, out):
    runs = [json.loads((folder/f"{fit}.json").read_text()) for fit in FITS]
    first = runs[0]
    scenes, arms, times, fields = (first[k] for k in ["scenes", "arms", "times", "columns"])
    for fit, d in zip(FITS, runs):
        assert fit == d["fit"] and fields == d["columns"] and times == d["times"]
        assert [r["seed"] for r in d["runs"]] == STARTS
    summary = {"fits": FITS, "starts": [STARTS[0], STARTS[-1]], "walkers": 48,
               "times": times, "measurements": {}, "paired": {}}
    rng = np.random.default_rng(88972)
    boot = rng.integers(0, len(STARTS), (10000, len(STARTS)))
    series = {}
    for scene in scenes:
        summary["measurements"][scene] = {}
        for arm in arms:
            rows = np.asarray([[r[scene][arm]["rows"] for r in d["runs"]] for d in runs])
            hits = np.asarray([[r[scene][arm]["received"] for r in d["runs"]] for d in runs])
            assert np.isfinite(rows).all()
            means = rows.mean((0, 1))/48
            assert (means[times.index(16.8):, fields.index("active")] == 0).all()
            result = {name: means[:, i].round(6).tolist() for i, name in enumerate(fields)}
            result["pulsesHeardPerWalker"] = round(float(hits.mean()/48), 6)
            summary["measurements"][scene][arm] = result
            series[(scene, arm)] = rows.mean(0)/48
            print(scene, arm, "metres at 6.4, 16.8, 24, 40 s",
                  *(round(result["extraMetres"][times.index(t)], 2) for t in [6.4, 16.8, 24, 40]),
                  "2m at 24s", round(result["twoBehind"][7], 3))

    def series_at(scene, arm, t, field="extraMetres"):
        return series[(scene, arm)][:, times.index(t), fields.index(field)]

    tests = {}
    for scene in scenes:
        for t in [16.8, 24, 40]:
            trail = series_at(scene, "trail", t)
            for arm in ["silent", "burst", "repeat", "handoff"]:
                tests[f"{scene}.trail-{arm}.{t}"] = trail - series_at(scene, arm, t)
            tests[f"{scene}.stretched-burst.{t}"] = series_at(scene, "stretched", t)-series_at(scene, "burst", t)
            tests[f"{scene}.spaced-stretched.{t}"] = series_at(scene, "spaced", t)-series_at(scene, "stretched", t)
            tests[f"{scene}.spaced-burst.{t}"] = series_at(scene, "spaced", t)-series_at(scene, "burst", t)
            tests[f"{scene}.trail.withinDelta.{t}"] = series_at(scene, "trail", t, "withinDelta")
    for t in [16.8, 24, 40]:
        tests[f"screened-crossing.trail.{t}"] = (series_at("screened", "trail", t) -
                                                 series_at("crossing", "trail", t))
    out.mkdir(parents=True, exist_ok=True)
    with (out/"duration.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["start"]+list(tests))
        for i, seed in enumerate(STARTS):
            writer.writerow([seed]+[round(float(v[i]), 8) for v in tests.values()])
    for key, diff in tests.items():
        lo, hi = np.quantile(diff[boot].mean(1), [.025, .975])
        summary["paired"][key] = [round(float(x), 6) for x in [diff.mean(), lo, hi]]
    (out/"duration.json").write_text(json.dumps(summary, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    report(args.folder, args.out)
