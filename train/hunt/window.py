"""Learn the effect of accepting, softening or skipping the local rush.

The data comes from independent random assignments within real 26-body
chases. Predict all three responses. Back-propagate through the one the
body actually took. Keep the held-out decisions grouped by whole layout.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

WIDTH, BODIES, ACTIONS = 58, 26, 3
LABELS = ['body', 'action', 'fall', 'down', 'rush', 'linked', 'advance', 'reach', 'touch']
HEADS = ['fall', 'down', 'rush', 'linked', 'reach', 'touch', 'advance']
# A shared forecast plus two smaller offsets. The first offsets a normal
# stride against either rush. The other compares the two slowdown levels.
BASIS = torch.tensor([[1., -.70, 0.], [1., .35, -.30], [1., .35, .30]])


def read(folder, limit):
    cfg = json.loads((folder/('setup.json' if limit else 'manifest.json')).read_text())
    roster = json.loads((folder/'bodies.json').read_text())
    n = limit or cfg['n']
    assert n % 10 == 0 and 30 <= n <= cfg['n']
    assert cfg['windowSteps'] == 10 and cfg['windowInputs'] == WIDTH
    assert cfg['labels'] == LABELS and cfg['pulseChoices'] == [[0, 0], [1, .56], [1, 1]]
    assert len(set(roster)) == len(roster) == BODIES
    if not limit:
        assert n == 2400 and cfg['roster'] == roster
    splits = [[], [], []]
    for i in range(n):
        assert cfg['layouts'][i]['seed'] == cfg['firstTraining']+59*i
        x = np.fromfile(folder/f'trial-{i:04d}.f32', '<f4').reshape(-1, WIDTH+len(LABELS))
        if not x.size or not np.isfinite(x).all():
            raise ValueError(f'Invalid training record {i}')
        splits[0 if i < n*.8 else 1 if i < n*.9 else 2].append(x)
    data = [torch.from_numpy(np.concatenate(s)) for s in splits]
    if not limit:
        assert sum(map(len, data)) == cfg['records']
    for group in data:
        ids, actions, fall, down, rise, linked, _, reach, touch = group[:, WIDTH:].unbind(1)
        assert ids.min() >= 0 and ids.max() < BODIES and ids.equal(ids.round())
        assert actions.min() == 0 and actions.max() == 2 and actions.equal(actions.round())
        for flag in (fall, rise, linked, reach, touch):
            assert ((flag == 0) | (flag == 1)).all()
        assert (linked <= rise).all() and (down <= fall).all() and (down >= 0).all()
    return cfg, roster, data


class Window(nn.Module):
    def __init__(self, training):
        super().__init__()
        x = training[:, :WIDTH]
        self.register_buffer('center', x.mean(0))
        self.register_buffer('gain', x.std(0).clamp_min(.125).reciprocal())
        self.brain = nn.Sequential(
            nn.Linear(WIDTH+BODIES, 64), nn.Tanh(), nn.Dropout(.065),
            nn.Linear(64, 40), nn.Tanh(), nn.Linear(40, ACTIONS*len(HEADS)))

    def forward(self, x):
        state = ((x[:, :WIDTH]-self.center)*self.gain).clamp(-5, 5)
        # Body identity indexes the rig, independent of personality or seed.
        rig = F.one_hot(x[:, WIDTH].long(), BODIES).float()
        y = self.brain(torch.cat([state, rig], 1)).view(-1, ACTIONS, len(HEADS))
        return BASIS @ y


def target(batch):
    return batch[:, [WIDTH+j for j in [2, 3, 4, 5, 7, 8, 6]]]


def decode(logits):
    return torch.cat([logits[..., :-1].sigmoid(), logits[..., -1:]], -1)


def factual(all_outputs, batch):
    return all_outputs[torch.arange(len(batch)), batch[:, WIDTH+1].long()]


def loss(net, batch):
    outputs = factual(net(batch), batch)
    labels = target(batch)
    prob = F.binary_cross_entropy_with_logits(outputs[:, :6], labels[:, :6], reduction='none')
    advance = F.smooth_l1_loss(outputs[:, 6], labels[:, 6], beta=.35)
    return (prob.mean(0) * torch.tensor([2.2, .42, 1., 1.15, .65, .32])).sum() + .8*advance


def auc(pred, truth):
    # Tied scores receive half credit.
    p, y = pred.numpy(), truth.numpy().astype(bool)
    positives, negatives = y.sum(), (~y).sum()
    if not positives or not negatives:
        return None
    _, ranks, counts = np.unique(p, return_inverse=True, return_counts=True)
    mid = np.cumsum(counts) - .5*(counts-1)
    return float((mid[ranks[y]].sum()-positives*(positives+1)/2)/(positives*negatives))


@torch.no_grad()
def validate(net, batch):
    net.eval()
    v = factual(decode(net(batch)), batch)
    err = (target(batch)-v).square().mean(0)
    value = (err*torch.tensor([2., .35, .6, .9, .4, .2, .13])).sum()
    return [float(value), *err.tolist()]


@torch.no_grad()
def scores(net, batch, train):
    net.eval()
    y = target(batch)
    estimates = decode(net(batch))
    v = factual(estimates, batch)
    means = torch.stack([target(train[train[:, WIDTH+1] == a]).mean(0) for a in range(ACTIONS)])
    fixed = means[batch[:, WIDTH+1].long()]
    stats = {}
    for k, name in enumerate(HEADS):
        stats[name] = dict(actual=y[:, k].mean().item(), predicted=v[:, k].mean().item(),
                           mse=(v[:, k]-y[:, k]).square().mean().item(),
                           constant=(fixed[:, k]-y[:, k]).square().mean().item())
        if name not in ('down', 'advance'):
            stats[name]['auc'] = auc(v[:, k], y[:, k])
    observed = []
    for action in range(ACTIONS):
        subset = batch[:, WIDTH+1] == action
        observed.append(dict(n=int(subset.sum()), actual=y[subset].mean(0).tolist(),
                             predicted=v[subset].mean(0).tolist()))
    return dict(n=len(batch), scores=stats, observed=observed)


def write(path, value):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(value, separators=(',', ':'), allow_nan=False)+'\n')
    tmp.replace(path)


def restore(net, previous, roster, gates):
    """Recover the trained layers and their input transform before fitting."""
    if (previous['name'] != 'rush-window' or previous['roster'] != roster
            or previous['heads'] != HEADS or previous['gates'] != gates):
        raise ValueError('Initial rush network does not match the recorded bodies, heads or gates')
    center, gain, w = (torch.tensor(previous[k], dtype=torch.float32)
                       for k in ('center', 'gain', 'weights'))
    if (center.shape != net.center.shape or gain.shape != net.gain.shape
            or w.shape != (sum(v.numel() for v in net.parameters()),)
            or not all(torch.isfinite(v).all() for v in (center, gain, w))
            or not (gain > 0).all()):
        raise ValueError('Invalid initial rush weights or input scaling')
    net.center.copy_(center)
    net.gain.copy_(gain)
    nn.utils.vector_to_parameters(w, net.parameters())


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('data', type=Path)
    p.add_argument('out', type=Path)
    p.add_argument('--threads', type=int, default=3)
    p.add_argument('--epochs', type=int, default=32)
    p.add_argument('--limit', type=int, help='Development prefix only')
    p.add_argument('--init', type=Path, help='Warm start from an exported window model')
    args = p.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(437981)
    args.out.mkdir(parents=True, exist_ok=True)
    cfg, roster, (train, val, test) = read(args.data, args.limit)
    net = Window(train)
    if args.init:
        restore(net, json.loads(args.init.read_text()), roster, cfg['weights'])
    opt = torch.optim.AdamW(net.parameters(), lr=.004, weight_decay=.012)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=.00022)
    best, history = float('inf'), []
    n = args.limit or cfg['n']
    print(n, 'layouts', len(train), len(val), len(test), 'training, validation and held-out decisions')
    for epoch in range(args.epochs):
        net.train()
        for ids in torch.randperm(len(train)).split(1536):
            opt.zero_grad()
            loss(net, train[ids]).backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1., error_if_nonfinite=True)
            opt.step()
        schedule.step()
        values = validate(net, val)
        history.append(values)
        if values[0] < best:
            best, selected = values[0], epoch+1
            torch.save(net.state_dict(), args.out/'best.pt')
        print(epoch+1, 'validation', round(values[0], 6), 'fall Brier', round(values[1], 6), flush=True)
    net.load_state_dict(torch.load(args.out/'best.pt', weights_only=True))
    net.eval()
    info = dict(name='rush-window', heads=HEADS, roster=roster, layouts=n, limited=bool(args.limit),
                center=net.center.tolist(), gain=net.gain.tolist(), gates=cfg['weights'],
                weights=nn.utils.parameters_to_vector(net.parameters()).tolist())
    write(args.out/'model.json', info)
    report = dict(epochs=args.epochs, best=selected, history=history, heads=HEADS,
                  labels=cfg['labels'], first=cfg['firstTraining'], layouts=n, limited=bool(args.limit),
                  train=len(train), trainMeans=target(train).mean(0).tolist(),
                  validation=scores(net, val, train), test=scores(net, test, train))
    write(args.out/'scores.json', report)
    with torch.no_grad():
        sample = val[::max(1, len(val)//32)][:32]
        ref = dict(x=sample[:, :WIDTH+1].tolist(), y=decode(net(sample)).tolist())
        write(args.out/'reference.json', ref)
    print('Best validation epoch', selected, 'held-out fall scores', report['test']['scores']['fall'])


if __name__ == '__main__':
    main()
