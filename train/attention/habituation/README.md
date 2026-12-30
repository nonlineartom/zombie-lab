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
