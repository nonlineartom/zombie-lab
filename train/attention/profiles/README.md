# Five ways to respond to a disturbance

These are experimental crowd models. The browser loads none of these weights
by default. Each walker retains a separate pursuit role.

## Rebuild the networks

Run from the repository root. The recorded fits used Python 3.12, PyTorch
2.16.0 on two CPU threads on the M6 Mac mini and Node 26 for verification.

```sh
python train/attention/profiles/memory.py scratch/profiles
python train/attention/profiles/fit.py scratch/profiles
node train/attention/profiles/weights.mjs scratch/profiles
node train/attention/profiles/weights.mjs
```

The three seeds are 661, 947 and 1511. Each [checkpoint](../../../evidence/hunt/attention/profiles)
contains both sets of weights, feature order, synthetic holdout errors and
PyTorch examples for [TypeScript parity](../../../web/src/attentionModel.ts).

[Memory training](memory.py) generates 560,000 forty-step sound histories per
fit. A 12-unit GRU sees pulses, level, motion between readings, turn consistency
and explicit negative inspections. It estimates credibility, novelty, recency,
rejection and coherent motion. Movement is more common among worthwhile
sources (76%) than false ones (14%). Both can move, vanish or stay still.
Only inspected false sources give explicit negative feedback in training.

[Value training](fit.py) draws ten contexts from each of 384,000 fresh histories
per fit. A shared 17 → 40 → 24 → 10 network estimates the payoff of changing
focus and the value of signalling a direction. Each personality gets both
estimates in the same circumstances. The objective includes a sampled
source lifetime, travel delay, opportunity cost of abandoning sight,
novelty, peer interest and independent corroboration. These are designed
preferences and synthetic outcomes. No observed human reactions or game
telemetry were used. The sensor model never receives the real source class,
the true position of an unseen target, a world clock or a named cue type.
