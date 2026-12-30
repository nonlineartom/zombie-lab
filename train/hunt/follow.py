"""Predict the value of changing hand technique after an actual attempt.

Two applications of one pose encoder measure what changed since the arms
came up. The value head is shared across four matched continuations. The
second head only has to predict their differences within each encounter.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

if __package__:
    from .tandem import LABELS, PERSONAS, paired
    from .warm import initialize
else:
    from tandem import LABELS, PERSONAS, paired
    from warm import initialize

POSE, OWN, INPUTS = 36, 88, 104
ACTIONS = ['reflex', 'mixed', 'hold', 'bite']
REASONS = ['miss', 'blocked', 'strike', 'release']
META = ['index', 'tick', 'guard', 'move', 'role', 'partner', 'prior', 'reason', 'swap', 'rescore']
OUTCOMES = len(LABELS)
MARGINS = [0, .05, .10, .16, .24, .34, .46, .60, .80, 1.1, 1.5]
# Hit, early, damage, grip, bite, repeat, ally hit, both hit, chain,
# joint damage, lost balance and a fresh parry or shove.
UTILITY = [
    [1.35, .42, 2., .31, 2.1, 1.15, .55, 1.65, 1.2, 2.2, -2.1, -.18],
    [1.6, 2.8, 1.35, .3, .48, .82, .55, 1.6, 1.45, 1.8, -2.1, -.32],
    [1.1, .4, 1.25, 2.5, .6, .69, 1., 1.75, 1.75, 2.2, -2.2, -.22],
    [1.8, .48, 1.65, .61, .72, 1.98, .68, 1.65, 1.28, 2., -3.8, -.87],
]


class Follow(nn.Module):
    def __init__(self, memory=True, peer=True):
        super().__init__()
        self.pose = nn.Sequential(nn.Linear(POSE, 48), nn.Tanh(), nn.Linear(48, 32), nn.Tanh())
        self.near = nn.Sequential(nn.Linear(16, 16), nn.Tanh())
        self.head = nn.Sequential(nn.Linear(128, 80), nn.Tanh(), nn.Dropout(.09),
                                  nn.Linear(80, 48), nn.Tanh(), nn.Linear(48, 5*OUTCOMES))
        self.memory = memory
        self.peer = peer

    def forward(self, x):
        now = self.pose(x[:, :POSE])
        first = self.pose(x[:, POSE:2*POSE]) if self.memory else torch.zeros_like(now)
        # Even without memory the policy must know which technique it
        # would retain. It cannot inspect either contact or player history.
        signal = x[:, 72:OWN]
        if not self.memory:
            signal = F.pad(signal[:, :4], (0, 12))
        peer = self.near(x[:, OWN:]) if self.peer else torch.zeros_like(signal)
        z = torch.cat([now, first, now*first, signal, peer], 1)
        v, a = self.head(z).view(-1, 5, OUTCOMES).split([1, 4], dim=1)
        return v + centre(a)


def data(folder, debug):
    cfg = json.loads((folder/('setup.json' if debug else 'manifest.json')).read_text())
    assert cfg['meta'] == META and cfg['labels'] == LABELS and cfg['reasons'] == REASONS
    assert cfg['inputs'] == INPUTS and cfg['self'] == OWN and cfg['actions'] == ACTIONS
    assert cfg['width'] == len(META)+INPUTS+len(ACTIONS)*OUTCOMES
    parts = dict(train=[], validation=[], test=[])
    seen = set()
    for i, pair in enumerate(cfg['pairs']):
        if debug and i >= debug:
            break
        ids = tuple(sorted(pair['pair']))
        assert ids not in seen
        seen.add(ids)
        rows = np.fromfile(folder/f'pair-{i}.f32', '<f4').reshape(-1, cfg['width'])
        assert len(rows) and np.isfinite(rows).all() and (debug or len(rows) == cfg['counts'][i])
        index = rows[:, 0].astype(int)
        assert (np.diff(index) > 0).all() and index[0] >= 0 and index[-1] < cfg['n']
        assert np.array_equal(index % 2, rows[:, 2]) and np.array_equal(index // 12 % 2, rows[:, 8])
        assert np.array_equal(index // 2 % len(cfg['moves']), rows[:, 3])
        assert rows[:, 1].min() > 0 and rows[:, 1].max() < cfg['limit']
        split = pair['split'] if not debug else ('train' if i < debug-2 else 'validation' if i == debug-2 else 'test')
        parts[split].append((i, rows))
    if not debug:
        assert sum(len(rows) for part in parts.values() for _, rows in part) == cfg['records']

    def merge(part):
        t = torch.from_numpy(np.concatenate([rows for _, rows in part]))
        groups = np.repeat(np.arange(len(part)), [len(rows) for _, rows in part])
        x = t[:, len(META):len(META)+INPUTS].contiguous()
        y = t[:, len(META)+INPUTS:].reshape(-1, 4, OUTCOMES).contiguous()
        cols = {k: t[:, j].long() for j, k in enumerate(META)}
        assert x.abs().max() <= 1.0001 and y.min() >= 0 and y.max() <= 1
        assert (y[:, :, 8] <= y[:, :, 7]).all()
        assert ((y[:, :, 6]*y[:, :, 0]) == y[:, :, 7]).all()
        assert torch.equal(cols['role'], x[:, 32:36].argmax(1))
        assert torch.equal(x[:, 32:36], x[:, 68:72])
        assert torch.equal(cols['prior'], x[:, 72:76].argmax(1))
        assert ((cols['reason'] == 0) == (x[:, 77:82].sum(1) == 0)).all()
        assert ((cols['reason'] == 1) == (x[:, 80:82].sum(1) > 0)).all()
        return dict(x=x, y=y, group=groups, pairs=[i for i, _ in part], **cols)

    return cfg, {k: merge(part) for k, part in parts.items()}


def centre(t):
    return t-t.mean(1, keepdim=True)


def values(d, p):
    return (p*torch.tensor(UTILITY)[d['role']][:, None, :]).sum(-1)


def loss(logits, y, roles):
    p = logits.sigmoid()
    changes = centre(p-y)
    ranking = centre(values({'role': roles}, p-y))
    return F.binary_cross_entropy_with_logits(logits, y)+1.12*changes.square().mean()+.022*ranking.square().mean()


def assess(d, p):
    error = p-d['y']
    raw = error.square().mean((0, 1))
    change = centre(error).square().mean((0, 1))
    ranking = centre(values(d, error)).square().mean()
    return dict(score=float(.2*raw.mean()+change.mean()+.022*ranking),
                within=dict(zip(LABELS, change.tolist())), brier=dict(zip(LABELS, raw.tolist())),
                ranking=float(ranking))


def choose(d, p, margin):
    if margin is None:
        return d['prior']
    v = values(d, p)
    v[torch.arange(len(p)), d['prior']] += margin
    return v.argmax(1)


def outcomes(d, actions, detail=False):
    y = d['y']
    v = torch.cat([y, values(d, y).unsqueeze(-1)], 2)
    ids = torch.arange(len(y))
    chosen = v[ids, actions]
    delta = chosen-v[ids, d['prior']]
    labels = LABELS+['value']

    def group(mask):
        avg = lambda a: dict(zip(labels, a[mask].mean(0).tolist()))
        return dict(n=int(mask.sum()), mean=avg(chosen), delta=avg(delta),
                    changed=float((actions[mask] != d['prior'][mask]).float().mean()),
                    counts=torch.bincount(actions[mask], minlength=4).tolist())

    record = group(torch.ones(len(y), dtype=torch.bool))
    if detail:
        record['interval'] = paired(delta, d['group'])
        subsets = {r: d['role'] == j for j, r in enumerate(PERSONAS)}
        subsets.update({r: d['reason'] == j for j, r in enumerate(REASONS)})
        subsets.update(defended=d['guard'] == 1, open=d['guard'] == 0,
                       leading=d['swap'] == 1, trailing=d['swap'] == 0,
                       nearby=d['x'][:, OWN] == 1, alone=d['x'][:, OWN] == 0)
        record['subsets'] = {k: group(b) for k, b in subsets.items() if b.any()}
        record['switches'] = torch.bincount(4*d['prior']+actions, minlength=16).view(4, 4).tolist()
    return record


def accept(t):
    a = t['delta']
    return (.05 <= t['changed'] <= .85 and a['value'] > .035 and a['hit'] >= -.002 and
            a['team'] > 0 and a['both'] >= -.002 and a['chain'] >= -.002 and
            a['fall'] <= .004 and a['damage'] > 0 and a['peer'] >= -.005)


@torch.no_grad()
def summarize(net, sets):
    net.eval()
    val = sets['validation']
    scores = net(val['x']).sigmoid()
    candidates = []
    for cost in [None, *MARGINS]:
        result = outcomes(val, choose(val, scores, cost))
        result.update(margin=cost, eligible=cost is None or accept(result))
        candidates.append(result)
    cost = max((c for c in candidates if c['eligible']), key=lambda r: r['mean']['value'])['margin']
    summary = dict(utility=UTILITY, candidates=candidates, margin=cost)
    for split in ['validation', 'test']:
        d = sets[split]
        p = net(d['x']).sigmoid()
        summary[split] = dict(assess(d, p), pairs=d['pairs'], n=len(p),
                              keep=outcomes(d, d['prior']), rescore=outcomes(d, d['rescore'], True),
                              selected=outcomes(d, choose(d, p, cost), True),
                              free=outcomes(d, choose(d, p, 0), True),
                              oracle=outcomes(d, choose(d, d['y'], 0)))
    return summary


@torch.no_grad()
def export(net, out, val, report):
    def save(name, value):
        (out/(name+'.json')).write_text(json.dumps(value, allow_nan=False, separators=(',', ':'))+'\n')
    save('outcomes', report)
    w = nn.utils.parameters_to_vector(net.parameters())
    margin = report['margin']
    save('weights', dict(name='follow', weights=w.tolist(), memory=net.memory, peer=net.peer,
                         utility=UTILITY, margin=margin))
    ids = torch.linspace(0, len(val['x'])-1, 32).long()
    x = val['x'][ids]
    p = net(x).sigmoid()
    d = {k: val[k][ids] for k in ('prior', 'role')}
    save('follow', dict(x=x.tolist(), y=p.tolist(), choices=choose(d, p, margin).tolist(),
                        free=choose(d, p, 0).tolist()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--threads', type=int, default=3)
    parser.add_argument('--epochs', type=int, default=58)
    parser.add_argument('--init')
    parser.add_argument('--debug', type=int)
    controls = parser.add_mutually_exclusive_group()
    controls.add_argument('--no-memory', action='store_true')
    controls.add_argument('--no-peers', action='store_true')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(180373)
    torch.set_num_threads(args.threads)
    cfg, sets = data(args.folder, args.debug)
    train, val = sets['train'], sets['validation']
    net = Follow(not args.no_memory, not args.no_peers)
    initialize(net, 'follow', args.init)
    opt = torch.optim.AdamW(net.parameters(), lr=.0033, weight_decay=.009)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=.00012)
    log = dict(config=cfg, peer=net.peer, memory=net.memory, debug=args.debug,
               train=dict(n=len(train['x']), pairs=train['pairs']), history=[])
    best = float('inf')
    for epoch in range(1, args.epochs+1):
        net.train()
        for ids in torch.randperm(len(train['x'])).split(448):
            opt.zero_grad()
            loss(net(train['x'][ids]), train['y'][ids], train['role'][ids]).backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.2, error_if_nonfinite=True)
            opt.step()
        schedule.step()
        net.eval()
        with torch.no_grad():
            error = assess(val, net(val['x']).sigmoid())['score']
        log['history'].append([epoch, error])
        print(epoch, 'validation', error)
        if error < best:
            best = error
            log['best'] = epoch
            torch.save(net.state_dict(), args.out/'best.pt')
    net.load_state_dict(torch.load(args.out/'best.pt', weights_only=True))
    log.update(summarize(net, sets))
    export(net, args.out, val, log)
    print('margin', log['margin'], 'held-out change', log['test']['selected']['delta'])


if __name__ == '__main__':
    main()
