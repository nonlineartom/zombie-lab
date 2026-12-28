# Findings and recipe book, for the agent doing phase two

Written 28 December 2026, at the end of the night that finished phase one. You were not there; this is everything I would tell you over a coffee. Read it once in full, then keep it open. Numbers were measured unless marked *guess*.

Companions: [STATUS.md](../STATUS.md) (where it stands), [NIGHT_LOG.md](../NIGHT_LOG.md) (every run, failure and number, newest first), [critiques/](critiques/) (three full reviews by a film critic agent), [ACCEPTANCE_RESULTS.md](ACCEPTANCE_RESULTS.md).

## 1. What phase two is

Nobody has written a phase two plan. The only definition is in the original [HANDOVER.md](../HANDOVER.md): *after phase 1, revisit learned prone dragging, richer impairments, **tiny shared controllers**, and eventually **6,000 individual zombies**, with a separate model trained on the resulting poses and displacement for distant bodies.*

Prone dragging and impairments now exist. So phase two is **the crowd**. Confirm that with Tom before building: ask what he wants to see first (ten zombies round you? a street? a horizon full?). My proposal for the order is in section 7.

## 2. Tom's rules. They do not bend

- Physics and learned control only. **No motion capture, no animation, no scripted movement in play.** Placing a zombie when a scene (re)starts is fine; touching it afterwards is not.
- Very floppy necks, heavy heads struggling to stay up, eyes locked on the player.
- Stiffness and looseness in the right places. **No superhuman, spring-loaded rising.** Check it with `power.py` before every ship (gotcha 1).
- The legless one drags itself on its belly.
- Arms do the work of getting up.
- He is a film-maker. He judges by eye, on his phone. Send small inline clips, and look at the frames before you send them.
- Tell him when a number you gave him was wrong. It happened four times this night; each time saying so was right.

## 3. How it is built

```
bodygen.py --mesh-fit  ->  model/bodies/NAME.xml      9 to 15 parts (crawler 9, one-armed man 13), 14 to 26 motors, muscle limits
model/characters.json                                 who each zombie is (no training needed to change it)
zfast/zenv.c  (C, threads)  ->  zfast/ppo.py          training, 55-95k steps/s on the laptop, 60-70k on ogma alone
zlab/core.py                                          reference physics in Python (scoring, clips)
web/src/sim.ts + traits.ts                            the same physics in the browser
zfast/export.py -> bundles/ID/policy.json -> npm run build -> web/dist (port 4173)
```

**The three twins.** `zenv.c`, `core.py` and `sim.ts` implement the same laws: muscle force-speed, action filter, limp, and "tone" (loose spine, dead arms, knock-out after a fall, set-bent spine, `feeble`). Change one, change all three, then prove it:

```bash
cd train && zsh zfast/build.sh && for b in office_worker one_arm legless bloated_giant; do .venv/bin/python -m zfast.check_env $b; done
.venv/bin/python ../web/tests/parity_trainer.py        # must say: all 18 runs agree
```

**The controller** sees 117 numbers (75 for the crawler): own joints, touch, direction and distance of the player, the speed asked, and 11 context values (limb strengths, neck, lean, reach, vigour, rest heights, mass). It knows nothing of walls, other zombies or the past. 384-256 ELU network (the critic is 512-256), 50 decisions a second over 200 Hz physics. Sizes: 117 in, 26 out, 150,554 parameters; one-armed man 113 in, 25 out, 148,761; crawler 75 in, 14 out, 88,846.

**The urge** (`speed_request` in zenv.c, `SpeedRequest` in traits.ts and score.py; keep all three alike) surges, drags and stops the requested speed. It is the only "director" there is.

## 4. What we learned

### Worked, roughly by value

| Finding | Evidence |
| --- | --- |
| **Change the body before the reward.** Loose spine, dead arms until 1.9 m, motors at 8% for 0.7 to 2 s after a fall, a spine set bent: all looked right at once, untrained | Rise time 2-4 s to 4-7 s (film 4-9); arms 9-13 deg from hanging; 119 of 120 falls still recovered |
| **Traits are free.** Raising `lean` in characters.json did more for the stoop than two training rounds | At 06:10 the nine walkers leaned 4-14 deg; with the trait raised they leaned 9-16 at 08:12, seven of the nine on the same controller |
| **Copy a habit from another body.** No reward made the six standard zombies use their hands. Starting them from the giant's controller did | `train/recipes/giant_to_family.py`; hands 6-8% to 17-26% of the push in 36M steps. **Most of it was lost again** by the time they also walked well: see section 6, gotchas 1 and 2 |
| **Find the strength margin first.** If a tiny harness changes success a lot, it is strength, not skill | Giant: 0% alone, 73% with the harness at 0.25 (42M pilot). With 15% more muscle and noise 0.1 instead of 0.35: 11% to 95% in 7M steps |
| **Harness that weakens as it succeeds**, per environment, separate level for "as its own character" | Every zombie got up this way; before it, 0 of 20 |
| **Start loose, tighten slowly** (`--anneal`) | All-at-once rules gave lying still, buzzing, hopping |
| **Judge without training noise, on the page's own physics** | `trial.sh`, 30 s |
| **A sceptic with fresh eyes.** An agent told to judge "as a hard-nosed director, not a proud engineer", with frame strips and numbers, moved the work more than any metric | Three critiques |

