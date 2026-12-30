"""Learn when to shorten the lead independently of picking up speed.

Initialise from the four-action experiment. Fit only decisions in the new
randomised trial. The next second of behaviour has a different distribution
in the old trial, so pooling labels across the two would bias comparisons.
"""
import argparse
import json
from pathlib import Path

import torch
from torch import nn

from closing import (Closing, INPUTS, OUTPUTS, ACTIONS, LABELS, HIDDEN, load,
                     restore, fit, summarize, save, decode)

OPTIONS = ACTIONS + ['trim', 'arc', 'medium', 'mediumShort', 'mediumWide']
MOVES = [[0, 0], [.85, 0], [.85, -1], [.85, 1], [0, -1], [0, 1],
         [.425, 0], [.425, -1], [.425, 1]]


class Cut(Closing):
    """Four inherited contrasts and three interactions shared by nine moves."""

    def __init__(self, x):
        super().__init__(x)
        self.layers[-1] = nn.Linear(HIDDEN[-1], 7*OUTPUTS)
        values = torch.tensor(MOVES, dtype=torch.float32).view(1, -1, 2)
        self.register_buffer('pace', values[:, :, :1]/.85, persistent=False)
        self.register_buffer('line', values[:, :, 1:], persistent=False)

    @torch.no_grad()
    def inherit(self, previous):
        self.center.copy_(previous.center)
        self.scale.copy_(previous.scale)
        self.layers[:-1].load_state_dict(previous.layers[:-1].state_dict())
        for new, old in zip(self.layers[-1].parameters(), previous.layers[-1].parameters()):
            new.zero_()
            new[:4*OUTPUTS].copy_(old)

    def forward(self, x):
        code = ((x-self.center)*self.scale).clamp(-5, 5)
        base, speed, curve, side, arc, bias, middle = self.layers(code).view(
            -1, 7, OUTPUTS).split(1, dim=1)
        g = x[:, None, 51:52]
        turn = g*(.32 + .68*(3*x[:, None, 20:21].abs()).clamp_max(1))
        # The medium stride can yield a different balance than the average
        # of a normal stride and a full burst. The last two corrections
        # distinguish a turn alone from a turn executed at higher speed.
        pace, line = self.pace, self.line
        direct = base + pace*g*speed + (4*pace*(1-pace))*g.square()*middle
        change = curve + line*side + (1-pace)*g*(arc + line*bias)
        return direct + line.abs()*turn*change


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('data', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--start', type=Path, default=Path(__file__).resolve().parents[2] /
                        'evidence/hunt/closing/model.json')
    parser.add_argument('--init', type=Path, help='A nine-action model.json or best.pt')
    parser.add_argument('--count', type=int)
    parser.add_argument('--verify', action='store_true')
    parser.add_argument('--threads', type=int, default=3)
    parser.add_argument('--seed', type=int, default=815917)
    parser.add_argument('--rate', type=float, default=.0019)
    parser.add_argument('--epochs', type=int, default=36)
    parser.add_argument('--batch', type=int, default=512)
    args = parser.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    assert json.loads((args.data/'setup.json').read_text())['moves'] == MOVES
    parts = load(args.data, args.count, OPTIONS)
    x = parts['fit'][0]
    model = Cut(x)
    if args.verify:
        report = json.loads((args.out/'report.json').read_text())
        assert report['actions'] == OPTIONS and report['moves'] == MOVES
        assert set(parts) == set(report).intersection(['fit', 'validation', 'test'])
        restore(model, args.out/'model.json')
        for name, data in parts.items():
            assert summarize(model, data, OPTIONS) == report[name], name+' differs'
            print(name, len(data[0]), 'verified')
        return
    args.out.mkdir(parents=True, exist_ok=True)
    if not args.init:
        previous = Closing(x)
        restore(previous, args.start)
        model.inherit(previous)
        with torch.no_grad():
            check = x[:2048]
            initial = model(check)
            torch.testing.assert_close(initial[:, :4], previous(check), rtol=1e-5, atol=1e-5)
            for m, p, q in [(6, 0, 1), (7, 4, 2), (8, 5, 3)]:
                torch.testing.assert_close(initial[:, m], .5*(initial[:, p]+initial[:, q]),
                                           rtol=1e-5, atol=1e-5)
    model, trace, best = fit(args, parts, model)
    summary = {k: summarize(model, data, OPTIONS) for k, data in parts.items()}
    report = dict(development=args.count is not None, seed=args.seed, inputs=INPUTS, hidden=HIDDEN,
                  outputs=LABELS[2:], moves=MOVES, actions=OPTIONS, best=best, trace=trace, **summary)
    save(args.out / 'report.json', report)
    save(args.out / 'model.json', dict(weights=model.export()))
    v = parts['validation'][0]
    rows = v[torch.linspace(0, len(v)-1, steps=min(24, len(v))).long()]
    with torch.no_grad():
        target = decode(model(rows))
    save(args.out / 'parity.json', {'x': rows.tolist(), 'expected': target.flatten(1).tolist()})
    print('Chosen epoch', best, 'weights', len(model.export()), flush=True)
    for key, result in summary.items():
        print(key, result['chases'], result['windows'],
              {k: round(d['auc'], 4) for k, d in result['quality'].items() if 'auc' in d}, flush=True)


if __name__ == '__main__':
    main()
