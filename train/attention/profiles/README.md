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

## Try the controller

Attach to a reduced district crowd with local sensing enabled. Pass a parsed
checkpoint to the [entry point](../../../web/src/crowdAttention.ts). The
[trial](trial.mjs) shows a complete example using the real solver.

```ts
const attention = attachAttention(flow, checkpoint, seed, {
  mix: 'balanced', signals: 'call', variation: 0.15
})
// Send one observation at its event time. Reuse its key for later readings.
attention.emit({key: 1, x: 4, y: 8, level: 0.9, radius: 24})
flow.step(0.05, targetX, targetY)
```

- A balanced draw shuffles one of each profile per five persistent identities.
  A named profile or five nonnegative weights change the mix. The weights
  follow the order Obsessive, Impulsive, Social, Suspicious, Instigator.
  `attention.assign(id, 'social')` edits one persistent id. Omit the profile
  to restore its draw. A deterministic secondary preference contributes up
  to 15% by default. Set `variation: 0` for pure heads. Existing pursuit roles,
  locomotion and solver randomness are independent.
- Supply a positive 31-bit track key, metres and a level in (0, 1].
  `emit` is a synthetic sensor. Level falls linearly to zero at the radius.
  Blocked paths retain 32% and levels below 0.12 are inaudible. Each
  listener localises with its own seeded error. Pass an optional
  `(id, slot) => boolean` audience or bypass that sensor with
  `attention.hear(slot, {key, x, y, level})` for an existing local estimate.
- An optional positive `origin` identifies an independent sensor. Two fresh
  tracks must be within 1.5 m and come from different known origins to
  support each other. Repeats, aliases from one sensor and peer interest
  cannot qualify. Only use `attention.reject(slot, key)` for a locally
  confirmed empty site. A simulated inspection is an explicit input.
- Each walker holds three tracks, coalescing readings of one key between
  5 Hz decisions. Stale slots are displaced first. A gap over 2.4 seconds
  frees that memory. A replaced body inherits its own profile and starts
  with cleared observations. Articulated bodies have no attention state.
- `attention.focus[slot]` is 0 for the original steering, a positive local
  key for a direct observation or −1 for a peer turn. The largest positive
  learned advantage wins. No alternate focus means the existing district
  behaviour runs. Neither sight memory nor the normal close reflex changes.
- A directional call is a synthetic communication channel with learned
  intensity and a 30° sector. It carries no world position or track id.
  Unobstructed neighbours within 3 m see earlier decisions. They can follow
  a local maximum on a 6 m bearing. Only direct investigators signal.
  `signals: 'body'` substitutes the caller’s facing for the sector and keeps
  the learned intensity. `signals: 'off'` suppresses the new channel.
  Set `attention.muted[slot] = 1` to silence just one caller.

Run `node train/attention/profiles/check.mjs` to check the export, identities,
history, blocked signals, sight isolation, deterministic replay and silence.

## Validation plan

The first fit at [c06f072](https://github.com/nonlineartom/zombie-lab/commit/c06f072a53716186e0e72409873e0f71c649c70f)
produced nearly uniform first responses in eight pilot starts. A wider
urgency range, a lower novelty payoff and a higher cost of abandoning an
ongoing choice gave more varied commitments. Development used starts
6510–6517 and 6600–6611. Freeze all three fits before comparing them on
starts 92001–92128. Score the same 48 bodies with silence, moving, fixed
and shuffled cues, weaker sound, two sources, lost credibility, competing
tracks, selective hearing, muted callers, a nearer target and a crossing
target. Rotate profiles through every body on the moving track. Resample
whole starts with all bodies, rotations and fits together.

Measure physical diversion against a matching silent run. A walker must be
at least 1 m closer to the sound endpoint **and** 0.5 m farther from the
original target at 6.4 s. Sustained interest requires six consecutive 5 Hz
observations of the same alternate focus. Test each direction in a split
separately, also requiring 0.75 m of lateral change on that side. Keep
decisions, displacements, hearing and later recovery separate.

Check transfer to 1,000 and 6,000 reduced walkers with district obstacles.
Time the complete headless simulation including sensing and motion. Do not
infer browser frame rates or articulated performance from those runs.
