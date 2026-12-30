"""Predict the value of extending a trailing zombie's arms now or later.

Each observation has four real matched outcomes. The first head estimates
what happens immediately. The others estimate changes in log odds for a
later extension. No split contains a reversed pair from another split.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

LABELS = ['hit', 'early', 'damage', 'grip', 'bite', 'repeat', 'peer', 'both', 'chain', 'team', 'fall', 'blocked']
PERSONAS = ['aggressive', 'fast', 'boisterous', 'clever']
TICKS = [0, 7, 16, 27]
COSTS = [0, .04, .08, .12, .18, .26, .38, .5, .7, 1.]
# The same priorities are used in calibration and live choices.
# Immediate hits, a second attacker, hits <0.8 s apart and staying upright
# matter to every zombie. The emphasis on each outcome depends on role.
UTILITY = [
    [1., .3, 1.4, .24, 1.35, .62, .5, 2., 1.35, 2.35, -1.9, -.18],
    [.9, 1.5, .82, .32, .4, .4, .5, 2., 1.35, 2.10, -1.8, -.18],
    [.7, .25, .75, 1.55, .35, .32, .9, 2., 1.65, 2.15, -2., -.17],
    [.9, .41, .82, .41, .41, .37, .7, 2., 1.4, 2.30, -2.6, -.68],
]
INPUTS, OWN = 56, 36
OUTPUTS, OPTIONS = len(LABELS), len(TICKS)


class Timing(nn.Module):
    def __init__(self):
        super().__init__()
        self.own = nn.Sequential(nn.Linear(OWN, 48), nn.Tanh(), nn.Linear(48, 32), nn.Tanh())
        self.peer = nn.Sequential(nn.Linear(INPUTS-OWN, 32), nn.Tanh())
        self.head = nn.Sequential(nn.Linear(96, 64), nn.Tanh(), nn.Dropout(.09),
                                  nn.Linear(64, 48), nn.Tanh(), nn.Linear(48, OPTIONS*OUTPUTS))

    def forward(self, x):
        a = self.own(x[:, :OWN])
        b = self.peer(x[:, OWN:])
        out = self.head(torch.cat([a, b, a*b], 1)).view(-1, OPTIONS, OUTPUTS)
        return torch.cat([out[:, :1], out[:, :1]+out[:, 1:]], 1)


def data(folder, debug):
    config = json.loads((folder/('setup.json' if debug else 'manifest.json')).read_text())
    meta = ['index', 'tick', 'guard', 'move', 'role', 'partner']
    assert config['labels'] == LABELS and config['waitTicks'] == TICKS and config['meta'] == meta
    assert config['inputs'] == INPUTS and config['width'] == len(meta)+INPUTS+OPTIONS*OUTPUTS
    groups = dict(train=[], validation=[], test=[])
    unique = set()
    for j, item in enumerate(config['pairs']):
        if debug and j >= debug:
            break
        key = tuple(sorted(item['pair']))
        assert key not in unique
        unique.add(key)
        a = np.fromfile(folder/f'pair-{j}.f32', '<f4').reshape(-1, config['width'])
        assert len(a) and np.isfinite(a).all() and (debug or config['counts'][j] == len(a))
        assert np.all(np.diff(a[:, 0]) > 0) and np.all((a[:, 0] >= 0) & (a[:, 0] < config['n']))
        assert np.array_equal(a[:, len(meta)+32:len(meta)+36].argmax(axis=1), a[:, 4])
        split = item['split'] if not debug else ('train' if j < debug-2 else 'validation' if j == debug-2 else 'test')
        groups[split].append((j, a))
    if not debug:
        assert sum(len(a) for rows in groups.values() for _, a in rows) == config['records']

    def combine(rows):
        t = torch.from_numpy(np.concatenate([a for _, a in rows]))
        group = np.repeat(np.arange(len(rows)), [len(a) for _, a in rows])
        x, y = t[:, len(meta):len(meta)+INPUTS], t[:, len(meta)+INPUTS:].reshape(-1, OPTIONS, OUTPUTS)
        assert y.min() >= 0 and y.max() <= 1 and (y[:, :, 8] <= y[:, :, 7]).all()
        return dict(x=x, y=y, guard=t[:, 2].bool(), role=t[:, 4].long(), group=group,
                    pairs=[j for j, _ in rows])
    return config, {k: combine(rows) for k, rows in groups.items()}


def loss(logits, y):
    p = logits.sigmoid()
    paired = (p[:, 1:]-p[:, :1])-(y[:, 1:]-y[:, :1])
    return F.binary_cross_entropy_with_logits(logits, y) + .6*paired.square().mean()


def evaluate(p, y):
    err = p-y
    brier = err.square().mean((0, 1))
    delta = (err[:, 1:]-err[:, :1]).square().mean((0, 1))
    return dict(score=float(brier.mean()+.35*delta.mean()),
                brier=dict(zip(LABELS, brier.tolist())), difference=dict(zip(LABELS, delta.tolist())))


def values(data, scores):
    return (scores*torch.tensor(UTILITY)[data['role']][:, None, :]).sum(2)


def select(data, scores, cost):
    if cost is None:
        return torch.zeros(len(scores), dtype=torch.long)
    return (values(data, scores)-cost*torch.tensor(TICKS).div(16)).argmax(dim=1)


def paired(matrix, group):
    # Resample complete pairings to reflect changes between body types,
    # not just variation between approaches by the same two bodies.
    n = int(group.max()+1)
    a = matrix.numpy().astype('float64')
    by_pair = np.zeros((n, a.shape[1]))
    np.add.at(by_pair, group, a)
    counts = np.bincount(group)
    rng = np.random.default_rng(707149)
    draws = rng.integers(0, n, size=(2000, n))
    samples = by_pair[draws].sum(axis=1)/counts[draws].sum(axis=1)[:, None]
    delta, lo, hi = a.mean(axis=0), *np.quantile(samples, [.025, .975], axis=0)
    return {k: dict(delta=float(delta[j]), lo=float(lo[j]), hi=float(hi[j]))
            for j, k in enumerate(LABELS+['value'])}


def result(data, actions, detail=False):
    y = data['y']
    which = torch.arange(len(y))
    m = torch.cat([y, values(data, y)[:, :, None]], dim=2)
    chosen = m[which, actions]
    diff = chosen-m[:, 0]
    fields = LABELS+['value']
    describe = lambda t: dict(zip(fields, t.mean(0).tolist()))
    entry = dict(n=len(y), counts=torch.bincount(actions, minlength=OPTIONS).tolist(),
                 mean=describe(chosen), delta=describe(diff))
    if detail:
        entry.update(interval=paired(diff, data['group']))
        strata = {r: data['role'] == k for k, r in enumerate(PERSONAS)}
        strata.update(guard=data['guard'], open=~data['guard'])
        entry['subsets'] = {k: dict(n=int(b.sum()), mean=describe(chosen[b]), delta=describe(diff[b]),
                                    counts=torch.bincount(actions[b], minlength=OPTIONS).tolist())
                            for k, b in strata.items() if b.any()}
    return entry


def accept(r):
    d = r['delta']
    return (.06 <= 1-r['counts'][0]/r['n'] <= .80 and d['value'] > 0 and d['both'] >= .002
            and d['chain'] >= 0 and d['hit'] >= -.008 and d['fall'] <= .006 and d['team'] >= -.003)


@torch.no_grad()
def summaries(net, val, test):
    net.eval()
    p = net(val['x']).sigmoid()
    candidates = []
    for cost in [None, *COSTS]:
        r = result(val, select(val, p, cost))
        r.update(cost=cost, eligible=cost is None or accept(r))
        candidates.append(r)
    best = max((r for r in candidates if r['eligible']), key=lambda r: r['mean']['value'])
    cost = best['cost']
    out = dict(cost=cost, candidates=candidates, baseline='extend immediately', utility=UTILITY)
    for k, subset in [('validation', val), ('test', test)]:
        pred = net(subset['x']).sigmoid()
        fixed = [result(subset, torch.full((len(pred),), j)) for j in range(OPTIONS)]
        y = subset['y']
        out[k] = dict(evaluate(pred, y), pairs=subset['pairs'], n=len(y), fixed=fixed,
                      selected=result(subset, select(subset, pred, cost), True),
                      unconstrained=result(subset, select(subset, pred, 0), True),
                      oracle=result(subset, select(subset, y, 0)))
    return out


@torch.no_grad()
def export(net, out, subset, cost):
    save = lambda key, x: (out/(key+'.json')).write_text(json.dumps(x, allow_nan=False, separators=(',', ':'))+'\n')
    net.eval()
    w = nn.utils.parameters_to_vector(net.parameters())
    save('weights', dict(name='tandem', weights=w.tolist(), utility=UTILITY, cost=cost))
    ids = torch.linspace(0, len(subset['x'])-1, 32).long()
    x = subset['x'][ids]
    p = net(x).sigmoid()
    sample = dict(role=subset['role'][ids])
    save('tandem', dict(x=x.tolist(), y=p.tolist(),
                        choices=select(sample, p, cost).tolist(), free=select(sample, p, 0).tolist()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--threads', type=int, default=3)
    parser.add_argument('--epochs', type=int, default=52)
    parser.add_argument('--init')
    parser.add_argument('--no-peers', action='store_true')
    parser.add_argument('--debug', type=int, help='Smoke test with this many complete pair files')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(938102)
    torch.set_num_threads(args.threads)
    config, sets = data(args.folder, args.debug)
    train, val, test = (sets[k] for k in ('train', 'validation', 'test'))
    if args.no_peers:
        for subset in sets.values():
            subset['x'][:, OWN:] = 0
    net = Timing()
    if __package__:
        from .warm import initialize
    else:
        from warm import initialize
    initialize(net, 'tandem', args.init)
    opt = torch.optim.AdamW(net.parameters(), lr=.0036, weight_decay=.006)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=.00014)
    log = dict(config=config, debug=args.debug, peer=not args.no_peers, history=[],
               train=dict(n=len(train['x']), pairs=train['pairs']))
    best = float('inf')
    for j in range(1, args.epochs+1):
        net.train()
        for ids in torch.randperm(len(train['x'])).split(448):
            opt.zero_grad()
            loss(net(train['x'][ids]), train['y'][ids]).backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.2, error_if_nonfinite=True)
            opt.step()
        schedule.step()
        net.eval()
        with torch.no_grad():
            r = evaluate(net(val['x']).sigmoid(), val['y'])
        log['history'].append([j, r['score']])
        print(j, 'validation error', r['score'])
        if r['score'] < best:
            best = r['score']
            log['best'] = j
            torch.save(net.state_dict(), args.out/'best.pt')
    net.load_state_dict(torch.load(args.out/'best.pt', weights_only=True))
    log.update(summaries(net, val, test))
    export(net, args.out, val, log['cost'])
    (args.out/'outcomes.json').write_text(json.dumps(log, allow_nan=False, indent=2)+'\n')
    print('Cost', log['cost'], 'test change', log['test']['selected']['delta'])


if __name__ == '__main__':
    main()