### Failed. Do not repeat without a new idea

| Tried | What happened |
| --- | --- |
| Paying hands for bearing weight (`w_hands` > 0.3) | They stay down on all fours. Kept at 0.3 |
| Paying hands for lift, upward work, a planted foot, or fining an empty-handed kneel | Hand share stayed 6-8%. A habit that always works cannot be paid away |
| Weaker legs near the floor (`feeble` > 0.3) | They stop rising instead of using their arms |
| Fining steps (`c_stopstep`, `c_quick`) without exception | The recovery step was fined too: farmer 58 and nurse 37 falls in 200 walking bumps. `step_free` 1 plus more walking charges in training (`p_walkin` 0.55) brought that to 26 and 5; the live set is at 6 and 9 |
| Mirror training for lopsided characters | Learns symmetry; only use for symmetric bodies |
| Starting on walls (`p_wall`), scripted bumps (`p_bump`) | No gain against a proper control run |
| Paying for lean on the chest angle | They tuck the hips and lean back. Use `lean_line` (hips to neck) |
| Paying for a face "in shot" by multiplying (`in_shot` 1) | Once the face is hidden there is no slope back. Keep at 0.35 |
| Crawler: roll penalty + steeper chin target + leg grab together | Face back on the floor |
| Clawing pay (`w_claw`) | Never discovered: 0 pulls. See section 6 |

## 5. Recipes

**Judge any controller (always in this order)**

```bash
cd /Users/tom/CLAUDE/zombies/train
zsh judge.sh runs/NAME/latest.pt                       # the six: falls, walk, lean, stops, hands. 40 s when idle
zsh trial.sh runs/NAME/latest.pt "one_arm"             # any body
.venv/bin/python power.py BUNDLE office_worker,nurse   # peak W/kg as itself: stay under about 20
python3 ../web/tests/bumps.py office_worker,farmer BUNDLE    # falls in 200 walking bumps: under about 20 (live set: 2 to 10)
.venv/bin/python eye_view.py out.jpg --ck runs/NAME/latest.pt,runs/keep/final2_40M.pt --bodies nurse,farmer    # what the player sees. LOOK. Paths need a folder in them
.venv/bin/python clip.py BUNDLE --body farmer --fallen up --seconds 9 --out x.mp4   # side view. LOOK
```

`BUNDLE` is a folder in `bundles/`. For a trial, export with `--id dev_x` and put a file called `HIDDEN` in it so the page never lists it. `judge.sh` leaves its controller behind as the hidden bundle `dev_j`, so `BUNDLE` can be `dev_j` straight after it; for the same reason never run two `judge.sh` at once. For any other body:

```bash
.venv/bin/python -m zfast.export runs/NAME/latest.pt --id dev_x --speed 0.7 --neck 0.3 --lurch 0.5 && echo h > ../bundles/dev_x/HIDDEN
```

**Start, watch, stop**

```bash
zsh start.sh NAME --init runs/keep/final2_40M.pt --reset-std 0.15 --level 0.02 --level-chr 0.03 \
  --bodies office_worker,nurse,builder,hoodie_teen,farmer,hoodie_premium --envs 2040 --threads 13 --ent 0 --std-min 0.06 --keep 1 \
  --env '{"w_lean":4}' --anneal '{"c_quick":[8,12,2,20]}'
zsh watch_runs.sh 15 "laptop runs" "ogma runs"         # returns after 15 min or when one stops
echo '{"env":{"c_quick":14}}' > runs/NAME/control.json # live change; wins over the schedule
kill $(cat runs/NAME.pid)                              # saves first
```

