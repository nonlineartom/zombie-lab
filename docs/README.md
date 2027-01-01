# Zombie Lab index

[Project overview](../README.md) · [Changelog](../CHANGELOG.md) · [Current results and limits](../STATUS.md) · [Training guide](HUNT_TRAINING.md)

Start with the question you need to answer. The [browser configuration](../web/src/huntPolicy.ts)
shows which models each scene loads. Some are available only in particular
scenes or behind a switch.

## Crowd behaviour

| Question | Start here | Implementation and evidence |
| --- | --- | --- |
| What can one zombie see, hear or remember? | [Local sensing](../evidence/swarm/flock.md) | [Sight and relayed sightings](../web/src/swarmFlock.ts) · [Footsteps](../web/src/swarmHearing.ts) · [Steering](../web/src/swarm.ts) |
| What makes nearby groups move together? | [District crowds](HUNT.md#district-crowds) | [Pack decisions](../web/src/hunt.ts) · [Calls](../evidence/hunt/rally.json) · [Crowd runs](../evidence/hunt/district.json) |
| How do individuals differ within a pack? | [Four roles](HUNT.md#four-ways-to-hunt) · [Changing the draw](HUNT.md#how-much-does-the-draw-matter) | [Personalities](../web/src/persona.ts) · [Single-role changes](../evidence/hunt/edit.json) · [Eight draws](../evidence/hunt/Eight_draws.html) |
| How do they move around one another? | [Route choices](../evidence/swarm/routes.md) · [Pressure and contact](../evidence/crush/contact-model.md) | [District motion](../web/src/crowdFlow.ts) · [Full-cast traffic](../evidence/hunt/traffic.json) |
| What happens as a walker comes closer? | [Transfer between simulations](../evidence/promotion/README.md) | [Slot ownership](../web/src/promotion.ts) · [District replay](../evidence/hunt/Pack_rush.html) |
| Can a false lead split the crowd? | [Attention study](#research-outside-main) | Experimental. The live district still prioritises an active sighting or memory over the footstep field. |

## Research outside main

**Crowd attention** · [Research branch](https://github.com/nonlineartom/zombie-lab/tree/research/crowd-attention/train/attention) · [Tested toolkit](https://github.com/nonlineartom/zombie-lab/tree/46b0bd7040310cc7db37c0c89d2c1295c3c68ac5/train/attention) · [Research changelog](https://github.com/nonlineartom/zombie-lab/blob/46b0bd7040310cc7db37c0c89d2c1295c3c68ac5/train/attention/CHANGELOG.md)

The experimental district walkers can switch attention while the original
target remains in sight. They use local sound estimates, personal memories
and nearby signals. An optional offline adviser compares possible
trajectories from a district snapshot. The browser on `main` loads none of
these research weights.

| What to explore | Study and evidence | Try it |
| --- | --- | --- |
| Who learns to ignore a repeated false alarm? | [Personal histories and local calls](https://github.com/nonlineartom/zombie-lab/blob/46b0bd7040310cc7db37c0c89d2c1295c3c68ac5/train/attention/habituation/README.md) · [Measured outcomes](https://github.com/nonlineartom/zombie-lab/tree/46b0bd7040310cc7db37c0c89d2c1295c3c68ac5/evidence/hunt/attention/habituation) | [The sixth alarm](https://github.com/nonlineartom/zombie-lab/raw/46b0bd7040310cc7db37c0c89d2c1295c3c68ac5/evidence/hunt/attention/habituation/Repeat_memory.html) |
| A Fast walker can be Obsessive or Impulsive. How does that change its response? | [Five attention profiles and 10,368 trials](https://github.com/nonlineartom/zombie-lab/blob/8d528a1951e0299fe9be2a0075bdd48243c0771d/train/attention/profiles/README.md#same-bodies-different-responses) | [Five ways to turn](https://github.com/nonlineartom/zombie-lab/raw/8d528a1951e0299fe9be2a0075bdd48243c0771d/evidence/hunt/attention/profiles/Five_profiles.html) |
| What happens after the sound stops? | [6,048 forty-second trials](https://github.com/nonlineartom/zombie-lab/blob/8d528a1951e0299fe9be2a0075bdd48243c0771d/train/attention/profiles/README.md#how-long-a-diversion-lasts) | [Distance and sight over time](https://github.com/nonlineartom/zombie-lab/blob/8d528a1951e0299fe9be2a0075bdd48243c0771d/evidence/hunt/attention/profiles/duration.json) |
| Can a widespread signal also draw in distant groups? | [1,000 and 6,000 walkers with obstacles](https://github.com/nonlineartom/zombie-lab/blob/8d528a1951e0299fe9be2a0075bdd48243c0771d/train/attention/profiles/README.md#transfer-to-the-whole-district) | [Moving a district](https://github.com/nonlineartom/zombie-lab/raw/8d528a1951e0299fe9be2a0075bdd48243c0771d/evidence/hunt/attention/guidance/District_trails.html) |
| Which path moves the intended group while limiting inward movement elsewhere? | [Path adviser and cautious setting](https://github.com/nonlineartom/zombie-lab/blob/8d528a1951e0299fe9be2a0075bdd48243c0771d/train/attention/guidance/README.md#reducing-unintended-movement) | [Run a new comparison](https://github.com/nonlineartom/zombie-lab/blob/8d528a1951e0299fe9be2a0075bdd48243c0771d/train/attention/guidance/README.md#compare-actual-routes) |

Download any recording and open it in a modern browser. In **The sixth
alarm**, follow #33 in Pack 01 as persistent callers go quiet. Try start
**92002** in **Five ways to turn** with the Instigators calling and muted.
In the district recording, start **58002** shows how two rankings can
trade off the number of diversions against how many other walkers move
inward. Each recording shows individual starts. The reports give the means.

**Earlier sound experiments** · [Original measured revision](https://github.com/nonlineartom/zombie-lab/tree/84ac9dfc616b7749f2c3ee29ee4e9593e329d4c2/train/attention)

- [Direct response](https://github.com/nonlineartom/zombie-lab/blob/84ac9dfc616b7749f2c3ee29ee4e9593e329d4c2/evidence/hunt/attention/summary.json) compares a moving trail, a repeated point and shuffled observations.
- [Social response](https://github.com/nonlineartom/zombie-lab/blob/84ac9dfc616b7749f2c3ee29ee4e9593e329d4c2/evidence/hunt/attention/groups.json) counts walkers that changed course without hearing the cue.
- [Feedback and false turns](https://github.com/nonlineartom/zombie-lab/blob/84ac9dfc616b7749f2c3ee29ee4e9593e329d4c2/evidence/hunt/attention/feedback.json) compares more responsive and more cautious observers on fresh starts.

## Models, checkpoints and training

| System | Where it runs | Training and saved weights |
| --- | --- | --- |
| Local swarm | District walkers | [Swarm recipe](../evidence/swarm/reproduce.md) · [Steering weights](../web/src/swarmWeights.ts) · [Pack weights](../web/src/packWeights.ts) |
| Pursuit and calls | Physical pack and district | [Recurrent trainer](../train/hunt/train.py) · [Steering](../web/src/huntWeights.ts) · [Rally](../web/src/rallyWeights.ts) |
| Speed and gait | Compatible bodies only | [Flat checkpoint](../train/runs/keep/hunt_rush_48M.pt) · [Terrain checkpoint](../train/runs/keep/hunt_dash_40M.pt) · [Export checks](../train/hunt/check_rush.py) |
| Cover | Optional search after loss of sight | [Search training](HUNT_TRAINING.md#finding-the-player-after-a-sighting) · [Search weights](../web/src/searchWeights.ts) |
| Adaptive roles | Optional four-body ambush | [Formation training](HUNT_TRAINING.md#assigning-four-personalities) · [Formation model](../web/src/formationWeights.ts) |
| Surges | Optional district and full-cast timing | [District weights](../web/src/pulseWeights.ts) · [Full-cast weights](../web/src/surgeWeights.ts) · [Timing test](../evidence/hunt/windows/test.json) |
| Contact | Physical bodies | [Hand policies](HUNT_TRAINING.md#three-hand-policies-and-the-original-reflex) · [Selector test](../evidence/hunt/counterfactual.json) |
| Locomotion and terrain | Individual bodies | [Body definitions](../model/characters.json) · [Training results](SECOND_CAST.md#results) · [Checkpoints](../train/runs/keep/) · [Browser bundles](../bundles/) |

**Replay only.** The two alternative Clever controllers are preserved for comparison.
Read why [burst timing](HUNT.md#when-should-clever-close-in) and [independent pace and lead](HUNT.md#does-clever-need-to-sprint-to-turn)
stayed out of the live policy before building on their saved results.

## Run and verify

- [Build and run the lab](../README.md#see-it-for-yourself) or [inspect a recorded encounter](../evidence/hunt/Pack_replay.html).
- [Start another training run](HUNT_TRAINING.md#run-a-second-experiment) from the selected weights. The [model map](HUNT_TRAINING.md#how-the-models-fit-together) lists update rates and input limits.
- [Repeat the release checks](HUNT_TRAINING.md#recheck-a-release). [Hunt verification](../web/scripts/check-hunt.mjs) and [Phase 2 verification](../web/scripts/check-handover.mjs) cover different stages of the lab.

## Recordings available on GitHub

| Subject | Published videos |
| --- | --- |
| Crowd movement | [Aftershock](../evidence/mobile/Zombie-Lab-Aftershock.mp4) · [Phone edition](../evidence/mobile/Zombie-Lab-Aftershock-Phone.mp4) · [Pack hunt](../evidence/hunt/Pack_hunt.mp4) |
| Timing and personalities | [Paired surges](../evidence/hunt/Yard_surges.mp4) · [Join the rush](../evidence/hunt/Join_the_rush.mp4) · [Role swap](../evidence/hunt/Role_swap.mp4) · [Four approaches](../evidence/hunt/Four_attacks.mp4) |
| Bodies and ground | [Lab tour](../evidence/cast2/Master_lab_tour.mp4) · [Terrain comparison](../evidence/cast2/Before_and_after.mp4) · [Second cast on rubble](../evidence/cast2/New_zombies_on_rubble.mp4) |

Earlier experiment notes also link to development clips in the original Mac
media library. Those paths work locally. A fresh clone includes the films
above, the measurements and the [instructions for repeating the experiments](PHASE_2_RECIPE_BOOK.md).

## Engine integration & optimization (`train/engine-26-terrain`)

| Subject | Documents |
| --- | --- |
| 26-body engine integration, before/after tables, INT8w/Lite & contracts | [Engine integration guide](ENGINE_INTEGRATION.md) · [`engine_export/README.md`](../engine_export/README.md) |
| Mid-tier PC crowd & destructible-world architecture | [Mid-tier PC optimization](MID_TIER_PC_OPTIMIZATION.md) |
| Chronological training, gating & verification log | [Engine train log](../ENGINE_TRAIN_LOG.md) |

## Earlier work

| Period | Reports and working notes |
| --- | --- |
| Original bodies | [Acceptance results](ACCEPTANCE_RESULTS.md) · [First recipes](PHASE_1_RECIPE_BOOK.md) · [Night log](../NIGHT_LOG.md) |
| District, piles and climbing | [Horde design](PHASE_2_HORDE.md) · [Experiments](PHASE_2_EXPERIMENTS.md) · [Recipes](PHASE_2_RECIPE_BOOK.md) · [Wall trials](../evidence/siege/pack-comparison.md) |
| Second cast | [Terrain and body changes](SECOND_CAST.md) · [Training log](../CAST2_LOG.md) |
| Historical handovers | [First](../HANDOVER.md) · [Second](../HANDOVER_2.md) · [Third](../HANDOVER_3.md) · [Fourth](../HANDOVER_4.md) |

## Keeping the index current

1. For a new experiment, record the question, baseline, seeds, results and
   limitations with the trainer. Save measurements under `evidence/`.
2. Link the study and its tested revision under [research](#research-outside-main).
   State which observations the model can actually use.
3. When behaviour on `main` changes, update its row, move the study out of
   research and add a dated [changelog](../CHANGELOG.md) entry. Mention
   whether the change is a default, an option or a recorded comparison.
