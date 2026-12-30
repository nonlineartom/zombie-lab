"""Value all 24 role assignments using the same four spawn observations.

The network never receives an outcome from the current encounter. A
separate branch for interactions sees the embeddings in persona order.
All 24 counterfactuals stay together throughout fitting and evaluation.
"""
import argparse
import itertools
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

INPUTS, PERSONAL, PLAYERS = 28, 20, 4
DEALS = list(map(list, itertools.permutations(range(PLAYERS))))
TARGETS = ['hit', 'two', 'chain', 'attackers', 'damage', 'early', 'grip', 'bite',
           'pincer', 'upright', 'fall', 'threat', 'aggressive', 'fast', 'boisterous', 'clever']
OUTPUTS = len(TARGETS)
UTILITY = [1.5, 1.5, 1.55, 1., 2.3, .8, .32, .28, 1.15, 2.1, -1.5, .65, .08, .08, .08, .08]
SCALES = [0., .25, .45, .65, .85, 1.1, 1.4, 1.8, 2.2]
# Assignments are indexed by body. Canonical features are indexed by role.
ORDER = torch.tensor(DEALS).argsort(1)
PAIRS = list(itertools.combinations(range(PLAYERS), 2))


class Formation(nn.Module):
    def __init__(self, independent=False):
        super().__init__()
        self.encoder = nn.Sequential(nn.Linear(INPUTS, 32), nn.Tanh(), nn.Linear(32, 16), nn.Tanh())
        self.add = nn.Linear(16, OUTPUTS*PLAYERS)
        self.joint = nn.Sequential(nn.Linear(160, 48), nn.Tanh(), nn.Dropout(.08), nn.Linear(48, 32),
                                   nn.Tanh(), nn.Linear(32, OUTPUTS))
        self.independent = independent

    def forward(self, x):
        embed = self.encoder(x)
        bids = self.add(embed).reshape(-1, PLAYERS, PLAYERS, OUTPUTS)
        # [layout, assignment, role, feature]
        scores = bids[:, ORDER, torch.arange(PLAYERS)].sum(2)
        if self.independent:
            return scores
        ordered = embed[:, ORDER]
        items = ordered.unbind(2)
        products = [items[j]*items[k] for j, k in PAIRS]
        return scores + self.joint(torch.cat([ordered.flatten(2), *products], 2))


def data(folder, no_geometry):
    setup = json.loads((folder/'manifest.json').read_text())
    assert setup['deals'] == DEALS and setup['targets'] == TARGETS
    assert setup['inputs'] == INPUTS and setup['width'] == 4+4*INPUTS+24*OUTPUTS
    assert setup['meta'] == ['seedOffset', 'team', 'guard', 'route']
    all_rows = {k: [] for k in setup['plan']}
    index = 0
    for f in setup['files']:
        a = np.fromfile(folder/f['name'], '<f4').reshape(-1, setup['width'])
        assert len(a) == f['size'] and np.isfinite(a).all()
        assert np.array_equal(a[:, 0], np.arange(index, index+len(a)))
        index += len(a)
        all_rows[f['split']].append(a)
    assert index == setup['count']
    sets = {}
    for k, pieces in all_rows.items():
        a = torch.from_numpy(np.concatenate(pieces))
        assert len(a) == setup['plan'][k]
        x = a[:, 4:4+4*INPUTS].reshape(-1, PLAYERS, INPUTS).contiguous()
        y = a[:, 4+4*INPUTS:].reshape(-1, 24, OUTPUTS).contiguous()
        assert x.abs().max() <= 1.00001 and y.min() >= 0 and y.max() <= 1
        assert torch.equal(y[:, :, -4:].sum(-1), y[:, :, 3]*4)
        assert (y[:, :, 2] <= y[:, :, 1]).all() and (y[:, :, 1] <= y[:, :, 0]).all()
        assert ((a[:, 1] == 2) == (k == 'giant')).all()
        if no_geometry:
            x[:, :, 20:26] = 0
            x[:, :, 27] = 0
        sets[k] = (x, y, a[:, 1:4].long())
    setup.pop('files')
    return setup, sets


def value(y):
    return (y*torch.tensor(UTILITY)).sum(2)


def centred(y):
    return y-y.mean(1, keepdim=True)


def loss(logits, y):
    p = logits.sigmoid()
    # Body order is arbitrary. Compare choices *within* each start so
    # learning that one route is harder cannot substitute for ranking.
    diff = centred(p-y).square().mean()
    relative = centred(value(p)-value(y)).square().mean()
    return F.binary_cross_entropy_with_logits(logits, y)+.85*diff+.016*relative


def probabilities(v, scale):
    z = centred(v)
    z = z/z.square().mean(1, keepdim=True).sqrt().clamp(min=.10)
    a = torch.softmax(scale*z, 1)
    # Every valid draw keeps at least 1/120 probability. Even the strongest
    # draw cannot exceed 16%. The limits apply per layout, before sampling.
    w = ((.16-1/24)/(a.amax(1, keepdim=True)-1/24).clamp(min=.00001)).clamp(max=.8)
    return 1/24+w*(a-1/24)


def assess(pred, y):
    p = pred.sigmoid()
    raw = (p-y).square().mean((0, 1))
    diff = centred(p-y).square().mean((0, 1))
    relative = centred(value(p)-value(y)).square().mean()
    return dict(score=float(diff.mean()+.01*relative+.12*raw.mean()),
                brier=dict(zip(TARGETS, raw.tolist())), centred=dict(zip(TARGETS, diff.tolist())),
                utilityError=float(relative))


