"""Evaluate a threefold inward cost on fresh starts and displaced locations."""
import argparse
import csv
import json
from pathlib import Path

import numpy as np


def report(folder, out):
    summary = {}
    fields = ["gain", "inward", "value", "net", "physical", "visibleTurns", "heard", "outside"]
    methods = ["radial", "standard", "careful"]
    out.mkdir(exist_ok=True, parents=True)
    with (out/"fresh.csv").open("w", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(["walkers", "seed", "fitIndex", "x", "y", "seen", "choice", "proposal", *fields])
        for n, first, count in [(1000, 61001, 120), (6000, 62001, 72)]:
            rows = []
            for i in range(first, first+count):
                d = json.loads((folder/f"{i}.json").read_text())
                assert d["seed"] == i and d["n"] == n
                rows.append(d)
                for k in methods:
                    z = d["results"][k]
                    writer.writerow([n, i, d["fit"], d["ref"]["x"], d["ref"]["y"], d["seen"],
                                     k, z["idx"], *[round(z[f], 6) for f in fields]])
            rng = np.random.default_rng(n+335)
            # Bootstrap matched layouts within each fixed reference location.
            strata = np.arange(count).reshape(-1, 3).T
            inds = np.concatenate([rng.choice(s, size=(10000, len(s))) for s in strata], axis=1)

            def get(method, field):
                return np.array([d["results"][method][field] for d in rows])

            def contrast(other, f):
                diff = get("careful", f)-get(other, f)
                return [round(float(x), 4) for x in
                        (diff.mean(), *np.quantile(diff[inds].mean(1), [.025, .975]))]

            def means(indices):
                return {k: {f: round(float(get(k, f)[indices].mean()), 4) for f in fields} for k in methods}

            summary[n] = dict(starts=count, firstStart=first, lastStart=first+count-1,
                              means=means(np.arange(count)),
                              byReference=[dict(location=rows[s[0]]["ref"], means=means(s)) for s in strata],
                              carefulMinus={k: {f: contrast(k, f) for f in fields} for k in methods[:2]})
            print(n, summary[n]["means"])
            print("careful minus radial", summary[n]["carefulMinus"]["radial"])
    (out/"fresh.json").write_text(json.dumps(summary, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    report(args.folder, args.out)
