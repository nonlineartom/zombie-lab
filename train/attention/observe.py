"""Train a local observer to anticipate turns from nearby body motion.

The label asks where this individual might have turned if it also heard the
sound. The actor observes no acoustic track. Validation uses new simulations.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn


class Observer(nn.Module):
    def __init__(self):
        super().__init__()
        self.edge = nn.Sequential(nn.Linear(6, 12), nn.Tanh(), nn.Linear(12, 8), nn.Tanh())
        self.read = nn.Sequential(nn.Linear(18, 24), nn.Tanh(), nn.Linear(24, 1), nn.Tanh())
        self.register_buffer('flip', torch.tensor([1., -1.] * 3))

    def branch(self, x, reflection):
        n = x[:, 1:2]
        valid = (torch.arange(12) < n).unsqueeze(2)
        edges = self.edge(x[:, 2:].reshape(-1, 12, 6) * reflection)
        total = (edges * valid).sum(1) / n.clamp_min(1)
        peak = edges.masked_fill(~valid, -1).amax(1)
        return self.read(torch.cat((x[:, :1], n / 12, total, peak), dim=1)).squeeze(1)

    def forward(self, x):
        # An identical mirrored scene produces the opposite signed turn.
        return .775 * (self.branch(x, 1.) - self.branch(x, self.flip))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('data', type=Path)
    p.add_argument('out', type=Path)
    p.add_argument('--seed', type=int, default=645)
    p.add_argument('--weight', type=float, default=1.)
    p.add_argument('--steps', type=int, default=3200)
    args = p.parse_args()
    torch.set_num_threads(2)
    torch.manual_seed(args.seed)
    table = torch.from_numpy(np.fromfile(args.data, dtype='<f4').reshape(-1, 75))
    assert torch.isfinite(table).all()
    model = Observer()
    opt = torch.optim.AdamW(model.parameters(), lr=.005)
    for i in range(args.steps):
        if i == int(.78 * args.steps):
            opt.param_groups[0]['lr'] = .001
        batch = table[torch.randint(len(table), (384,))]
        x, y = batch[:, :-1], batch[:, -1]
        opt.zero_grad()
        w = torch.where(y.abs() > .05, args.weight, 1.)
        loss = ((model(x) - y).square() * w).mean()
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 1., error_if_nonfinite=True)
        opt.step()
        if i % 800 == 0:
            print(i, loss.item(), flush=True)
    with torch.no_grad():
        valid = table[(table[:, 1] > 0) & (table[:, -1].abs() > .3)]
        x = valid[::max(1, len(valid) // 4), :-1][:4]
        layers = [[m.weight.tolist(), m.bias.tolist()] for m in model.modules() if isinstance(m, nn.Linear)]
        result = dict(seed=args.seed, examples=len(table), steps=args.steps, turnWeight=args.weight,
                      weights=layers, x=x.tolist(), angles=model(x).tolist())
        with args.out.open('x') as f:
            json.dump(result, f, separators=(',', ':'), allow_nan=False)
            f.write('\n')


if __name__ == '__main__':
    main()
