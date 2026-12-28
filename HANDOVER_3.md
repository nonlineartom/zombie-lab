# Handover 3: the night of 27 to 28 December 2026

For whoever continues. `STATUS.md` says where things stand; `NIGHT_LOG.md` is the full record with every number, failure and reason, newest first; `README.md` is for playing. This page is the short version; **`docs/PHASE_2_RECIPE_BOOK.md` is the full findings report, recipes and gotchas for phase two.**

## What Tom asked for, in his words

- Zombies that chase, get knocked back, fall and get up **by physics and learned control only**. No motion capture, no animation, no scripted movement in play.
- "Very floppy rubber necks and heavy heads that struggle to stay upright"; separate eyes (the man in a hoodie) locked on the player while the head wobbles; "stiffness and looseness in all the right zombie places"; no "spring loaded zombies that fire themselves upright with superhuman strength".
- The legless one "pulls itself along on its belly rather than hopping about on its stump".
- Arms and hands with real weight that do the work of getting up; bent knees; asymmetry; rocking forward.
- Clips for his phone: posted inline, small, H.264 baseline.

## How it fits together

| Part | Where |
| --- | --- |
| Bodies | `train/bodygen.py --mesh-fit` measures the solid mesh and writes `model/bodies/*.xml`. The giant's motors and the crawler's neck have their own rules there |
| Personality | `model/characters.json`: strengths, neck, lean, reach, vigour, speed, lurch, and the dead-weight values `spine`, `slack`, `side`, `stir`. Changing these needs no training and has often been the best fix |
| Trainer | `train/zfast/zenv.c`: physics, rewards, scripted player, in C. Every setting is a named parameter: `--env '{"name":v}'`, `--anneal '{"name":[from,to,startM,endM]}'`, live through `runs/NAME/control.json` |
| Three twins | `zenv.c`, `train/zlab/core.py`, `web/src/sim.ts` hold the same physics laws and must stay equal. Prove it after any change: `python -m zfast.check_env BODY` and `web/tests/parity_trainer.py` |
| Start and watch | `zsh start.sh NAME ...` (refuses a used name), `zsh watch_runs.sh MIN "laptop runs" "ogma runs"`. Killing a run saves it first |
| Ship | `python -m zfast.export CKPT --id family_preview --label "..." --make-current`, then `npm run build` in `web/`. Port 4173 serves `web/dist` |

## Judging a controller (in this order)

1. `zsh trial.sh RUN.pt "body body"`: 20 real falls each, walking rhythm, lean, stops. About 30 s, played exactly as the page plays it, without publishing.
2. `python3 web/tests/bumps.py BODY BUNDLE`: falls in 200 walking bumps. 20 tries hide the problem.
3. `train/eye_view.py`: what the player sees at arm's length. `train/clip.py`: side view. Look, do not only measure.
4. `train/nonoise.py RUN.pt [--full]`: rises without training noise. The training log can mislead both ways.
5. `web/tests/falls.py`, `floor.mjs`, `wall.mjs`, `sway.mjs`, `gait.mjs`, `acceptance.mjs`; `npm test` runs the main set.

## Lessons that cost hours

- **Physical changes beat rewards.** Loose spine, dead arms, knock-out after a fall, set-bent spine, a weaker knee: each worked at once. Paying for the same look failed or was gamed.
- **A habit that works cannot be rewarded away.** Six attempts to get hands used in rising failed (pay for load, for lift, for upward work, weaker legs, planted-foot rules, a fine for kneeling empty-handed). Starting from a controller that already had the other habit (the giant's) worked in half an hour.
- **Check the strength margin before training.** The giant learned nothing for hours because he was 10 to 15% too weak to unfold; with that fixed and training noise at 0.1 instead of 0.35 he went from 11% to 95% in 7M steps.
- **An input that never moved in training is poison later** (normaliser width near zero). `train/open_inputs.py`.
- **Punish nothing that also saves it.** Fining steps while hands touch the player taught them to topple at a walking bump. Now `step_free`.
- **Never pay for a hand merely resting on the floor.** They stay down.
- **Start loose, tighten slowly** with `--anneal`; low noise at the end.
- **Measure what the eye sees.** Chest tilt said 9 to 18 degrees of lean; hips to neck they were leaning back.

## Not mine; leave alone

`assets/zombies/` sources and `tools/premium_head.py` belong to another session. `.env` holds keys: never print it. There is no git repository.

## Open, in order of what a viewer would gain

See the end of `STATUS.md`.