The numbers in `--env` and `--anneal` only show the form: `final2_40M.pt` already has `w_lean` 4.5 and `c_quick` 17. Leave both out to carry on as it is, and read the current values from the bundle's `meta.env_params` before you override anything. `--hidden` is ignored with `--init`: the checkpoint's own shape wins.

`--init` also inherits the old run's settings; `--env` only overrides. `--keep 1` keeps every 10M save: **always use it in the last rounds**, the best moment is rarely the last (section 6, hands).

**Ship**

```bash
.venv/bin/python -m zfast.export runs/keep/X.pt --id family_preview --label "Standard zombies" --speed 0.7 --neck 0.3 --lurch 0.5 --make-current
cd ../web && npm test && npm run build && node tests/floor.mjs && zsh tests/accept_all.sh
```

**A new zombie.** The folder name is the zombie's id everywhere, and the page only draws zombies that have a folder in `assets/zombies/`. From `train/`:

```bash
.venv/bin/python rig_recentre.py ../assets/zombies/NAME/NAME_rigged.glb ../assets/zombies_fit/NAME/NAME_rigged.glb
.venv/bin/python bodygen.py --mesh-fit ../assets/zombies_fit/NAME/NAME_rigged.glb
.venv/bin/python body_check.py NAME
```

Then a line in `model/characters.json` and a name in `web/src/roster.ts`; train from the nearest existing controller with `--level 0.3`. If its limbs were always at full strength before, run `open_inputs.py` first (gotcha 6).

**Teach a new way of moving:** find or make one body that does it, transfer (`recipes/giant_to_family.py`), let it learn to rise with a loose rule set, then bring back the *other* rules in groups, judging the habit after each (`recipes/hands_stage2.py`). Never bring everything back at once.

**Diagnose "it will not learn X":** `stages.py` (where in the rise it fails), then `EXTRA='{"strength":1.1}'` (is it strength?), then `nonoise.py --noise 0,0.1,0.2` (is it noise?), then film it. Only then touch rewards.

**Film** (this is how the one-minute film was made; about a minute and a half in all)

```bash
cd /Users/tom/CLAUDE/zombies/web
node tests/live/shots.mjs http://localhost:4173/ ../evidence/film/takes farmer,hit,crawler   # real keys, the page's own recorder
cd ../evidence/film && ../../train/.venv/bin/python make_film.py                            # cuts by cut.json
```

`cut.json` lists each shot: take, in-point, length, crop, caption. This ffmpeg cannot draw text, so captions are made as pictures. Single clips: `web/tests/live/floor_clip.mjs`, `record.mjs`. For the phone: 720 to 960 px wide, faststart, about 5 MB or less.

## 6. Gotchas

1. **I shipped superhuman strength, and it was live for about twenty minutes** (08:56 to 09:17 on 28 December). The hands-first set trained with `feeble` -0.5 (legs and back 1.5 times stronger while the hips are low) and without slow muscles (`vig_muscle` 0). It looked slow and heavy, passed every test I had, and peaked at 25-26 W/kg at full strength, where the set before it peaked at 14-16. No test caught it, because none measured power as part of shipping. **Run `power.py` before every ship.** What the pieces do, untrained:

   | Set | Falls it got up from (six zombies, 20 each) | Peak power |
   | --- | --- | --- |
   | `feeble` -0.5, normal muscles (what I shipped) | 120 of 120 | 25-26 W/kg at full strength |
   | `feeble` -0.15 | 118 of 120 | 22 |
   | `feeble` 0 | **67 of 120** | 21 |
   | `feeble` -0.5, slow muscles (`vig_muscle` 0.4) | 120 of 120 | 15-17 as themselves, teenager 23, but the office worker fell at 69 of 200 walking bumps |
   | the last row after 40M more steps (**live now**) | 120 of 120 | 15-18 as themselves, teenager 22 (worst 26) |
   | the earlier set, for comparison | 120 of 120 | 10-13 as themselves, teenager 16 |

   So the live set **still leans on 1.5 times leg and back strength near the floor**. Slow muscles cap the power; they do not remove the extra strength. Getting rid of `feeble` -0.5 without losing the rises is unfinished work, and the teenager is still too springy.
