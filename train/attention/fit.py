"""Fit a shared value function for anonymous visual and acoustic tracks.

An example is one possible investigation. The target is discounted confirmation
in a stochastic one-dimensional approach, including unsuccessful approaches.
No label selects a target, tells the listener to switch, or identifies a player.
Run from the repository root. See README.md for the simulation and its limits.
"""
import argparse
import json
from pathlib import Path

import torch
from torch import nn


SEEDS = (173, 241, 862)


def sample(n):
    def draw():
        return torch.rand(n)

    real = draw() < .5
    seen = draw() < .33
    confirmed = real & seen
    empty = (~real) & seen

    # An acoustic track has up to six noisy point estimates 0.4 seconds apart.
    # A false source may also move coherently. This prior is an assumption.
    mobile = draw() < torch.where(real, .74, .16)
    scatter = (~mobile) & (draw() < .26)
    heading = draw() * 6.28
    speed = mobile * (.6 + 2.65 * draw())
    axis = torch.stack([heading.cos(), heading.sin()], 1)
    offsets = axis[:, None, :] * speed[:, None, None] * torch.arange(-5, 1)[None, :, None] * .4
    offsets += scatter[:, None, None] * torch.randn(n, 6, 2) * 1.25
    offsets += torch.randn(n, 6, 2) * (.08 + draw() * .29)[:, None, None]
    heard = (draw() > .2) | (~seen)
    history = torch.arange(6)[None, :] >= (draw() * 6).long()[:, None]
    history = history & heard[:, None]
    known = history[:, 1:] & history[:, :-1]
    delta = (offsets.diff(dim=1) * known[:, :, None]).clip(-2, 2).flatten(1) * .5

    # Approximate first arrival, with a random delay for congestion. The value
    # discount varies between individuals, independently of their locomotion.
    blocked = draw()
    distance = .4 + 19 * draw()
    pace = .55 + .95 * draw()
    urgency = draw()
    progress = pace * (.7 + .6 * draw())
    queue = torch.poisson(blocked * 4) * draw() * 1.25
    eta = (distance - .9).relu() / progress + queue
    present = eta < (5 + 27 * draw())
    credit = (present & real).float() * torch.exp(-eta * (.055 + .13 * urgency))
    scalar = torch.stack((confirmed, empty, heard, distance / 20, blocked, pace / 1.5, urgency), 1)
    return torch.cat([scalar, known, delta], 1), credit


def fit(seed):
    torch.manual_seed(seed)
    net = nn.Sequential(
        nn.Linear(22, 32), nn.Tanh(), nn.Linear(32, 16), nn.Tanh(),
        nn.Linear(16, 1), nn.Sigmoid(),
    )
    opt = torch.optim.AdamW(net.parameters(), lr=.006)
    for i in range(3200):
        if i == 2200:
            opt.param_groups[0]['lr'] = .002
        x, y = sample(640)
        opt.zero_grad()
        pred = net(x).squeeze(1)
        loss = nn.functional.mse_loss(pred, y)
        loss.backward()
        opt.step()

    with torch.no_grad():
        x, y = sample(8192)
        v = net(x).squeeze(1)
        weights = [[m.weight.tolist(), m.bias.tolist()] for m in net if isinstance(m, nn.Linear)]
        return dict(
            seed=seed, examples=3200 * 640, validation=len(y), torch=str(torch.__version__),
            mse=(y - v).square().mean().item(), meanBaseline=y.var(unbiased=False).item(),
            weights=weights, x=x[:3].tolist(), score=v[:3].tolist(),
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path, help='Fresh folder for three trained scorers')
    args = parser.parse_args()
    args.out.mkdir(exist_ok=False, parents=True)
    torch.set_num_threads(2)
    for seed in SEEDS:
        result = fit(seed)
        path = args.out / f'score-{seed}.json'
        path.write_text(json.dumps(result, separators=(',', ':'), allow_nan=False) + '\n')
        print(seed, result['mse'], result['meanBaseline'], flush=True)


if __name__ == '__main__':
    main()
