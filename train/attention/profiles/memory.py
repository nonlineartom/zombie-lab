"""Learn a memory of one localised disturbance at the district's 5 Hz cadence."""

import argparse
import json
from pathlib import Path

import torch
from torch import nn

TICKS, HIDDEN = 40, 12
SEEDS = (661, 947, 1511)
OBS = ("pulse", "level", "pair", "speed", "alignment", "checked")
STATE = ("credible", "novel", "recent", "rejected", "moving")


def episodes(n):
    # The listener can receive zero, one or several observations between looks.
    # One row contains the latest reading or silence. Identity and the latent
    # outcome never enter the network. Coordinates are removed before training.
    t = torch.arange(TICKS)[:, None]
    i = torch.arange(n)[None, :]
    worth = torch.rand(n) < .47
    coherent = torch.rand(n) < torch.where(worth, .76, .14)
    jumping = ~coherent & (torch.rand(n) < torch.where(worth, .09, .42))
    dt = torch.randint(1, 5, (n,))
    end = torch.where(torch.rand(n) < .36, TICKS, torch.randint(1, TICKS, (n,)))
    pulse = (t == 0) | ((t < end) & (t % dt == 0) & (torch.rand(TICKS, n) > .11))
    last = torch.where(pulse, t, 0).cummax(0).values
    prev = torch.cat([last[:1], last[:-1]])
    gap = (last - prev).clamp(min=1)
    step = (.19 + .47 * torch.rand(n)) * coherent
    angle = (.005 + .15 * torch.rand(n)) * torch.randn(TICKS, n).cumsum(0)
    error = torch.rand(n) * .15 + .03 + jumping * (1.3 + torch.rand(n) * 3)
    x = (angle.cos() * step).cumsum(0) + error * torch.randn(TICKS, n)
    y = (angle.sin() * step).cumsum(0) + error * torch.randn(TICKS, n)
    dx, dy = x[last, i] - x[prev, i], y[last, i] - y[prev, i]
    length = (dx.square() + dy.square()).sqrt()
    dot = dx * dx[prev, i] + dy * dy[prev, i]
    turn = dot / (.04 + length * length[prev, i])
    pair = pulse & (t > 0)
    level = (.16 + .84 * torch.rand(n) + torch.randn(TICKS, n) * .045).clamp(0, 1)
    # Only a listener that actually inspects an empty location gets feedback.
    inspection = torch.where(~worth & (torch.rand(n) < .52),
                             torch.randint(2, TICKS, (n,)), TICKS)
    checked = t == inspection
    x = torch.stack([pulse, level * pulse, pair, (length / gap).clamp(max=1),
                     turn, checked], dim=-1).float()
    y = torch.stack([worth.expand_as(t + i), (-.35 * (pulse.cumsum(0) - 1)).exp(),
                     (-.24 * (t - last)).exp(), t >= inspection,
                     coherent.expand_as(t + i)], dim=-1).float()
    return x, y


class Memory(nn.Module):
    def __init__(self):
        super().__init__()
        self.gru = nn.GRU(len(OBS), HIDDEN)
        self.read = nn.Linear(HIDDEN, len(STATE))

    def forward(self, x):
        return self.read(self.gru(x)[0])


def export(model):
    return {name: value.tolist() for name, value in model.state_dict().items()}


def train(seed, steps, folder):
    torch.manual_seed(seed)
    model = Memory()
    opt = torch.optim.AdamW(model.parameters(), lr=.012)
    batch = 320
    weights = torch.tensor([1., .6, 1., 1., .65])
    for k in range(steps):
        x, y = episodes(batch)
        pred = model(x)
        loss = nn.functional.binary_cross_entropy_with_logits(pred, y, weight=weights)
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
        if (k + 1) % 250 == 0:
            print(seed, k + 1, round(loss.item(), 5), flush=True)
    torch.manual_seed(404005)
    with torch.no_grad():
        x, y = episodes(4096)
        pred = model(x).sigmoid()
        err = (pred - y).square().mean((0, 1))
        base = (y - y.mean((0, 1))).square().mean((0, 1))
        report = dict(episodes=steps * batch, ticks=TICKS, heldOut=4096,
                      mse=dict(zip(STATE, err.tolist())), constant=dict(zip(STATE, base.tolist())))
        print(seed, report, flush=True)
        assert torch.all(err < base)
        data = dict(seed=seed, obs=OBS, state=STATE, memory=export(model), metrics=report,
                    check=dict(x=x[:18, :3].transpose(0, 1).tolist(),
                               y=pred[:18, :3].transpose(0, 1).tolist()))
        (folder / f"memory-{seed}.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--steps", type=int, default=1750)
    parser.add_argument("--seed", type=int, nargs="+", default=SEEDS)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    torch.set_num_threads(2)
    for s in args.seed:
        train(s, args.steps, args.out)
