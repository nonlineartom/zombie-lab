"""Estimate the value of revisiting and calling about a familiar sound."""

import argparse
import json
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

SEEDS = (317, 593, 883)
SLOTS = 6
PAIR = ["comparable", "tone", "roughness", "cadence", "separation", "age", "empty", "confirmed"]
CONTEXT = ["plasticity", "calls", "social", "support"]
OUTPUT = ["investigateDelta", "signalDelta", "expectedReturn"]


def examples(n, *, renewal=False):
    """A source can disappear, change location or be replaced during a pause.

    The generator knows which episodes belong to a still-active source.
    The observer gets only imperfect comparisons to local observations.
    """
    shape = (n, SLOTS)
    positions = torch.arange(SLOTS)[None, :]
    mask = positions < torch.randint(1, SLOTS + 1, (n, 1))
    # Newest first. A long gap sometimes separates two groups of observations.
    gaps = 2.5 + 12 * torch.rand(shape)
    gaps += (torch.rand(shape) < .10) * 180 * torch.rand(shape)
    gaps[:, 0] += (torch.rand(n) < .18) * 170 * torch.rand(n)
    ages = gaps.cumsum(1)
    rate = torch.rand(n, 1)
    same = torch.rand(shape) < rate
    same = torch.where(rate > .83, True, torch.where(rate < .16, False, same))
    nearby = torch.rand(shape) < torch.where(same, .71, .29)
    dist = torch.where(nearby, torch.randn(shape).abs() * 1.4, 3 + 25 * torch.rand(shape))
    comparable = (torch.rand(n, 1) > .13) & (torch.rand(shape) > .07)

    query = torch.rand(n, 1, 3)
    shifted = query + (.002 + .064 * torch.rand(n, 1, 1)) * torch.randn(n, SLOTS, 3)
    previous = torch.where(same[:, :, None], shifted.clamp(0, 1), torch.rand(n, SLOTS, 3))
    delta = (previous-query).abs() * comparable[:, :, None]

    # Earlier observations depend on the state at the most recent related
    # encounter. Survival *since* that event cannot change those observations.
    related = mask & same & (nearby | (torch.rand(shape) < .40))
    last = ages.masked_fill(~related, 1e5).amin(1)
    stable = torch.empty(n, 1).exponential_(1/25)
    related_then = related & (ages-last[:, None] < stable)
    # Repetitive active sources are less frequent than repetitive background.
    worthwhile = torch.rand(n) < .50 * torch.exp(-.24 * related.sum(1))
    seen = torch.rand(shape) < torch.rand(n, 1)
    found = torch.rand(shape) < torch.where(related_then,
        torch.where(worthwhile[:, None], .77, .065), .31)
    pair = torch.cat([comparable[:, :, None], delta, torch.stack([
        (dist/20).clamp(max=1), (ages/240).clamp(max=1).sqrt(), seen & ~found, seen & found
    ], 2)], 2).float()

    # Counterfactual payoffs for the same listener with and without recall.
    # All personality combinations share the same weights and outcomes.
    learn = torch.rand(n)
    calls = torch.where(torch.rand(n) < .20, 1., torch.rand(n) * (torch.rand(n) < .62))
    social = torch.where(torch.rand(n) < .23, 1-.16*torch.rand(n), .16*torch.rand(n))
    support = (torch.rand(n) < .12).float()
    context = torch.stack([learn, calls, social, support], 1)
    # Integrate out exponential survival following the last matching
    # encounter. The three targets are unrelated, worthwhile and empty.
    survive = torch.exp(-last/48)
    outcome = torch.stack([1-survive, survive*worthwhile, survive*(~worthwhile)], 1)
    # A shared excursion has value even when evidence is thin. Independent
    # corroboration reduces how much a walker relies on its older evidence.
    check = 1.44 * (1-.78*calls*social) * (1-.61*support)
    call = 1.03 * (1-.47*support)
    utility = torch.stack([check, call], 1)
    target = torch.cat([outcome, utility], 1)
    if renewal:
        # Repetitive sources are more likely to return soon. Expose the
        # simulated next-arrival probability only to the training loss.
        density = (related * torch.exp(-ages/36)).sum(1)
        chance = (1-torch.exp(-.54*density**1.55)) * torch.exp(-last/70)
        return pair[:, :, :6], mask.float(), chance
    return pair, mask.float(), context, target


class Recall(nn.Module):
    def __init__(self):
        super().__init__()
        self.pair = nn.Sequential(nn.Linear(len(PAIR), 24), nn.SiLU(),
                                  nn.Linear(24, 12), nn.SiLU())
        self.value = nn.Sequential(nn.Linear(12, 32), nn.SiLU(), nn.Linear(32, 20),
                                   nn.SiLU(), nn.Linear(20, 3))
        self.gate = nn.Sequential(nn.Linear(3, 12), nn.SiLU(), nn.Linear(12, 2))

    def forward(self, pair, valid, context):
        memories = (self.pair(pair) * valid[:, :, None]).sum(1)
        return self.value(memories), self.gate(context[:, 1:])


def combine(probability, gate, ctx):
    expected = probability[:, 1:2]-probability[:, 2:3]
    return torch.cat([expected * ctx[:, 0:1] * gate, expected], dim=1)


def fit(seed, steps, out):
    torch.manual_seed(seed)
    model = Recall()
    opt = torch.optim.AdamW(model.parameters(), lr=.006)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, steps, eta_min=.00025)
    batch = 640
    for i in range(steps):
        records, valid, ctx, y = examples(batch)
        logits, gate = model(records, valid, ctx)
        pred = combine(logits.softmax(1), gate, ctx)
        target = combine(y[:, :3], y[:, 3:], ctx)
        loss = (F.cross_entropy(logits, y[:, :3]) + F.mse_loss(gate, y[:, 3:]) +
                .25 * F.mse_loss(pred, target))
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
        sched.step()
        if (i+1) % 1000 == 0:
            print(seed, i+1, round(loss.item(), 5), flush=True)
    torch.manual_seed(91774)
    with torch.no_grad():
        records, valid, ctx, y = examples(32768)
        y = combine(y[:, :3], y[:, 3:], ctx)
        logits, gate = model(records, valid, ctx)
        pred = combine(logits.softmax(1), gate, ctx)
        err = (pred-y).square().mean(0)
        constant = (y-y.mean(0)).square().mean(0)
        wrong, _ = model(records.roll(1, 0), valid.roll(1, 0), ctx)
        scrambled = (combine(wrong.softmax(1), gate, ctx)-y).square().mean(0)
        assert torch.all(err < constant) and torch.all(err < scrambled)
        metrics = dict(steps=steps, batch=batch, heldOut=len(y), mse=err.tolist(),
                       constant=constant.tolist(), scrambled=scrambled.tolist())
        print(seed, metrics, flush=True)
        fixtures = []
        for k in range(0, len(y), 1357):
            fixtures.append(dict(pairs=records[k][valid[k].bool()].tolist(),
                                 context=ctx[k].tolist(), expected=pred[k].tolist()))
        data = dict(schema=2, seed=seed, slots=SLOTS, pair=PAIR, context=CONTEXT, outputs=OUTPUT,
                    weights={k: v.tolist() for k,v in model.state_dict().items()},
                    metrics=metrics, fixtures=fixtures)
        (out/f"recall-{seed}.json").write_text(json.dumps(data, separators=(",", ":"))+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--steps", type=int, default=6500)
    parser.add_argument("--seed", type=int, nargs="+", default=SEEDS)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(2)
    for s in args.seed:
        fit(s, args.steps, args.out)