2. **Hands fade.** At 36M steps the hands did 17-26% of the push, at 39M 13-17%, with the walking rules back 9-13% at 50M and 5-12% at 104M. The live set does **8-11%, against 6-11% for the earlier set**: a small gain in share. The clearer gain is how hard they lean on their hands at the peak (46-58% of body weight, was 34-48%). The best hands are in `runs/keep/hands_u3b.pt`, which cannot walk well. Save often, pick the moment, and stop.
3. **The training log lies both ways.** Noise shakes stuck zombies loose (too good) and trips strong slow ones (too bad: the giant 1 of 100 at noise 0.35, 49 without). `nonoise.py` itself was unfair until it skipped the first, shortened episodes.
4. **20 trials hide a 15% fault.** Use 200 for walking bumps. And try a trait before more training: 40M steps took the office worker from 69 falls to 34, then raising his bad leg (`l_leg`) to 0.7 took him to 9 in a minute.
5. **Measure what the eye sees.** Chest tilt said they leaned; the critic saw them leaning back.
6. **An input that never moved in training is poison.** The normaliser's width is near zero, so any new value explodes. The page clamps to the trained range, which hides it.
7. **Rewards that multiply to zero have no way back.** Add a slope everywhere the zombie can wander.
8. **Bodies and controllers belong together.** After changing `model/bodies/X.xml`, do not build the page until its controller has been retrained or re-tested.
9. **Run names are for ever.** `start.sh` refuses a used name; ogma has its own list. Three times a run "started" and did not.
10. **`npm run build` ships whatever is in `web/src`**, including another agent's half-finished file. Ask, or wait.
11. **`clip.py` and `eye_view.py` paint the man in a hoodie's head blue.** Only there; the page is right. Do not send those frames.
12. **Resets differ:** page falls, trainer falls and limp heaps are three different tests with different success rates. Say which.
13. **The player's body keeps a fallen zombie down.** Step back, or it looks broken.
14. **Speeds are clamped** to the trained range times body size; a slider can ask for less than you get.
15. **Load ruins timing.** Agents running tests next to training reached a load of 159. Two heavy jobs at most.
16. **Scratch folders vanish on reboot.** Anything worth keeping goes into the project the same hour.
17. **A controller only fits the bodies it was trained on, and the tools do not warn you.** `trial.sh` ran the family controller on the one-armed man without complaint; he just lay on the floor. The six standard zombies share one; the other five have their own.
18. **A test can be wrong too.** Softer falls broke two sound checks that assumed every fall ends with a hard thud. I loosened them (`web/tests/sound.mjs`: a fall now passes with one hard landing or four soft ones; a fall may spare the head). If you change how they fall, look there first, and be suspicious of my loosening.
19. **Not yours:** `assets/zombies/` sources, `tools/premium_head.py`, `.env`. No git repository exists; copy before you cut (`archive/`).

## 7. Phase two: the crowd. Proposed order

Measured on this laptop, one zombie, one core, per second played: **14.5 ms** in all (crawler 7.8), of which about 5 ms is the controller (0.10 ms a decision). So at best 60 to 70 full zombies fill one core *before* they touch each other, and contact between bodies will cost more. 6,000 cannot be full physics; the brief already says so.

| Step | Do | Done when |
| --- | --- | --- |
| 0 | Agree the picture with Tom | One sentence and a reference frame |
| 1 | **Two zombies in one world.** Contact between them, both chasing. They have never met another body: expect falls, and no sense of a neighbour. Give the urge a little steering away from neighbours first; a learned neighbour input only if that fails | 10 minutes, no blow-ups, 18 of 20 arrive |
| 2 | **Ten near ones** in a web worker or WASM threads, physics at 200 Hz, controllers batched | 60 pictures a second on this laptop |
| 3 | **Tiny shared controller.** Distil: record the big controllers on the page's physics (with falls, bumps, all characters), train 64-64 to imitate, then a short PPO polish. The 11 context inputs already let one network play six zombies | Same judge.sh numbers at a tenth of the cost |
| 4 | **Middle distance:** same bodies at 100 Hz physics and 25 Hz control, no hands or necks (*guess*: a third of the cost). Needs its own parity test | Nobody notices the change at 15 m |
| 5 | **Far:** a small model trained on recorded poses and travel of the real ones, drawn as instanced skins. This is *learned from our physics*, so it stays inside Tom's rule, but show him before relying on it | A horizon that shuffles and never repeats |
| 6 | **Hand-over between levels** when one falls, is hit or comes near | No visible pop |

**Nothing logs poses yet.** The recorder's traces and the `acceptance.mjs` log hold positions, forces and up/down only. Record data for steps 3 and 5 early by adding, in `World.tick` of `acceptance.mjs` once per decision, a copy of `sim.data.qpos`, the vector from `sim.observe()` and the action from `policy.act()`.

**Step 1, how to put a second zombie in a world.** One of my checking agents did this in a scratch script: the merged world compiled, stepped for a second, and the two bodies touched. Nothing beyond that is proven. Today's `Sim` cannot drive it unchanged.

