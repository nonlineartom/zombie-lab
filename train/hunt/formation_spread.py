"""Quantify how one swap or a full role change alters a matched ambush.

Every start has all 24 assignments. Each unordered pair is compared once.
Resample starts, never the many correlated pairs within them.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch

if __package__:
    from .formation import data, DEALS, TARGETS
else:
    from formation import data, DEALS, TARGETS


ROLES = np.array(DEALS)
ONE, TWO = np.triu_indices(len(DEALS), 1)
DIFFER = (ROLES[ONE] != ROLES[TWO]).sum(1)
assert np.bincount(DIFFER).tolist() == [0, 0, 72, 96, 108]


def hitters(y):
    """Convert one damage bit per role to one per body, even after a swap."""
    index = np.broadcast_to(ROLES, y.shape[:2]+(4,))
    body = np.take_along_axis(y[:, :, -4:], index, axis=2)
    assert np.array_equal(body.sum(2), 4*y[:, :, 3])
    assert np.array_equal(body.any(2), y[:, :, 0])
    return body.astype(bool)


def rates(counts, rng):
    n = len(next(iter(counts.values()))[0])
    weights = rng.multinomial(n, np.full(n, 1/n), size=2500)
    results = {}
    for name, (positive, total) in counts.items():
        assert len(positive) == len(total) == n
        reps = weights @ total
        samples = (weights[reps > 0] @ positive) / reps[reps > 0]
        lo, hi = np.quantile(samples, [.025, .975]) if len(samples) else (None, None)
        results[name] = dict(mean=float(positive.sum()/total.sum()) if total.sum() else None,
                             lo=lo, hi=hi, observations=int(total.sum()))
    return results


def compare(y, body, mask, seconds, rng):
    a, b = ONE[mask], TWO[mask]
    left, right = y[:, a], y[:, b]
    change = np.abs(left-right)
    any_hit = (left[:, :, 0]+right[:, :, 0]) > 0
    both = (left[:, :, 0]*right[:, :, 0]) > 0
    changed = body[:, a] != body[:, b]
    jobs = ROLES[a] != ROLES[b]
    assert np.all(changed.any(2) <= any_hit)
    all_pairs = np.full(len(y), len(a))
    def all_of(v):
        return v.sum(1), all_pairs
    def on_either(v):
        return (v*any_hit).sum(1), any_hit.sum(1)
    def on_both(v):
        return (v*both).sum(1), both.sum(1)
    measures = dict(hitFlip=all_of(change[:, :, 0]), twoFlip=all_of(change[:, :, 1]),
                    chainFlip=all_of(change[:, :, 2]), gripFlip=all_of(change[:, :, 6]),
                    biteFlip=all_of(change[:, :, 7]), bodiesChanged=all_of(changed.any(2)),
                    hpGap=all_of(change[:, :, 4]*35), attackersGap=all_of(change[:, :, 3]*4),
                    bodiesChangedOnEither=on_either(changed.any(2)),
                    bodiesChangedOnBoth=on_both(changed.any(2)), timeGapOnBoth=on_both(change[:, :, 5]*seconds))
    if (~jobs).any():
        measures['unchangedRoleHitFlip'] = ((changed & ~jobs).sum((1, 2)), np.full(len(y), (~jobs).sum()))
    return dict(perStart=len(a), pairs=len(y)*len(a), **rates(measures, rng))


def same_role(body, rng):
    """Hold the body, role, formation and all private draws fixed.

    For each of 16 body/role combinations per layout, there are six
    ways to cast the remaining three. Count when the body hits in only
    some of those six. Decompose within-layout binary hit variance with
    the exact uniform distribution on the 24 assignments.
    """
    n = len(body)
    hits = np.stack([np.stack([body[:, ROLES[:, i] == r, i].sum(1)
                               for r in range(4)], axis=1)
                     for i in range(4)], axis=1)
    assert hits.shape == (n, 4, 4) and np.array_equal(hits.sum(2), body.sum(1))
    # Use a common denominator of 24 squared. Integer sums preserve
    # the decomposition even for bodies which never hit the player.
    total = hits.sum(2)
    spread = (total*(24-total)).sum(1)
    within = 4*(hits*(6-hits)).sum((1, 2))
    between = ((4*hits-total[:, :, None])**2).sum((1, 2))//4
    assert np.array_equal(spread, within+between)
    measures = dict(
        hitVaries=(((hits > 0) & (hits < 6)).sum((1, 2)), np.full(n, 16)),
        withinRoleVarianceShare=(within, spread))
    stats = rates(measures, rng)
    # This denominator is a sum of variances, not an observation count.
    del stats['withinRoleVarianceShare']['observations']
    return stats


def group(y, meta, cfg):
    rng = np.random.default_rng(2348751)
    body = hitters(y)
    varied = lambda a: (np.any(a != a[:, :1], axis=1).sum(axis=-1)
                        if a.ndim == 3 else np.any(a != a[:, :1], axis=1))
    n = len(y)
    one = np.ones(n)
    by_start = rates(dict(anyHitVaries=(varied(y[:, :, 0]), one),
                          damagingBodiesVary=(varied(body) > 0, one),
                          chainVaries=(varied(y[:, :, 2]), one),
                          hpRange=(np.ptp(y[:, :, 4], axis=1)*35, one)), rng)
    teams = {}
    for t, names in enumerate(cfg['teams']):
        relevant = meta[:, 0] == t
        if not relevant.any():
            continue
        table = {}
        for i, name in enumerate(names):
            row = body[relevant, :, i]
            table[name] = {label: float(row[:, ROLES[:, i] == role].mean())
                           for role, label in enumerate(TARGETS[-4:])}
        teams[str(t)] = dict(layouts=int(relevant.sum()), hitByBody=table)
    out = dict(layouts=n, byStart=by_start, byTeam=teams)
    for key, mask in [('swap', DIFFER == 2), ('allChanged', DIFFER == 4), ('distinct', DIFFER > 0)]:
        out[key] = compare(y, body, mask, cfg['seconds'], rng)
    out['fixedRole'] = same_role(body, rng)
    return out


def self_check():
    # Hold body 2's damage fixed, then hold a boisterous attack fixed instead.
    y = np.zeros((2, 24, len(TARGETS)))
    y[:, :, 0], y[:, :, 3] = 1, .25
    y[0, np.arange(24), ROLES[:, 2]+12] = 1
    y[1, :, 14] = 1
    flags = hitters(y)
    assert flags[0, :, 2].all() and np.array_equal(flags[1], ROLES == 2)
    rng = np.random.default_rng(7)
    assert same_role(flags[:1], rng)['withinRoleVarianceShare']['mean'] is None
    assert same_role(flags, rng)['withinRoleVarianceShare']['mean'] == 0
    tied = np.zeros_like(flags[:1])
    tied[0, :, 0] = ROLES[:, 1] < ROLES[:, 2]
    stats = same_role(tied, rng)
    assert stats['withinRoleVarianceShare']['mean'] == 1
    assert stats['hitVaries']['mean'] == .25
    r = compare(y, flags, DIFFER == 4, 8, np.random.default_rng(5))
    assert r['bodiesChanged']['mean'] == .5 and r['hitFlip']['mean'] == 0
    r = compare(y, flags, DIFFER == 2, 8, np.random.default_rng(5))
    assert r['bodiesChanged']['mean'] == .25 and r['unchangedRoleHitFlip']['mean'] == 0


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('folder', type=Path)
    p.add_argument('out', type=Path)
    args = p.parse_args()
    torch.set_num_threads(1)
    self_check()
    cfg, sets = data(args.folder, False)
    report = dict(source=cfg, hpCap=35, bootstrap='2500 draws of whole layouts within each split')
    for split in ['test', 'giant']:
        _, y, meta = sets[split]
        report[split] = group(y.numpy().astype(float), meta.numpy(), cfg)
        print(split, len(y), 'layouts', 'all changed', report[split]['allChanged']['bodiesChanged'])
    args.out.write_text(json.dumps(report, allow_nan=False, indent=2)+'\n')


if __name__ == '__main__':
    main()