def stats(p, y, m=None):
    y = torch.cat([y, value(y).unsqueeze(-1)], dim=2)
    one = (y*p.unsqueeze(-1)).sum(1)
    base = y.mean(1)
    keys = TARGETS+['value']
    avg = lambda u: dict(zip(keys, u.mean(0).tolist()))
    delta = one-base
    n = len(p)
    assert (p >= 1/120-1e-6).all() and (p <= .160001).all()
    assert (p.sum(1)-1).abs().max() < 1e-5
    eff = (-p.log()*p).sum(1).exp()
    out = dict(n=n, effective=float(eff.mean()), minimumEffective=float(eff.min()),
               peak=float(p.max()), mean=avg(one), delta=avg(delta))
    if m is not None:
        rng = np.random.default_rng(718832)
        draws = rng.integers(0, n, (2000, n))
        diffs = delta.numpy().astype('float64')
        samples = diffs[draws].mean(1)
        lo, hi = np.quantile(samples, [.025, .975], axis=0)
        out['interval'] = {k: dict(lo=float(lo[i]), hi=float(hi[i])) for i, k in enumerate(keys)}
        out['uniform'] = avg(base)
        out['subsets'] = {}
        for key, f in [('defended', m[:, 1] == 1), ('open', m[:, 1] == 0),
                       ('pilot', (m[:, 2] % 2 == 1) | (m[:, 2] == 0)),
                       ('commands', (m[:, 2] % 2 == 0) & (m[:, 2] > 0)),
                       ('stalker', m[:, 0] == 0), ('farmer', m[:, 0] == 1)]:
            if f.any():
                out['subsets'][key] = dict(n=int(f.sum()), mean=avg(one[f]), delta=avg(delta[f]))
    return out


def eligible(s):
    d = s['delta']
    return (s['effective'] >= 15 and d['hit'] >= -.002 and d['two'] > 0 and d['value'] > 0
            and d['damage'] >= -.001 and d['fall'] <= .009 and d['upright'] >= -.006
            and d['chain'] >= -.0005)


@torch.no_grad()
def summary(net, sets):
    net.eval()
    x, y, _ = sets['validation']
    v = value(net(x).sigmoid())
    candidates = []
    for scale in SCALES:
        row = stats(probabilities(v, scale), y)
        row.update(scale=scale, eligible=(scale == 0 or eligible(row)))
        candidates.append(row)
    scale = max((r for r in candidates if r['eligible']), key=lambda r: r['mean']['value'])['scale']
    out = dict(utility=UTILITY, scale=scale, candidates=candidates)
    for split in ['validation', 'test', 'giant']:
        x, y, m = sets[split]
        logits = net(x)
        props = probabilities(value(logits.sigmoid()), scale)
        out[split] = dict(assess(logits, y), selected=stats(props, y, m))
    return out


@torch.no_grad()
def export(net, folder, log, x):
    def write(n, data):
        (folder/(n+'.json')).write_text(json.dumps(data, allow_nan=False, separators=(',', ':'))+'\n')
    write('outcomes', log)
    write('weights', dict(name='formation', weights=nn.utils.parameters_to_vector(net.parameters()).tolist(),
                          scale=log['scale'], utility=UTILITY, independent=net.independent,
                          geometry=log['geometry']))
    x = x[torch.linspace(0, len(x)-1, min(len(x), 12)).long()]
    y = net(x).sigmoid()
    write('formation', dict(x=x.flatten(1).tolist(), y=y.tolist(),
                            probabilities=probabilities(value(y), log['scale']).tolist()))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('folder', type=Path)
    p.add_argument('out', type=Path)
    p.add_argument('--threads', type=int, default=3)
    p.add_argument('--epochs', type=int, default=84)
    p.add_argument('--no-geometry', action='store_true')
    p.add_argument('--independent', action='store_true')
    p.add_argument('--init')
    args = p.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(1948733)
    args.out.mkdir(parents=True, exist_ok=True)
    setup, sets = data(args.folder, args.no_geometry)
    net = Formation(args.independent)
    if __package__:
        from .warm import initialize
    else:
        from warm import initialize
    initialize(net, 'formation', args.init)
    log = dict(config=setup, independent=args.independent, geometry=not args.no_geometry, history=[])
    opt = torch.optim.AdamW(net.parameters(), lr=.004, weight_decay=.012)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=.00017)
    best = float('inf')
    tx, ty, _ = sets['train']
    vx, vy, _ = sets['validation']
    for epoch in range(1, args.epochs+1):
        net.train()
        for ids in torch.randperm(len(tx)).split(48):
            opt.zero_grad()
            loss(net(tx[ids]), ty[ids]).backward()
            nn.utils.clip_grad_norm_(net.parameters(), .8, error_if_nonfinite=True)
            opt.step()
        schedule.step()
        net.eval()
        with torch.no_grad():
            err = assess(net(vx), vy)['score']
        print('epoch', epoch, 'validation error', err)
        log['history'].append([epoch, err])
        if err < best:
            best = err
            log['best'] = epoch
            torch.save(net.state_dict(), args.out/'best.pt')
    net.load_state_dict(torch.load(args.out/'best.pt', weights_only=True))
    log.update(summary(net, sets))
    export(net, args.out, log, vx)
    print('Selected scale', log['scale'], 'held-out change', log['test']['selected']['delta'])


if __name__ == '__main__':
    main()
