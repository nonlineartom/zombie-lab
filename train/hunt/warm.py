"""Warm-start from the row-major weights shipped to the browser."""
import json
from pathlib import Path

import torch


def initialize(model, name, path):
    if path is None:
        return
    saved = json.loads(Path(path).read_text())
    if saved.get('name') != name:
        raise ValueError(f'Expected a {name} seed')
    weights = torch.as_tensor(saved['weights'], dtype=torch.float32)
    count = sum(p.numel() for p in model.parameters())
    if weights.shape != (count,) or not torch.isfinite(weights).all():
        raise ValueError(f'Expected {count} finite weights')
    torch.nn.utils.vector_to_parameters(weights, model.parameters())
