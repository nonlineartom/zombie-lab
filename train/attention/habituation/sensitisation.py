"""Estimate renewal of a familiar sound and its value to excitable listeners."""

import argparse
import json
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

from fit import PAIR, SEEDS, SLOTS, examples

CONTEXT = ["excitability", "calls", "social", "level", "moving", "recent", "checked"]
OUTPUT = ["approach", "signal", "renewal"]


def samples(n):
    pair, mask, chance = examples(n, renewal=True)
    affinity, peers, social, level, moving, recent, checked = torch.rand(7, n)
    affinity = torch.where(affinity < .4, 0., (affinity-.4)/.6)
    peers = torch.where(peers < .40, 0., ((peers-.40)*2.1).clamp(max=1))
    social = torch.where(social < .70, social*.19, 1-.55*(1-social))
    moving = torch.where(moving < .35, 0., moving)
    checked = torch.where(checked < .73, 0., (checked-.73)/.27)
    ctx = torch.stack([affinity, peers, social, level, moving, recent, checked], 1)
    # Intrinsic reward from a returning stimulus and a much smaller reward
    # for joining an active local group. A fresh failed inspection stops both.
    available = (1-checked) * recent
    appeal = available * (.48+.52*level) * (.84+.22*moving)
    # The two utility coefficients will be mixed with individual preference
    # and measured call strength outside the network, preserving exact zeros.
    approach = 1.85 * appeal
    join = 1.18 * available * (.72+.28*level)
    call = 1.42 * appeal * (1-.24*peers)
    utility = torch.stack([approach, join, call], 1)
    return pair, mask, ctx, chance, utility


class Sensitisation(nn.Module):
    def __init__(self):
        super().__init__()
        self.pair = nn.Sequential(nn.Linear(6, 20), nn.SiLU(), nn.Linear(20, 10), nn.SiLU())
        self.renew = nn.Sequential(nn.Linear(10, 24), nn.SiLU(), nn.Linear(24, 12),
                                   nn.SiLU(), nn.Linear(12, 1))
        self.value = nn.Sequential(nn.Linear(5, 20), nn.SiLU(), nn.Linear(20, 3))

    def forward(self, pair, valid, context):
        memories = (self.pair(pair) * valid[:, :, None]).sum(1)
        inputs = context[:, [1, 3, 4, 5, 6]]
        return self.renew(memories).squeeze(1), self.value(inputs)


def combine(p, weights, ctx):
    affinity, peers, social = ctx[:, :3].T
    approach = affinity*weights[:, 0] + peers*social*weights[:, 1]
    return torch.stack([p*approach, p*affinity*weights[:, 2], p], 1)


def fit(seed, steps, out):
    torch.manual_seed(seed + 504)
    model = Sensitisation()
    opt = torch.optim.AdamW(model.parameters(), lr=.006)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, steps, eta_min=.0002)
    batch = 640
    for i in range(steps):
        pair, mask, ctx, target, weights = samples(batch)
        logits, scale = model(pair, mask, ctx)
        pred = combine(logits.sigmoid(), scale, ctx)
        y = combine(target, weights, ctx)
        loss = (F.binary_cross_entropy_with_logits(logits, target) +
                F.mse_loss(scale, weights) + .30 * F.mse_loss(pred, y))
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
        sched.step()
        if (i+1) % 1000 == 0:
            print(seed, i+1, round(loss.item(), 6), flush=True)
    torch.manual_seed(590218)
    with torch.no_grad():
        pair, mask, ctx, target, weights = samples(32768)
        logits, scale = model(pair, mask, ctx)
        y = combine(target, weights, ctx)
        pred = combine(logits.sigmoid(), scale, ctx)
        err = (pred-y).square().mean(0)
        constant = (y-y.mean(0)).square().mean(0)
        wrong, _ = model(pair.roll(1, 0), mask.roll(1, 0), ctx)
        shuffled = (combine(wrong.sigmoid(), scale, ctx)-y).square().mean(0)
        assert torch.all(err < constant) and torch.all(err < shuffled)
        metrics = dict(steps=steps, batch=batch, heldOut=len(y), mse=err.tolist(),
                       constant=constant.tolist(), scrambled=shuffled.tolist())
        print(seed, metrics, flush=True)
        fixtures = []
        for i in range(0, len(y), 1357):
            fixtures.append(dict(pairs=pair[i][mask[i].bool()].tolist(),
                                 context=ctx[i].tolist(), expected=pred[i].tolist()))
        data = dict(schema=1, seed=seed, slots=SLOTS, pair=PAIR[:6], context=CONTEXT, outputs=OUTPUT,
                    metrics=metrics, fixtures=fixtures,
                    weights={k: v.tolist() for k,v in model.state_dict().items()})
        (out/f"renewal-{seed}.json").write_text(json.dumps(data, separators=(",", ":"))+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--steps", type=int, default=4800)
    parser.add_argument("--seed", type=int, nargs="+", default=SEEDS)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(2)
    for s in args.seed:
        fit(s, args.steps, args.out)