- *The world file:* build the XML as text. From the second body take the `<body name="pelvis">` tree, the `<exclude>` lines, the `<actuator>` lines except `a_player_*`, and the `<sensor>` lines. Add the **suffix** `_2` to every `name`, `joint`, `site`, `body1` and `body2` (not a prefix: `sim.ts` reads the limb from letters 3 and 4 of a motor's name), and paste them into the first file's sections. Drop any `<keyframe>`. Contact settings need no change.
- *`sim.ts`:* give `Sim` a suffix for its names (`pelvis`, `root`, `head_ref`, `chest`), a first-motor offset (28 for a zombie behind a 26-motor one, since the player's two motors sit between them) and a first-sensor offset (10), wherever it now counts from 0. Split `step()` into drive and muscle limits per zombie and **one** `mj_step` per world. `place()` must reset only its own joints.
- *Prove it in Node first:* copy `World` from `web/tests/acceptance.mjs` into a new `web/tests/two.mjs`, with two `Sim`s on one model, each with its own `Traits` and `SpeedRequest`.
- *The page:* `main.ts` holds one `sim`. `physicsStep` must set actions for each zombie and step once, and `buildStage` needs a skin per zombie. The merged file will be marked `stale`, because its fingerprint is not the trained one; that is expected.

**Step 2:** the threaded MuJoCo is already installed as `@mujoco/mujoco/mt`. Browsers load it only if the page is served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, which `web/vite.config.ts` does not set. Untested.

**Step 3:** there is no distilling script. It must write a full checkpoint in the form of `save()` in `ppo.py` (`net`, `rms`, `prms`, `ret`, `args` with `hidden` "64,64" and its `hidden_v`, `env_params`, `bodies`, `steps`, `levels`), and the polish then starts from that file. A 64-64 network has 13,402 parameters, about an eleventh of today's.

## 8. Open faults, with where I would start

1. **The grab does not pull.** The elbow request sits pinned past its stop, so exploration never bends it. Start from a pose with the hands on the player and the elbow bent (like `p_bear` for rising), short episodes, loose rules. A scripted reflex works (`docs/patches_not_merged/claw_reflex_untrained.py`), but Tom must decide: it is scripted.
2. **They step too fast** (104 to 135 a minute, film 60 to 95). Long steps need hip strength and balance on one leg; try slower `speed` per character first.
3. **Mutant and stalker** have not had the hands-first transfer (the stalker already uses his hands, 19%; the mutant's first try waved his arms, `runs/keep/hands_start_mutant_arm.pt`).
4. **The giant** barely leans, and one man seldom floors him.
5. **Corners.** The controller cannot sense walls. A wall-distance input would change every twin and every controller: do it together with a neighbour input in phase two, not alone.
6. **Sound** has never been heard by a person.
7. **Extra strength near the floor** (`feeble` -0.5) and the springy teenager: gotcha 1.

**Decisions that are Tom's, not yours:** the picture for phase two; whether a clawing reflex counts as scripted.

**Decided by Tom, 28 December 2026:** the page keeps the new hands-first set (`final2_40M.pt`) as the standard zombies. He was told they use 1.5 times leg and back strength near the floor, and chose them for the deeper stoop and the harder use of their hands. Do not swap them back or remove `feeble` without asking him. His rule against springy, superhuman rising still stands, so keep peak power at or below today's (15 to 18 W/kg, teenager 22).

## 9. What is where

| | |
| --- | --- |
| Shipped controllers | `train/runs/keep/`, by time; the newest line in NIGHT_LOG says which is live |
| Hands-first family line | `giant_g2.pt` > `giant_g4.pt` > `giant_as_family.pt` > `hands_u3b.pt` (best hands) > `hands_first_50M.pt` > `hands3_110M.pt` (too strong, do not ship) > **`final2_40M.pt` (live)** |
| Older bodies | `model/bodies_v1`, `bodies_v2`; controllers from before 23:01 on 27 December do not fit today's bodies |
| Reviews by agents | `docs/critiques/`; read any workflow's results with `python journal.py WORKFLOW_ID` |
| Patches tried, not merged | `docs/patches_not_merged/` |
| Second machine | `ssh ogma`, `~/zombie-lab/train`; rsync `zfast zlab` and `model`, then `zsh zfast/build.sh` there |

Every setting is one line in the `PARAMS` list at the top of `zenv.c`, with a comment where the name does not explain itself (157 of them). The exact settings of any controller are inside its checkpoint (`env_params`) and its bundle (`meta.env_params`).
