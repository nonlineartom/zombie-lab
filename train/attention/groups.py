"""Check paired hearing experiments and estimate their variation across starts."""
import argparse
import json
from pathlib import Path

import numpy as np


def summary(folder):
    result = {}
    for path in sorted(folder.glob('*.json')):
        d = json.loads(path.read_text())
        n, count = d['n'], d['scene']['count']
        rows = np.array(d['rows'], dtype=np.float64)
        assert rows.shape == (n, len(d['arms']), len(d['columns']))
        assert np.isfinite(rows).all()
        assert np.allclose(rows.mean(0), d['means'], atol=.000006, rtol=0)
        assert (rows[:, :, :2] >= 0).all()
        assert (rows[:, :, 0] <= count).all() and (rows[:, :, 1] <= 48 - count).all()
        assert (rows[:, :, 7] <= rows[:, :, 1]).all()
        assert d['arms'][0] == 'off'
        assert d['columns'][:3] == ['direct', 'indirect', 'silentTargetCost']
        boot = np.random.default_rng(65713).integers(n, size=(10000, n))
        output = {}
        for j, arm in enumerate(d['arms']):
            direct, indirect, cost = rows[:, j, :3].T
            delta = indirect - rows[:, 0, 1]
            ci = np.quantile(delta[boot].mean(axis=1), [.025, .975])
            output[arm] = dict(
                direct=int(direct.sum()), indirect=int(indirect.sum()),
                indirectWithSightAtEnd=int(rows[:, j, 7].sum()),
                percentIndirect=round(100 * indirect.mean().item() / (48 - count), 3),
                indirectPerCrowd=round(indirect.mean().item(), 4),
                indirectGain=round(delta.mean().item(), 4),
                gain95=ci.round(4).tolist(),
                silentCostMetres=round(cost.mean().item(), 4),
                silentMeanDisplacement=round(rows[:, j, 3].mean().item(), 4),
            )
        result[path.stem] = dict(starts=n, hearing=count, arms=output)
        print(path.stem, [(k, v['indirectPerCrowd'], v['silentCostMetres']) for k, v in output.items()])
    assert result, 'No test results'
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--out', type=Path)
    parser.add_argument('--check', type=Path)
    args = parser.parse_args()
    data = summary(args.folder)
    if args.out:
        with args.out.open('x') as f:
            json.dump(data, f, indent=2, allow_nan=False)
            f.write('\n')
    if args.check:
        assert data == json.loads(args.check.read_text())
        print('Matched reference')


if __name__ == '__main__':
    main()
