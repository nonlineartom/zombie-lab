# Remembering a repeated disturbance

Research only. These weights extend the [five attention profiles](../profiles/) with a personal acoustic history. They do not alter the default scene or pursuit roles.

## Fit and verify

Run from the repository root with the training Python environment (PyTorch, CPU) and Node 26.

```sh
python train/attention/habituation/fit.py scratch/recall
node train/attention/habituation/weights.mjs scratch/recall
node train/attention/habituation/weights.mjs
```

The first check reads the new fit. The second reads the [archived checkpoints](../../../evidence/hunt/attention/habituation/) and checks every TypeScript output against PyTorch fixtures. Training used seeds 317, 593 and 883 with 6,500 batches of 640 histories each. Each fit is scored on the same 32,768 held-out synthetic histories. The checkpoint stores the held-out error per output, a constant predictor and a control that swaps histories between listeners.

## What is learned

Each query is compared with up to six previous encounters. A shared network encodes differences in sound, estimated location and elapsed time alongside the listener's own outcome (empty, confirmed or unchecked). It sums those embeddings and estimates the probability that the new source is unrelated, worthwhile or empty. Another head estimates how much to rely on past experience given nearby calls, social affinity and fresh independent support. The actor receives signed adjustments to its investigation margin and call strength.

The simulator supplies the training assumptions. Repeating background is more common than repeating useful evidence. Sources can change during silence, and a local inspection is imperfect. The mean lifetime after a relevant encounter is 48 seconds. A shared excursion carries some value for social listeners. These are choices in the synthetic objective. There is no human behaviour dataset, audio classifier or online weight update. Each individual's sensitivity scales how much the prediction matters. Identifiers, true source correspondence and future outcomes are unavailable to inference.

## Opting in

```ts
import {attachAttention} from './crowdAttention.ts';
import {attachRecall} from './soundMemory.ts';

const a = attachAttention(flow, attentionWeights, seed);
const memory = attachRecall(a, recallWeights, seed);
a.hear(slot, {key: 17, x, y, level: .85, signature: [.23, .74, .31]});
```

Use the real flow clock. Deliver a stable positive track key within a burst. A signature is a normalised triple of tone, roughness and cadence. Omit it when unavailable and the estimate relies more on place and time. The optional synthetic sensor `a.emit` accepts the same triple. Do not encode unique source IDs into the signature.

Call `a.reject(slot, 17)` when this walker has evidence that the site is empty, or `a.confirm(slot, 17)` for a verified find. Leave unchecked encounters alone. Feedback needs a live local track and conflicting outcomes are refused. Repeated pulses keep their original comparison. Two simultaneous keys reporting the same signature within 1.2 m share an encounter. A source qualifies for recall after more than 2.4 s of silence. The model sees up to six past encounters, with an outer storage window of 240 s. Local calls still convey only a bearing and strength. A second-hand turn creates no acoustic record or further call.

Each id has a deterministic sensitivity independent of role and profile. The mixed draw has three equally likely ranges, persistent (0–.055), gradual (.27–.52) and quick (.85–1). These describe how strongly walkers use what they have seen. They are experimental distributions, not extra movement rules. Set `memory.assign(id, value)` to override sensitivity, or omit the value to return to the draw. In the recall-only model zero leaves the original policy in control. Passing `{plasticity: .96}` at attachment applies a common sensitivity. The most recent scores, comparison counts and signed corrections are available as `expected`, `comparisons` and `adjustment` indexed by live track slot.

A flow reset clears past observations. A new slot owner gets its own history. The detached identity cache holds at most a second cast (minimum 24) in departure order. Configure memory before the first reading. Each caller provides its own estimate, inspection and optional signature.

## Excitement at a familiar sound

A second optional [network](sensitisation.py) learns how likely a related sound is to recur soon. The more recent matching encounters in the generator, the higher the chance of another burst. This prediction is separate from a judgement of whether it will lead to a find. The pair encoder uses only differences in sound, place and time. A second head estimates the benefit of a recurring stimulus from the current level, motion coherence, recency, inspection evidence and nearby calls.

```ts
import {RenewalNet} from './renewalNet.ts';

// Use this form at attachment to enable both models.
const memory = attachRecall(a, recallWeights, seed, {
  renewal: new RenewalNet(renewalWeights),
  excitement: 1,
  joining: 1
});
memory.setMotivation(1, 0); // Keep intrinsic excitement, remove extra reward for joining.
```

The reward for familiarity is a design choice. A skewed random draw concentrates this preference among a few walkers who discount past failures. The extra incentive to join is proportional to an actual aligned call and the listener's social affinity. A walker can therefore expect the site to be empty and still follow its neighbours. `excitement` and `joining` are common multipliers in [0, 1]. Setting both to zero recovers the recall-only controller. With this model attached, zero plasticity alone still permits excitement.

All three renewal fits used 4,800 batches of 640 examples. The same holdout and shuffled-history *procedure* is applied to a separate set of 32,768 histories. The output is an approximation. At full inspection the tested response retained 9.9–10.6% of its initial incentive. The complete controller dropped the direct track within 0.4 s in all 60 induced rejection tests. These stress tests give every walker the report at once, which is deliberately different from local inspection during free movement.

```sh
python train/attention/habituation/sensitisation.py scratch/recall
node train/attention/habituation/check.mjs
node train/attention/habituation/rejection.mjs
```
