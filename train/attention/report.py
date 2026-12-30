"""Aggregate 80 paired starts, keeping the three scorers together for resampling."""
import argparse
import json
from pathlib import Path

import numpy as np

SEEDS = (173, 241, 862)
SCENES = ('near', 'middle', 'far', 'across', 'away')


def load(folder, scene):
    meta = None
    values = []
    for seed in SEEDS:
        f = json.loads((folder / f'{scene}-{seed}.json').read_text())
        assert f.pop('seed') == seed and f['name'] == scene and f['size'] == 48
        v = np.array(f.pop('values'))
        if meta is None:
            meta = f
        assert f == meta and v.shape == (f['n'], len(f['modes']), 7)
        assert np.isfinite(v).all() and (v[:, :, 0] <= 48).all() and (v[:, :, 2] >= 0).all()
        assert (v[:, :, 0] >= v[:, :, 1]).all() and (v[:, :, 1] >= v[:, :, 2]).all()
        assert (v[:, :, 4] <= 48).all() and (v[:, :, 4] >= v[:, :, 5]).all()
        assert (v[:, :, 5] >= 0).all() and (v[:, :, 6] >= 0).all()
        values.append(v)
    return meta, np.array(values)


def report(folder):
    out = {}
    for scene in SCENES:
        meta, scores = load(folder, scene)
        n = meta['n']
        rng = np.random.default_rng(80471)
        samples = rng.integers(0, n, size=(10000, n))
        # Same resampled starts for every arm and model. This quantifies scene
        # variation conditional on these three fits, not uncertainty over fits.
        modes = meta['modes']
        body_counts = scores[:, :, :, :3].sum(axis=(0, 1)).astype(int)
        pct = scores[:, :, :, 0] * (100 / 48)
        ref = pct[:, :, modes.index('moving')]
        print(scene, 'target x =', meta['tx'], 'lateral speed =', meta['lateral'])
        condition = {}
        for k, mode in enumerate(modes):
            delta = (ref - pct[:, :, k]).mean(axis=0)
            ci = np.quantile(delta[samples].mean(axis=1), [.025, .975])
            row = dict(
                diverted=int(body_counts[k, 0]),
                chosenWhileVisible=int(body_counts[k, 1]),
                sawAtEveryDecision=int(body_counts[k, 2]),
                percent=round(pct[:, :, k].mean().item(), 4),
                percentBySeed=pct[:, :, k].mean(axis=1).round(4).tolist(),
                extraDistanceAt11s=round(scores[:, :, k, 3].mean().item(), 4),
                anyVisibleChoicePercent=round(scores[:, :, k, 4].mean().item() / 48 * 100, 4),
                oneSecondVisiblePercent=round(scores[:, :, k, 5].mean().item() / 48 * 100, 4),
                meanSwitches=round(scores[:, :, k, 6].mean().item() / 48, 4),
                movingMinusThisPoints=round(delta.mean().item(), 4),
                paired95Points=ci.round(4).tolist(),
            )
            condition[mode] = row
            print(' ', mode, row['percent'], row['sawAtEveryDecision'], row['paired95Points'])
        out[scene] = dict(
            starts=n, observers=48 * n * len(SEEDS), offset=meta['offset'],
            tx=meta['tx'], lateral=meta['lateral'], conditions=condition,
        )
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--out', type=Path)
    parser.add_argument('--check', type=Path)
    args = parser.parse_args()
    rows = report(args.folder)
    if args.out:
        with args.out.open('x') as f:
            json.dump(rows, f, indent=2, allow_nan=False)
            f.write('\n')
    if args.check:
        assert json.loads(args.check.read_text()) == rows, 'Unexpected change from reference'
        print('Matched reference')


if __name__ == '__main__':
    main()
