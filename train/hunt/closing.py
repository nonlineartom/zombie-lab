"""Predict two seconds of pursuit following each of four one-second choices.

All decisions from a given chase share a split, including overlapping
outcomes. The observed action is random. The encoder receives neither the
action, the rig index, the player commands nor the final world state.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

INPUTS = 64
ACTIONS = ['hold', 'press', 'short', 'wide']
LABELS = ['body', 'action', 'early', 'advance', 'close', 'ready', 'stumble', 'fall', 'hit', 'hp', 'assist']
WIDTH = INPUTS + len(LABELS)
OUTPUTS = len(LABELS) - 2
STAGES = ['fit', 'validation', 'test']
HIDDEN = (64, 40)


def load(root, count, actions=ACTIONS):
    config = json.loads((root / 'setup.json').read_text())
    assert config['labels'] == LABELS and config['width'] == WIDTH
    assert config['closingChoices'] == actions and config['closingInputs'] == INPUTS
    assert config['ticks'] == 50 and config['horizon'] == 100
    jobs = config['tasks'][:count]
    assert len(set(t['seed'] for t in jobs)) == len(jobs)
    if count is not None and len(jobs) != count:
        raise ValueError('Not enough starts')
    if len(jobs) < 12:
        raise ValueError('Need at least twelve starts')
    # Commit the split before loading the choices. A partial run can be
    # used for development without opening the final evaluation chases.
    perm = np.random.default_rng(510331).permutation(len(config['tasks']))
    split = np.empty(len(perm), dtype=int)
    split[perm] = np.arange(len(perm)) % 8
    split = np.maximum(split - 5, 0)
    rows = [[] for _ in STAGES]
    groups = [[] for _ in STAGES]
    n = [0, 0, 0]
    for i, job in enumerate(jobs):
        assert job['index'] == i
        group = split[i]
        if count and group == 2:
            continue
        data = np.fromfile(root / f'chase-{i:05}.f32', dtype='<f4').reshape(-1, WIDTH)
        assert np.isfinite(data).all() and (data[:, 0] == 1).all()
        choices = data[:, INPUTS:INPUTS+2]
        assert (choices == choices.astype(int)).all() and (choices >= 0).all()
        assert (choices[:, 0] < 26).all() and (choices[:, 1] < len(actions)).all()
        assert ((data[:, 68:73] >= 0) & (data[:, 68:73] <= 1)).all()
        assert ((data[:, 73] >= 0) & (data[:, 73] <= 100)).all()
        assert ((data[:, 74] == 0) | (data[:, 74] == 1)).all()
        rows[group].append(data)
        groups[group].append(np.full(len(data), i, dtype=int))
        n[group] += 1
    if not n[0] or not n[1] or not any(len(x) for x in rows[0]) or not any(len(x) for x in rows[1]):
        raise ValueError('No training or validation split. Use a larger sample.')
    result = {}
    for k, name in enumerate(STAGES):
        if not n[k]:
            continue
        data = torch.from_numpy(np.concatenate(rows[k]))
        x, action, y = data[:, :INPUTS].contiguous(), data[:, INPUTS+1].long(), data[:, INPUTS+2:].contiguous()
        assert torch.equal(y[:, 6], (y[:, 7] > 0).float())
        assert (y[:, 4] <= y[:, 5]).all()
        # Two continuous displacements in metres. The next seven heads
        # predict events, the fraction of time close or capped HP / 20.
        y[:, 7].clamp_(0, 20).div_(20)
        result[name] = (x, action, y, np.concatenate(groups[k]), n[k])
    return result


class Closing(nn.Module):
    """A baseline response, one stride contrast and two steering contrasts."""
    def __init__(self, x):
        super().__init__()
        self.register_buffer('center', x.mean(0))
        self.register_buffer('scale', 1 / x.std(0, unbiased=False).clamp_min(.09))
        self.layers = nn.Sequential(
            nn.Linear(INPUTS, HIDDEN[0]), nn.SiLU(),
            nn.Linear(HIDDEN[0], HIDDEN[1]), nn.SiLU(),
            nn.Linear(HIDDEN[1], 4 * OUTPUTS))
        with torch.no_grad():
            self.layers[-1].weight.mul_(.35)
            self.layers[-1].bias.zero_()
            self.layers[-1].bias[:OUTPUTS] = torch.tensor([.5, .9, -1.9, -2., -3.5, -2.7, -3.8, -4.5, -2.7])

    def forward(self, x):
        code = ((x - self.center) * self.scale).clamp(-5, 5)
        base, push, curve, direction = self.layers(code).view(-1, 4, OUTPUTS).unbind(1)
        # Keep estimates close for routes issuing near-identical commands.
        gain = x[:, 51:52]
        turn = gain * (.32 + .68 * (3 * x[:, 20:21].abs()).clamp_max(1))
        speed = base + gain * push
        return torch.stack((base, speed, speed + turn * (curve - direction),
                            speed + turn * (curve + direction)), 1)

    def export(self):
        arrays = [self.center, self.scale, *self.layers.parameters()]
        return torch.cat([v.detach().flatten() for v in arrays]).tolist()


def observed(r, action):
    return r[torch.arange(len(r)), action]


def loss(raw, y):
    early, late = (raw[:, :2] - y[:, :2]).square().unbind(1)
    ce = F.binary_cross_entropy_with_logits(raw[:, 2:], y[:, 2:], reduction='none')
    # Include continuous outcomes in the representation even where
    # contact is rare. Each event logit uses both classes at natural rates.
    return (.95 * early + .43 * late + ce @ raw.new_tensor([.55, .9, 1.2, 1.4, 1.4, .5, .54])).mean()


def decode(raw):
    return torch.cat([raw[..., :2], raw[..., 2:].sigmoid()], -1)


@torch.no_grad()
def predictions(model, batch):
    x, action, y, _, _ = batch
    r = torch.cat([model(z) for z in x.split(4096)])
    return float(loss(observed(r, action), y)), decode(r)


def save(path, obj):
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(json.dumps(obj, separators=(',', ':'), allow_nan=False) + '\n')
    temp.replace(path)


def restore(model, path):
    if path.suffix == '.json':
        weights = torch.tensor(json.loads(path.read_text())['weights'], dtype=torch.float32)
        assert weights.ndim == 1 and torch.isfinite(weights).all()
        j = 0
        with torch.no_grad():
            for target in [model.center, model.scale, *model.layers.parameters()]:
                k = j + target.numel()
                target.copy_(weights[j:k].view_as(target))
                j = k
        assert j == len(weights)
    else:
        source = torch.load(path, weights_only=True, map_location='cpu')
        model.load_state_dict(source['state'])


def fit(args, parts, model=None):
    x, action, y, _, _ = parts['fit']
    if model is None:
        model = Closing(x)
    if args.init:
        restore(model, args.init)
    opt = torch.optim.AdamW(model.parameters(), lr=args.rate, weight_decay=.014)
    generator = torch.Generator().manual_seed(args.seed)
    steps = (len(x) + args.batch - 1) // args.batch
    schedule = torch.optim.lr_scheduler.OneCycleLR(opt, args.rate, args.epochs * steps,
                                                   pct_start=.16, div_factor=5., final_div_factor=6.)
    best = float('inf')
    trace = []
    out = args.out / 'best.pt'
    for epoch in range(1, args.epochs+1):
        total = 0.
        for ids in torch.randperm(len(x), generator=generator).split(args.batch):
            opt.zero_grad(set_to_none=True)
            obj = loss(observed(model(x[ids]), action[ids]), y[ids])
            obj.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 3.)
            opt.step()
            schedule.step()
            total += float(obj.detach()) * len(ids)
        validation, _ = predictions(model, parts['validation'])
        trace.append(dict(epoch=epoch, train=total/len(x), validation=validation))
        if validation < best:
            best = validation
            temp = out.with_suffix('.tmp')
            torch.save({'state': model.state_dict(), 'epoch': epoch}, temp)
            temp.replace(out)
        if epoch % 4 == 0 or epoch in (1, args.epochs):
            print(json.dumps(trace[-1]), flush=True)
    saved = torch.load(out, weights_only=True, map_location='cpu')
    model.load_state_dict(saved['state'])
    return model, trace, saved['epoch']

def rank_auc(values, actual):
    """Probability that a positive example outranks a negative, splitting ties."""
    values = values.detach().numpy()
    actual = actual.numpy().astype(bool)
    hits = int(actual.sum())
    if not 0 < hits < len(actual):
        return None
    _, order, counts = np.unique(values, return_inverse=True, return_counts=True)
    ranks = counts.cumsum() - (counts-1)/2
    return float((ranks[order[actual]].sum() - hits*(hits+1)/2) / (hits*(len(actual)-hits)))


def comparison(x, y):
    # The first range and velocity channels are clipped at the same limits
    # as the network inputs. Distance and motion are in the pursuer's frame.
    d = 3 + 4*x[:, 1]
    u = x[:, 2]/.45 - x[:, 4]/.7
    v = x[:, 3]/.45 - x[:, 5]/.7
    t = (-d*u/(u*u+v*v).clamp_min(1e-9)).clamp(0, 2)
    future = torch.hypot(d+u*t, v*t)
    return {
        'hitByRange': rank_auc(-d, y[:, 6]),
        'hitByMotion': rank_auc(-future, y[:, 6]),
        'fallByPreviousRisk': rank_auc(x[:, 48], y[:, 5]),
    }


def quality(p, y):
    rmse = (p-y).square().mean(0).sqrt()
    obs = {}
    for j, key in enumerate(LABELS[2:]):
        data = dict(mean=float(y[:, j].mean()), forecast=float(p[:, j].mean()), rmse=float(rmse[j]))
        if key in ['ready', 'stumble', 'fall', 'hit', 'assist']:
            auc = rank_auc(p[:, j], y[:, j])
            if auc is not None:
                data['auc'] = auc
        obs[key] = data
    return obs


def summarize(model, batch, actions=ACTIONS):
    x, action, y, groups, n = batch
    objective, pred = predictions(model, batch)
    forecast = observed(pred, action)
    out = dict(chases=n, active=int(len(np.unique(groups))), windows=len(y), loss=objective,
               quality=quality(forecast, y), controls=comparison(x, y), choices={})
    for i, route in enumerate(actions):
        z = y[action == i]
        if len(z):
            out['choices'][route] = dict(n=len(z), outcomes=dict(zip(LABELS[2:], z.mean(0).tolist())))
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('data', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--init', type=Path)
    parser.add_argument('--verify', action='store_true', help='Recompute metrics from the exported model and raw data without writing.')
    parser.add_argument('--count', type=int, help='Development prefix. Omits the evaluation split.')
    parser.add_argument('--threads', type=int, default=3)
    parser.add_argument('--seed', type=int, default=850427)
    parser.add_argument('--rate', type=float, default=.003)
    parser.add_argument('--epochs', type=int, default=40)
    parser.add_argument('--batch', type=int, default=512)
    args = parser.parse_args()
    assert args.threads > 0 and args.epochs >= 4 and args.batch > 0
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    parts = load(args.data, args.count)
    if args.verify:
        report = json.loads((args.out/'report.json').read_text())
        assert set(parts) == set(STAGES).intersection(report)
        model = Closing(parts['fit'][0])
        restore(model, args.out/'model.json')
        for name, data in parts.items():
            metrics = summarize(model, data)
            assert metrics == report[name], f'{name} report differs'
            print(name, metrics['windows'], 'decisions verified')
        return
    args.out.mkdir(parents=True, exist_ok=True)
    model, trace, best = fit(args, parts)
    summary = {k: summarize(model, data) for k, data in parts.items()}
    report = dict(development=args.count is not None, seed=args.seed, inputs=INPUTS, hidden=HIDDEN,
                  outputs=LABELS[2:], actions=ACTIONS, best=best, trace=trace, **summary)
    save(args.out / 'report.json', report)
    save(args.out / 'model.json', dict(weights=model.export()))
    x = parts['validation'][0]
    rows = x[torch.linspace(0, len(x)-1, steps=min(24, len(x))).long()]
    with torch.no_grad():
        target = decode(model(rows))
    save(args.out / 'parity.json', {'x': rows.tolist(), 'expected': target.flatten(1).tolist()})
    print('Chosen epoch', best, 'weights', len(model.export()), flush=True)
    for key, result in summary.items():
        print(key, result['chases'], result['windows'],
              {k: round(d['auc'], 4) for k, d in result['quality'].items() if 'auc' in d}, flush=True)


if __name__ == '__main__':
    main()
