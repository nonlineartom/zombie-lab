"""Check a warm start against all browser parity examples, before any update."""
import argparse
import json
from pathlib import Path

import torch
from torch.nn.utils import parameters_to_vector

from .window import Window, decode, restore


@torch.no_grad()
def main():
    root = Path(__file__).resolve().parents[2]/'evidence'/'hunt'/'windows'
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path, nargs='?', default=root/'model.json')
    args = parser.parse_args()
    torch.set_num_threads(1)
    released = json.loads((root/'model.json').read_text())
    samples = json.loads((root/'reference.json').read_text())
    loaded = json.loads(args.model.read_text())
    x, y = (torch.tensor(samples[k], dtype=torch.float32) for k in ('x', 'y'))
    net = Window(x).eval()
    roster, gates = released['roster'], released['gates']
    restore(net, loaded, roster, gates)
    assert torch.equal(parameters_to_vector(net.parameters()), torch.tensor(released['weights']))
    assert torch.equal(net.center, torch.tensor(released['center']))
    assert torch.equal(net.gain, torch.tensor(released['gain']))
    actual = decode(net(x))
    torch.testing.assert_close(actual, y, rtol=0, atol=.00002)
    print('Restored', y.numel(), 'forecasts. Largest difference', (y-actual).abs().max().item())

    for key, bad in [('roster', roster[::-1]), ('gates', gates[::-1]),
                     ('gain', [0]*len(loaded['gain'])), ('center', [0]),
                     ('weights', loaded['weights'][:-1])]:
        try:
            restore(net, {**loaded, key: bad}, roster, gates)
        except ValueError:
            continue
        raise AssertionError(f'Accepted inconsistent {key}')


if __name__ == '__main__':
    main()
