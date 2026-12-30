"""Learn to compare proposed trails from counterfactual district rollouts."""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

SEED = 613
VAL_START = 48257


def load(folder):
    schema = None
    matrices, jobs = [], []
    for meta in sorted(folder.glob("paths-*.json")):
        data = json.loads(meta.read_text())
        schema = schema or data["schema"]
        assert data["schema"] == schema
        matrix = np.fromfile(meta.with_suffix(".bin"), "<f4").reshape(-1, len(schema))
        assert np.isfinite(matrix).all() and sum(j["rows"] for j in data["jobs"]) == len(matrix)
        offset = 0
        for j in data["jobs"]:
            jobs.append(j)
            matrices.append(torch.from_numpy(matrix[offset:offset+j["rows"]]))
            offset += j["rows"]
    assert len(jobs) == 320*12
    assert set(j["seed"] for j in jobs) == set(range(48001, 48321))
    train = [m for m, j in zip(matrices, jobs) if j["seed"] < VAL_START]
    val = [m for m, j in zip(matrices, jobs) if j["seed"] >= VAL_START]
    assert len(train) == 256*12 and len(val) == 64*12
    return schema, train, val


def pool(x, index, n):
    return x.new_zeros(n).index_add_(0, index, x)


def batch(rows):
    sizes = torch.tensor([len(row) for row in rows])
    index = torch.repeat_interleave(torch.arange(len(rows)), sizes)
    x = torch.cat(rows)
    return x[:, :-3], x[:, -3:], index, sizes


def outputs(raw):
    return torch.stack([raw[:, 0], F.softplus(raw[:, 1]), raw[:, 2].sigmoid()], dim=1)


def value(y, x):
    # Metres gained by initially sighted walkers, less any inward pull on others.
    return x[:, 0] * y[:, 0] - (1-x[:, 0]) * y[:, 1]


@torch.no_grad()
def evaluate(model, rows):
    x, y, index, sizes = batch(rows)
    pred = outputs(model(x))
    n = len(rows)
    a = pool(value(pred, x), index, n)
    b = pool(value(y, x), index, n)
    selected = a.view(-1, 12).argmax(1)
    actual = b.view(-1, 12)
    return {
        "walkers": len(x), "paths": len(rows),
        "mse": (pred-y).square().mean(0).tolist(),
        "constant": (y-y.mean(0)).square().mean(0).tolist(),
        "meanValue": b.mean().item(),
        "selectedValue": actual[torch.arange(len(selected)), selected].mean().item(),
        "bestInSample": actual.max(1).values.mean().item(),
        "correlation": torch.corrcoef(torch.stack([a, b]))[0, 1].item(),
    }


def train(folder, out, epochs):
    schema, rows, val = load(folder)
    torch.manual_seed(SEED)
    model = nn.Sequential(nn.Linear(len(schema)-3, 48), nn.SiLU(), nn.Linear(48, 32),
                          nn.SiLU(), nn.Linear(32, 3))
    opt = torch.optim.AdamW(model.parameters(), lr=.006)
    lr = torch.optim.lr_scheduler.CosineAnnealingLR(opt, epochs, eta_min=.0003)
    for epoch in range(epochs):
        order = torch.randperm(len(rows)).tolist()
        # All neighbours in each chosen trajectory stay together. The pooled
        # error discourages many tiny, correlated errors from dominating a rank.
        for i in range(0, len(rows), 16):
            x, y, idx, sizes = batch([rows[k] for k in order[i:i+16]])
            z = model(x)
            pred = outputs(z)
            loss = (pred[:, :2]-y[:, :2]).square().mean()
            loss += .14 * F.binary_cross_entropy_with_logits(z[:, 2], y[:, 2])
            diff = pool(value(pred-y, x), idx, len(sizes))
            loss += .036 * (diff.square()/sizes.clamp(min=1)).mean()
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
        lr.step()
        if (epoch+1) % 6 == 0:
            print(epoch+1, evaluate(model, val), flush=True)
    metrics = evaluate(model, val)
    assert all(a < b for a, b in zip(metrics["mse"], metrics["constant"]))
    with torch.no_grad():
        x = torch.cat(val)[::10013, :-3]
        data = dict(schema=1, seed=SEED, inputs=schema[:-3], outputs=schema[-3:],
                    epochs=epochs, trainPaths=len(rows), trainRows=sum(map(len, rows)),
                    weights={k: t.tolist() for k, t in model.state_dict().items()},
                    development=metrics, check=dict(x=x.tolist(), y=outputs(model(x)).tolist()))
    out.mkdir(parents=True, exist_ok=True)
    (out/"advisor.json").write_text(json.dumps(data, separators=(",", ":"))+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--epochs", type=int, default=36)
    args = parser.parse_args()
    torch.set_num_threads(2)
    train(args.folder, args.out, args.epochs)
