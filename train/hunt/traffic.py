"""Estimate the consequences of a stride in a dense, physical pack.

Each sample contains one randomly assigned action and the result of that
choice. Pairwise messages are shared across neighbours. Pooling by sum and
maximum makes the network independent of the order of the four neighbours.
Evaluation holds out complete chases, including all overlapping outcomes.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

SELF, PEERS, WIDTH = 44, 4, 10
INPUTS = SELF + PEERS*WIDTH
ROUTES = [[1, 0], [.63, 0], [1.22, 0], [.97, -.33], [.97, .33], [.68, -.38], [.68, .38]]
FLIP = torch.tensor([0, 1, 2, 4, 3, 6, 5])
LABELS = ['action', 'fall', 'low', 'advance', 'side', 'reach', 'late', 'touch']
CHANNELS = ['loss', 'duration', 'reach', 'advance', 'side']


def action_basis(speed, turn):
    # An identical observation is used for every action. Share data across
    # both braking turns and the straight brake, including speed curvature.
    u, v = (speed-1)/.37, turn/.38
    return [1., .43*u, .30*v, .24*abs(v), .28*u*u, .16*u*v]


BASIS = torch.tensor([action_basis(*t) for t in ROUTES])


class Traffic(nn.Module):
    def __init__(self):
        super().__init__()
        self.message = nn.Sequential(nn.Linear(WIDTH, 16), nn.Tanh(), nn.Linear(16, 12), nn.Tanh())
        self.head = nn.Sequential(nn.Linear(SELF+24, 64), nn.Tanh(), nn.Dropout(.065),
                                  nn.Linear(64, 40), nn.Tanh(), nn.Linear(40, 6*5))

    def forward(self, x):
        peers = x[:, SELF:INPUTS].reshape(-1, PEERS, WIDTH)
        y = self.message(peers)*peers[:, :, :1]
        return self.head(torch.cat([x[:, :SELF], .5*y.sum(1), y.amax(1).clamp_min(0)], 1)).view(-1, 6, 5)


def read(folder, limit):
    path = folder/('setup.json' if limit else 'manifest.json')
    cfg = json.loads(path.read_text())
    n = limit or cfg['n']
    if (cfg['inputs'] != INPUTS or cfg['routes'] != ROUTES or cfg['labels'] != LABELS
            or cfg['width'] != INPUTS+len(LABELS) or cfg['period'] != 40 or cfg['extra'] != 20
            or n % 10 or n > cfg['n']):
        raise ValueError('Unrecognised traffic rollout configuration')
    groups = [[], [], []]
    rng = np.random.default_rng(818197)
    order = rng.permutation(n)
    for r, j in enumerate(order):
        a = np.fromfile(folder/f'chase-{j:05d}.f32', '<f4').reshape(-1, cfg['width'])
        if not len(a) or not np.isfinite(a).all():
            raise ValueError(f'Empty or invalid traffic recording {j}')
        groups[min(2, 10*r//n)].append((int(j), a))
    if not limit:
        assert sum(len(a) for g in groups for _, a in g) == cfg['records']

    def pack(g):
        x = torch.from_numpy(np.concatenate([a for _, a in g]))
        tags = torch.repeat_interleave(torch.tensor([j for j, _ in g]), torch.tensor([len(a) for _, a in g]))
        assert x.shape[0] == tags.shape[0]
        assert x[:, INPUTS].min() == 0 and x[:, INPUTS].max() == len(ROUTES)-1
        return x, tags

    test, val, train = map(pack, groups)
    return cfg, train, val, test


def mirror(x):
    y = x.clone()
    y[:, [3, 5, 7, 9, 13, 15, 20, 23, INPUTS+4]] *= -1
    y[:, 16:18] = x[:, 16:18].flip(1)
    y[:, 25:32] = x[:, 25:32].flip(1)
    for i in range(SELF, INPUTS, WIDTH):
        y[:, [i+2, i+4]] *= -1
    y[:, INPUTS] = FLIP[x[:, INPUTS].long()].float()
    return y


def decode(y):
    return torch.cat([y[..., :3].sigmoid(), y[..., 3:]], -1)


def target(x):
    a, low, advance, side, reached, late = x[:, INPUTS+1:INPUTS+7].unbind(1)
    return torch.stack([torch.maximum(a, late), (2*low+late)/3, reached*(1-a), advance, side], 1)


def choose(logits, actions):
    return (BASIS[actions, :, None]*logits).sum(1)


def loss(net, x):
    logits = net(x)
    w = choose(logits, x[:, INPUTS].long())
    labels = target(x)
    ce = F.binary_cross_entropy_with_logits(w[:, :3], labels[:, :3], reduction='none')
    distance = F.smooth_l1_loss(w[:, 3:], labels[:, 3:], beta=.15)
    # Equal weight for positive and negative examples keeps risks calibrated.
    # Penalise extreme differences between the unobserved action outcomes.
    return (ce[:, 0].mean()*3.5 + ce[:, 1].mean()*1.8 + ce[:, 2].mean()
            + 1.6*distance + .0016*logits[:, 1:].square().mean())


def auc(p, y):
    # Ties receive half credit. y is binary.
    index = p.argsort()
    values = p[index]
    first = torch.searchsorted(values, values)
    last = torch.searchsorted(values, values, right=True)
    ranks = .5*(first+last-1)
    flags = y[index] > .5
    pos = int(flags.sum())
    neg = len(p)-pos
    if not pos or not neg:
        return None
    return (ranks[flags].double().sum().item()-pos*(pos-1)/2)/(pos*neg)


def evaluate(p, y):
    return dict(actual=y.mean().item(), predicted=p.mean().item(),
                brier=(p-y).square().mean().item(), auc=auc(p, y))


def report_policy(v, truth, action, tags, risk, margin):
    # Doubly robust estimate using known random-assignment propensity 1/7.
    # This is for one 800 ms intervention. Only independent closed-loop
    # trials can measure the effect of all actors applying a new policy.
    score = v[:, :, 3] + .19*v[:, :, 2] - risk*(v[:, :, 0]+.65*v[:, :, 1])
    score[:, 0] += margin
    choice = score.argmax(1)
    n = len(choice)
    idx = torch.arange(n)
    correction = len(ROUTES)*(truth-v[idx, action])
    def estimate(c):
        return v[idx, c]+(action == c)[:, None]*correction
    delta = estimate(choice)-estimate(torch.zeros_like(choice))
    runs, inv, counts = tags.unique(return_inverse=True, return_counts=True)
    total = torch.zeros(len(runs), delta.shape[1]).index_add_(0, inv, delta).numpy()
    sample = np.random.default_rng(564671).integers(len(runs), size=(1500, len(runs)))
    dist = total[sample].sum(1)/counts.numpy()[sample].sum(1)[:, None]
    interval = np.quantile(dist, [.025, .975], axis=0).T
    return dict(risk=risk, margin=margin, matched=int((choice == action).sum()),
                histogram=choice.bincount(minlength=len(ROUTES)).tolist(),
                meanDelta=dict(zip(CHANNELS, delta.mean(0).tolist())),
                interval=dict(zip(CHANNELS, interval.tolist())))


@torch.no_grad()
def scores(net, x, tags=None):
    net.eval()
    logits = torch.cat([net(v) for v in x.split(4096)])
    action = x[:, INPUTS].long()
    v = decode(choose(logits, action))
    y = target(x)
    result = dict(n=len(x), loss=evaluate(v[:, 0], y[:, 0]), reach=evaluate(v[:, 2], y[:, 2]),
                  duration=(v[:, 1]-y[:, 1]).square().mean().item(),
                  movement=(v[:, 3:]-y[:, 3:]).square().mean(0).sqrt().tolist())
    if tags is not None:
        result['chases'] = len(tags.unique())
        result['reference'] = evaluate(x[:, 32], y[:, 0])
        result['calibration'] = []
        for lo, hi in zip([0, .01, .03, .07, .14, .32], [.01, .03, .07, .14, .32, 1.01]):
            active = (v[:, 0] >= lo) & (v[:, 0] < hi)
            if active.any():
                result['calibration'].append(dict(lo=lo, n=int(active.sum()),
                                                   **evaluate(v[active, 0], y[active, 0])))
        all_routes = decode(BASIS @ logits)
        result['policies'] = [report_policy(all_routes, y, action, tags, r, margin)
                              for r, margin in [(2, .015), (6, .035), (12, .06), (18, .08)]]
        result['byRoute'] = []
        for j in range(len(ROUTES)):
            mask = action == j
            result['byRoute'].append(dict(n=int(mask.sum()), loss=evaluate(v[mask, 0], y[mask, 0]),
                                          truth=y[mask].mean(0).tolist(), model=v[mask].mean(0).tolist()))
    return result


@torch.no_grad()
def export(net, folder, valid):
    net.eval()
    w = nn.utils.parameters_to_vector(net.parameters()).tolist()
    cfg = dict(name='traffic', weights=w)
    (folder/'weights.json').write_text(json.dumps(cfg, allow_nan=False)+'\n')
    probe = valid[::max(1, len(valid)//24)][:24]
    result = decode(BASIS @ net(probe))
    fixture = dict(x=probe[:, :INPUTS].tolist(), y=result.tolist())
    (folder/'traffic.json').write_text(json.dumps(fixture, separators=(',', ':'), allow_nan=False)+'\n')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('folder', type=Path)
    p.add_argument('out', type=Path)
    p.add_argument('--limit', type=int, help='Use a prefix for a smoke test only')
    p.add_argument('--threads', type=int, default=3)
    p.add_argument('--epochs', type=int, default=30)
    p.add_argument('--no-peers', action='store_true')
    p.add_argument('--init', help='JSON weights recovered from the game')
    args = p.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(args.threads)
    torch.manual_seed(2349157)
    cfg, (train, _), (val, _), (test, tags) = read(args.folder, args.limit)
    net = Traffic()
    if __package__:
        from .warm import initialize
    else:
        from warm import initialize
    initialize(net, 'traffic', args.init)
    if args.no_peers:
        for x in (train, val, test):
            x[:, SELF:INPUTS] = 0
    opt = torch.optim.AdamW(net.parameters(), lr=.004, weight_decay=.005)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=.00024)
    log = dict(config=cfg, limit=args.limit, peerMessages=not args.no_peers, n=len(train), history=[])
    assert torch.equal(train[:1000], mirror(mirror(train[:1000])))
    best = float('inf')
    for epoch in range(args.epochs):
        net.train()
        for ids in torch.randperm(len(train)).split(1536):
            x = train[ids]
            if torch.rand(()).item() < .5:
                x = mirror(x)
            opt.zero_grad()
            loss(net, x).backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1., error_if_nonfinite=True)
            opt.step()
        schedule.step()
        r = scores(net, val)
        value = r['loss']['brier'] + .45*r['duration'] + .2*r['reach']['brier'] + .015*sum(r['movement'])
        log['history'].append([epoch+1, value, r['loss']['auc'], r['loss']['brier']])
        print(epoch+1, 'validation', round(value, 6), 'fall AUC', r['loss']['auc'])
        if value < best:
            best = value
            log.update(best=epoch+1, validation=r)
            torch.save(net.state_dict(), args.out/'best.pt')
    net.load_state_dict(torch.load(args.out/'best.pt', weights_only=True))
    log['test'] = scores(net, test, tags)
    export(net, args.out, val)
    (args.out/'outcomes.json').write_text(json.dumps(log, allow_nan=False, indent=2)+'\n')
    print('test loss', log['test']['loss'])


if __name__ == '__main__':
    main()
