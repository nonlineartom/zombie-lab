"""Check pursuit speed commands and optionally recover both browser gaits."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from zfast.env import BatchEnv


def starts(override):
    params = dict(chr_p=1, speed_lo=2., speed_hi=2., charge=0, p_fallen=0)
    if override is not None:
        params['chr_cmd'] = override
    env = BatchEnv(['office_worker'], 16, 1, seed=902, params=params)
    try:
        obs, priv = env.reset()
        return obs.copy(), priv.copy()
    finally:
        env.close()


def check_exports():
    """Compare fresh exports, including normalisation and the simulated actions."""
    training = Path(__file__).resolve().parents[1]
    total = 0
    with TemporaryDirectory(prefix='hunt-gaits-') as tmp:
        for gait, size, label in [('rush', 48, 'Pack'), ('dash', 40, 'Terrain')]:
            folder = Path(tmp)/gait
            name = f'hunt_{gait}'
            source = training/'runs'/'keep'/f'{name}_{size}M.pt'
            subprocess.run([
                sys.executable, '-m', 'zfast.export', str(source),
                '--id', name, '--label', f'{label} pursuit · {size}M',
                '--speed', '1.82', '--out', str(folder),
            ], cwd=training, check=True)
            live = training.parent/'web'/'public'/f'hunt-{gait}.json'
            expected = json.loads(live.read_text())
            actual = json.loads((folder/'policy.json').read_text())
            for policy in (actual, expected):
                # The input path and creation time depend on the checkout.
                del policy['meta']['exported'], policy['meta']['checkpoint']
            different = sorted(k for k in actual.keys() | expected.keys()
                               if k not in actual or k not in expected or actual[k] != expected[k])
            if different:
                raise ValueError(f'{gait} export changed {different}')
            steps = actual['meta']['train_steps']
            total += steps
            print(gait, steps, 'steps,', len(actual['test_vectors']), 'rollout examples matched')
    print(total, 'training steps across both pursuit actors')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--exports', action='store_true', help='Rebuild the saved gaits in a temporary folder')
    args = parser.parse_args()
    old, ctx = starts(None)
    off, other = starts(0)
    sprint, _ = starts(1)
    np.testing.assert_array_equal(old, off)
    np.testing.assert_array_equal(ctx, other)
    channels, = np.where(np.any(sprint != old, axis=0))
    assert len(channels) == 1, channels
    k = channels[0]
    assert .53 <= old[:, k].min() and old[:, k].max() <= .67
    assert sprint[:, k].min() > 1.9
    print('Same body and initial state, new request only at channel', k)
    if args.exports:
        check_exports()
