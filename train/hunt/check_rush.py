"""Character speed override is opt-in and cannot change a starting body."""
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


if __name__ == '__main__':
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
