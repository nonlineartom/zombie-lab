"""Fit the value of switching focus and calling to neighbours in matched contexts."""

import argparse
import json
from pathlib import Path

import torch
from torch import nn

from memory import SEEDS, STATE, Memory, episodes, export

PROFILES = ("obsessive", "impulsive", "social", "suspicious", "instigator")
FEATURES = STATE + ("level", "distance", "direct", "neighbours", "support", "continuing",
                    "confidence", "range", "seen", "pressure", "pace", "urgency")


@torch.no_grad()
def scenes(memory, n):
    # Uniform and early samples share a sensor stream. Oversampling the first
    # look matters when deciding whether to be the first to leave a group.
    obs, truth = episodes(n)
    x = memory(obs).sigmoid()
    ticks = torch.cat([torch.zeros(1, n, dtype=torch.long), torch.randint(0, 8, (3, n)),
                       torch.randint(0, len(obs), (6, n))])
    i = torch.arange(n)[None, :]
    last = torch.where(obs[:, :, 0] > 0, torch.arange(len(obs))[:, None], 0).cummax(0).values
    level = obs[last[ticks, i], i, 1].flatten()
    facts = x[ticks, i].reshape(-1, len(STATE))
    worth, novelty, recent, checked, moving = truth[ticks, i].reshape(-1, len(STATE)).T
    n = len(level)
    direct = (torch.rand(n) > .27).float()
    peer = torch.rand(n) * ((torch.rand(n) < .62) | (direct == 0))
    support = (torch.rand(n) < .28).float() * direct
    # Independent local evidence near the same estimated point makes a
    # coincidental false lead less likely. A second pulse alone never does.
    worth = torch.maximum(worth, support * (torch.rand(n) < .71))
    seen = (torch.rand(n) < .58).float()
    conf = torch.maximum(seen, torch.rand(n) * (torch.rand(n) > .18))
    r, d = torch.rand(2, n)
    r *= (conf > 0)
    pressure = torch.rand(n).square()
    pace = .35 + .65 * torch.rand(n)
    urgency = torch.rand(n)
    continuing = (torch.rand(n) < .44).float()
    ctx = torch.stack([level * direct, d * direct, direct, peer, support, continuing, conf,
                       r, seen, pressure, pace, urgency], dim=1)
    inputs = torch.cat([facts * direct[:, None], ctx], dim=1)
    # Each episode draws a lifetime for the source and a transit delay. Value
    # is measured relative to keeping the initial focus. Only the training
    # objective can inspect latent outcomes and arrivals.
    transit = d * 20 / (pace * 1.5) + torch.rand(n) * (1 + 3 * pressure)
    live = torch.rand(n) < (-transit / 32).exp()
    payoff = worth * live * (1 - checked) * direct
    witness = (torch.rand(n) < (.20 + .64 * peer)).float()
    opportunity = conf * (1.12 - .77 * r + .38 * (1 - 4 * r).relu()) * (1 + .07 * seen)
    leave = .31 + .14 * pressure + .57 * (.5 - urgency) - .29 * continuing
    cost = leave + opportunity
    appeal = (.96 * payoff + .19 * moving + .33 * level + .01) * direct
    value = (appeal * recent - 1.4 * checked) * direct
    # Unheard events have a noisy demonstration of interest from one or more
    # neighbours. There is no independent corroboration in that channel.
    value += (1 - direct) * (.25 * witness + .20 * peer)
    startle = direct * (.14 + .76 * novelty) * recent * (.29 + .92 * level)
    excite = peer * (1 - checked * direct)
    lead = direct * (1 - .30 * peer * (1 - continuing)) * recent * (.21 + .21 * novelty + .27 * moving)
    advantage = torch.stack([
        .99 * value - cost - .32 * conf + .16 * continuing,
        value + .86 * startle + .20 * excite - cost - .12 * continuing,
        .73 * value + 1.31 * excite - cost - .07,
        .91 * value + .26 * support * recent - cost - .32 * (1 - support),
        value + lead + .035 * startle - cost + .07 * continuing,
    ], 1)
    # Marginal value of a directional call if the walker changes focus.
    # Even an empty trail can recruit others before somebody inspects it.
    help_pack = direct * recent * (1 - checked) * (.36 + .34 * level + .48 * payoff)
    call = torch.stack([.13 * help_pack, .33 * help_pack, .26 * help_pack,
                        .43 * support * help_pack, 1.18 * help_pack], 1)
    return inputs, torch.cat([advantage, call], dim=1)


def train(seed, steps, folder):
    torch.manual_seed(seed + 1)
    data = json.loads((folder / f"memory-{seed}.json").read_text())
    assert data["seed"] == seed
    memory = Memory()
    memory.load_state_dict({k: torch.tensor(v) for k, v in data["memory"].items()})
    model = nn.Sequential(nn.Linear(len(FEATURES), 40), nn.SiLU(), nn.Linear(40, 24),
                          nn.SiLU(), nn.Linear(24, 10))
    opt = torch.optim.AdamW(model.parameters(), lr=.008)
    n = 128
    for k in range(steps):
        if k == (steps * 4) // 5:
            opt.param_groups[0]["lr"] = .002
        x, y = scenes(memory, n)
        loss = (model(x) - y).square().mean()
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
        if (k + 1) % 500 == 0:
            print(seed, k + 1, round(loss.item(), 5), flush=True)
    torch.manual_seed(841121)
    with torch.no_grad():
        x, y = scenes(memory, 4096)
        pred = model(x)
        err = (pred - y).square().mean(0)
        base = (y - y.mean(0)).square().mean(0)
        assert torch.all(err < base)
        report = dict(contexts=steps * n * 10, heldOut=len(x), mse=err.tolist(), constant=base.tolist())
        print(seed, report, flush=True)
        data.update(schema=1, features=FEATURES, profiles=PROFILES, policy=export(model),
                    policyMetrics=report,
                    examples=dict(x=x[::2437].tolist(), y=pred[::2437].tolist()))
        (folder / f"profiles-{seed}.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--steps", type=int, default=3000)
    parser.add_argument("--seed", type=int, nargs="+", default=SEEDS)
    args = parser.parse_args()
    torch.set_num_threads(2)
    for s in args.seed:
        train(s, args.steps, args.out)
