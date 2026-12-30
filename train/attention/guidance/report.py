"""Whole-start validation of path ranking and its bystander cost."""
import argparse
import csv
import json
from pathlib import Path

import numpy as np

COLUMNS = ["forecast", "predictedGain", "predictedInward", "predictedTurns", "exposure", "radial",
           "gain", "inward", "value", "net", "physical", "visibleTurns", "heard", "outside"]


def one_size(data, n, start, count, writer):
    for k, d in enumerate(data):
        assert d["n"] == n and d["seed"] == start+k and len(d["rows"]) == 24
        assert d["fitIndex"] == d["seed"] % 3
        for j, row in enumerate(d["rows"]):
            writer.writerow([n, d["seed"], d["seen"], j] + [round(row[c], 6) for c in COLUMNS])
    values = {c: np.array([[r[c] for r in d["rows"]] for d in data]) for c in COLUMNS}
    assert np.isfinite(np.stack(list(values.values()))).all()
    assert np.allclose(values["value"], values["gain"]-values["inward"])
    ids = np.arange(count)
    # The main score has a one-to-one cost. A second, exploratory comparison
    # asks what changes if the cost of drawing others inward is increased.
    picks = {k: v.argmax(1) for k, v in values.items() if k in ("exposure", "radial", "forecast", "value")}
    picks["bestMeasured"] = picks.pop("value")
    for cost in [2, 4]:
        picks[f"cost{cost}"] = (values["predictedGain"]-cost*values["predictedInward"]).argmax(1)
    def get(policy, metric):
        v = values[metric]
        return v.mean(1) if policy == "randomMean" else v[ids, picks[policy]]
    def table(policy):
        return {m: round(float(get(policy, m).mean()), 4) for m in
                ["gain", "inward", "value", "net", "physical", "visibleTurns", "heard", "outside"]}
    boot = np.random.default_rng(n+733).integers(0, count, size=(10000, count))
    def difference(left, right, metric):
        delta = get(left, metric)-get(right, metric)
        lo, hi = np.quantile(delta[boot].mean(1), [.025, .975])
        return [round(float(i), 4) for i in [delta.mean(), lo, hi]]
    def comparison(left, right):
        return {m: difference(left, right, m) for m in ("value", "physical", "inward", "outside", "net")}
    summary = dict(starts=count, firstStart=start, lastStart=start+count-1, trailsPerStart=24,
                   meanSighted=sum(d["seen"] for d in data)/count,
                   pooledCorrelation=float(np.corrcoef(values["value"].flat, values["forecast"].flat)[0, 1]),
                   positiveScoreStarts=int((get("forecast", "value")>0).sum()),
                   beatsRadial=int((get("forecast", "value")>get("radial", "value")).sum()),
                   equalRadial=int((get("forecast", "value")==get("radial", "value")).sum()),
                   choices={k: table(k) for k in ["randomMean", *picks]},
                   paired={k: comparison("forecast", k) for k in ["randomMean", "exposure", "radial", "bestMeasured"]},
                   exploratory={k: comparison(k, "radial") for k in ["cost2", "cost4"]})
    print(n, "positive score", summary["positiveScoreStarts"], "beats radial", summary["beatsRadial"])
    print("policy  gain / inward / value / net / physical / visibleTurns / heard / outside")
    for k, v in summary["choices"].items():
        print(k, *v.values())
    print("forecast minus radial", summary["paired"]["radial"])
    return summary


def report(folder, out):
    out.mkdir(exist_ok=True, parents=True)
    result = {}
    with (out/"candidates.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["walkers", "seed", "seen", "proposal", *COLUMNS])
        for n, start, count in [(1000, 57001, 96), (6000, 58001, 36)]:
            data = [json.loads((folder/f"{s}.json").read_text()) for s in range(start, start+count)]
            result[n] = one_size(data, n, start, count, writer)
    (out/"summary.json").write_text(json.dumps(result, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    report(args.folder, args.out)
