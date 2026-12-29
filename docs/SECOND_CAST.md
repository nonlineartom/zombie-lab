# The second cast: fifteen new bodies on broken ground

28 to 29 December 2026. Five ordinary people and ten wild cards, made in one evening and trained overnight on an M5 Pro MacBook and an M6 Mac mini. The running notes are in [CAST2_LOG.md](../CAST2_LOG.md).

## Results

You stand still 3 to 6 m away on a random mix of ground. Share that get within arm's reach in 30 seconds, no help, pieces collapsing (`train/reach.py`, about 106 attempts per cell, so give or take 5 to 10 points):

| | 40% difficulty | 80% | 100% | Peak power getting up, W/kg | Hands' share of the push |
| --- | --- | --- | --- | --- | --- |
| Big head | 90% | 89% | 81% | 15 | 18% |
| Husk | 93% | 88% | 85% | 16 | 23% |
| Runner | 94% | 88% | 82% | 19 | 4% |
| Bride | 93% | 86% | 73% | 15 | 4% |
| Riot officer | 92% | 84% | 69% | 15 | 5% |
| Armless man | 91% | 83% | 75% | 15 | none |
| Two heads | 92% | 82% | 71% | 13 | 7% |
| Scythe | 91% | 81% | 73% | 15 | 9% |
| Stilt | 92% | 80% | 70% | 20 | 8% |
| Chef | 87% | 75% | 60% | 12 | 4% |
| Knuckle brute | 79% | 64% | 42% | 18 | 8% |
| Old woman | 71% | 58% | 44% | 10 | 4% |
| Ball | 78% | 58% | 42% | 13 | 15% |

The two crawlers are too slow for that test. On `train/terrain_eval.py`, which asks for half the requested distance or a touch, the one-legged soldier makes it 79% of the time at 25% difficulty and 72% at 75%. The half crawler makes it 54% on almost flat ground, 45% at 25% and 31% at 50%.

- **Power.** The house limit is about 20 W/kg, so that nothing springs up like a gymnast.
- **Getting up on rubble within 20 seconds:** big head 100%, runner, brute and armless man 99%, stilt 94%, ball 90%, one-legged soldier 87%, half crawler about 75% on gentler ground.
- **In the page's own physics** (`web/tests/ground_reach.mjs`, 24 layouts, 15 seconds): runner on blocks 92%, flat-floor version 50%. Armless man on mixed ground 92%, flat-floor version 13%.

At 100% the tallest pieces stand 0.62 of the resting pelvis height. The slider in the page sets every piece to that difficulty, while a training world draws between 35% and 100% of it, so the page is a little harder at the same number.

## The ground

`t_*` in [zenv.c](../train/zfast/zenv.c), and [terrain.ts](../web/src/terrain.ts) for the page.

- 36 boxes per world, sunk to different heights and tilted: broken slabs, blocks, rubble mounds, low walls, or all of them. Pieces left behind come round again ahead.
- Every few seconds one near the zombie collapses or heaves up. A quarter are loose, and sink and tip when stood on.
- **What a zombie feels:** 35 heights around and ahead of it toward the player, spaced by leg length, plus eight close ahead of each foot (each hand, for a crawler). All are relative to a smoothed height under the body, and every other height it uses is too.
- **Difficulty** goes up when a world is crossed and down when it is not, separately for each kind of ground.
- A flat-floor network can be widened with `--terrain 1`. It starts blind to the new inputs and behaves as before until it learns to use them.

## What we learned

**Measure the body before blaming the training.** Four times something refused to learn, and four times the body could not do it:

| Stuck on | Measured | Fix |
| --- | --- | --- |
| Ball and big head could not get up | Hips or spine at 0.7 to 0.9 of the torque the pose needs (`margins.py`) | Muscle in proportion to the trunk, `PROPORTION` in `bodygen.py` |
| Half crawler barely moved | One arm pulled 0.92 of his drag; the first crawler's pull 1.4 each | Stronger arm, `PULL` |
| Nobody climbed blocks, whatever the reward | One leg could push up from a step of only 4 to 8 cm (`step_height.py`) | Hips and knees 1.4 times as strong and a quarter slower, `CLIMBS`: 9 to 17 points better on tall blocks, no springier |
| Husk looked springy | 4.5 times the hip strength he needed | Cut to normal |

The ball then still needed skill: more muscle changed nothing, but starting a third of his attempts on all fours did it. `strength_probe.py` tells the two apart in a minute.

**Also worth keeping**

- **Remove borrowed strength slowly.** The networks inherited 1.5 times leg and back strength near the floor. Taken away in three steps over two hours, nobody lost the ability to rise and peak power fell by about a quarter.
- **Ask a fair question.** An early score counted zombies as failures when the player had walked away. Film the failures before believing a number.
- **Restarts cost skill** for 20 to 60 minutes. Several in a row look like a plateau.
- **Check rewards for bodies they were not written for.** A one-armed crawler was fined for every pull, because the other hand had not landed in between.

**Tried, no gain**

- More practice on blocks and walls alone, before the legs were fixed.
- A reward for clambering in any posture (`w_clamber`): a little better on walls, nothing on blocks. Kept.
- Raising the crawlers' starts on their backs, with more exploration: they right themselves exactly as often.
- Weaker legs near the floor to bring the hands in (`feeble` 0.18): the hands did no more. **Still open.**

## Make another

```sh
# 1. Picture, then model and rig. Needs a Meshy key in .env; the Codex CLI draws the picture
zsh tools/codex_concept.sh NAME "description" assets/zombies/_cast2/NAME_concept.png
zsh tools/newkey.sh python3 tools/meshy_cast2.py model NAME     # add NAME to its list first, then: rig NAME

# 2. Look at the skeleton. Missing limbs are usually wrong: see tools/fit_cast2_rigs.py
cd train && .venv/bin/python rig_xray.py out.png ../assets/zombies/NAME/NAME_meshyrig.glb

# 3. Body, checks and strength
zsh ../tools/build_cast2.sh NAME
.venv/bin/python body_check.py NAME && .venv/bin/python margins.py NAME && .venv/bin/python step_height.py NAME

# 4. A character in model/characters.json, a name in web/src/roster.ts, a seed in seed_cast2.py. Then train
zsh start_cast2.sh 3 NAME                                       # flat, with help
zsh start_terrain.sh 1 3 NAME=runs/c1_NAME/latest.pt            # onto broken ground
zsh watch_cast2.sh 0                                            # every run, one line each

# 5. Judge
.venv/bin/python reach.py runs/t1_NAME/latest.pt NAME
.venv/bin/python recover.py runs/t1_NAME/latest.pt NAME .6
.venv/bin/python power.py BUNDLE NAME
```

**Eyes** are fitted to the painted eyelids. Measure them with `tools/face_grid.py` and `tools/face_axes.py`, add the numbers to `web/src/gaze.ts`, and run `node web/tests/eyes_cast2.mjs`.

**On a laptop**, run `train/power_governor.sh` beside the training. Six runs drew 17 W more than a 120 W charger supplies, while macOS still said "charging".

**Three implementations must agree:** `zenv.c`, `zlab/core.py` and `sim.ts`. After touching one, run `python -m zfast.check_env BODY` for flat ground, and `web/tests/terrain_parity.mjs` with `train/terrain_parity.py` for uneven ground.

## Next

1. Hands that push. Try a body change: longer arms, a heavier trunk, or a spine that cannot fold as far.
2. The first eleven on broken ground, with the same `--terrain 1` route.
3. The new fifteen in the crowd: places, gait samples, spacing and climbing data are still fitted to the first eleven (`crowdCast` in `roster.ts`).
