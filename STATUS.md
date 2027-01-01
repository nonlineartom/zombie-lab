# Zombie Lab status

[Project index](docs/README.md) · [Changelog](CHANGELOG.md) · [Research outside main](docs/README.md#research-outside-main)

## Engine-ready 26-body terrain & export · 1 January 2027

[Integration guide](docs/ENGINE_INTEGRATION.md) · [Export package](engine_export/README.md) · [Mid-tier PC optimization](docs/MID_TIER_PC_OPTIMIZATION.md) · [Training log](ENGINE_TRAIN_LOG.md)

Branch `train/engine-26-terrain` delivers a self-contained, hash-verified [`engine_export/`](engine_export/) package (~31 MB, zero `.pt` files) plus zero-dependency C11/C++17 [`engine_sdk/`](engine_sdk/) covering all **26 bodies**, **17 unique 50 Hz locomotion policies + 2 pursuit policies (`hunt_dash`, `hunt_rush11`) = 19 total 50 Hz nets**, **28 portable 5 Hz / contact / attention brains (`75,329` params; `brains/brains.zbrn` `296.89 KB FP32`, incl. morphology-conditioned `WindowNetV2`; `TrailAdvisor` excluded)**, and **26-body LOD/promotion banks** (`lowFrames = 0` across all 26).

- **Option A humanoid split:** retained `cast2_people5` + `hunt_dash` (5 Cast-2 people) and promoted `engine_humanoid11` + `hunt_rush11` (6 Cast-1 humanoids + universal zero-shot reskin base `#27+`). Cast-1 `any 1.0` reach rose from 10–43% (flat) to 41–81%; `legless` climbed `70/52/46% → 77/69/60%`.
- **Cast-2 & Phase 2 Wave B1 polish:** promoted `knuckle_brute`, `one_leg`, `half_crawler`, `big_head`, and **`e2_ball` → `cast2_ball`** (`49.22% → 54.33%` 9-cell reach, `+5.11 pp`, `walls 1.0: 21→38%`, `rec 0.6: 90→92%`, `13 W/kg`); retained `tiny_husk`, `armless`, `scythe_arm`, `stilt_legs`, `two_heads`. Retired hands-first shaping (`e2_hands_v2` reward-hacked `zenv.c:1203`; `e1_hands_humanoid11` missed `reskin_probe.py` by 1 pp).
- **INT8w & Lite distillation:** all 19 teacher nets quantized to `zlab-int8w-v1` (`100–173.5 KB`, `max_err(exp2_p3) <= 0.02690`) and distilled via terrain-DAgger (`35.5–71.5 KB` INT8w). **13/19 passed strict `dr=0` gates** (20/26 bodies on `policies_lite/` incl. all 4 shared nets + `one_arm`, `stilt_legs`, `one_leg`); 6/19 route to `policies_int8w/`. Active mixed track: **`1.69 MiB` (`1,773,056 B`)**.
- **Verified:** `engine_sdk/` `make test` (**5/5**, incl. C++17 compat, 38/38 INT8w, 26/26 brains, heightfield, 10k horde `1.02–1.58 ms/f` 1T `drift=0.0`), `verify-engine-export.mjs` (`ok: true`, 201 files), `check-attention-handoff.mjs` (`maxSwitchDrift=0`, `1.30 ms/tick`), `check_env.py` (9/9 OK), `terrain_parity` (6/6 OK), `ground_reach.mjs`, `web` build / `test` / `test:hunt` all exit `0`. Static `web/public/crowd-walk.bin` and `evidence/promotion/promotion.bin` remain untouched.

## Pack hunt · 30 December 2026

[Play and compare](docs/HUNT.md) · [Training and checkpoints](docs/HUNT_TRAINING.md) · [55-second film](evidence/hunt/Pack_hunt.mp4) · [Two roles swapped](evidence/hunt/Role_swap.mp4) · [Wild pack with Surges](evidence/hunt/Join_the_rush.mp4) · [Earlier paired rush experiment](evidence/hunt/Yard_surges.mp4) · [Four attacks](evidence/hunt/Four_attacks.mp4) · [Offline replay](evidence/hunt/Pack_replay.html)

The browser now has four personalities on all 26 bodies. **Mixed** balances the roles. **Wild** gives nearby groups a shared tendency. **U** changes the draw on the same ground. **Shift+U** varies the individuals while keeping the roles, and **R** repeats a draw. The four-body ambush can also sample an **Adaptive** formation. The full cast has optional [neural Surges](http://localhost:4173/master.html?scene=full-hunt&hunt=wild&seed=871315127&view=close&who=12&surges=1). **Z** switches the timing network on and off. The district has its own **Surges** mode and supports 6,000 zombies with up to 23 using the full body simulation at a time.

Training and evaluation for Pack hunt ran on the M6 Mac mini. The two pursuit actors are [48M on flat ground](train/runs/keep/hunt_rush_48M.pt) and [40M on terrain](train/runs/keep/hunt_dash_40M.pt). Use `npm --prefix web run hunt:seeds -- results/initial` to extract the other trained policies. The [training guide](docs/HUNT_TRAINING.md#run-a-second-experiment) covers warm starts.

Against a simulated evasive player, the share of four-body chases with a damaging hit rose from 41.4% to 73.1%. Falls rose from 0.18 to 0.53 per chase. In the 26-body yard, mean HP lost rose from 39.61 to 49.87 over 16 seconds, with fewer falls than the original pursuit. The [release audit](web/scripts/check-hunt.mjs) reproduced 25 measurements across all 4,160 saved chases. The live role editor matched all 66 contacts in the four recorded office-worker chases. These checks cover the tested M6 and Chromium setup.

In [1,600 additional layouts](evidence/hunt/windows/test.json), neural Surges raised the rate of nearby paired rushes from 9.55% with solo timing to 17.10% with shared timing. The first attacker changed on 751 of 1,537 starts where both versions hit. Compared with usual pursuit, shared timing added 0.58 falls per pack and reduced mean damage by 0.82 HP. The Wild subset added 0.69 falls. The game starts with Surges off.

The [contact audit](evidence/hunt/windows/attacks.json) matched all 9,600 timing chases. Shared timing raised the number of layouts where both runners hit within four seconds of a joint rush from 55 to 77 out of 1,600, compared with solo timing. With shared timing a second zombie damaged the player during 3,161 of 7,149 completed parry or shove recoveries. The comparison with usual pursuit was inconclusive for damage during recovery.

The [eight-draw view](evidence/hunt/Eight_draws.html) covers 2,400 more chases. At usual pace the first attacker changed in 46.6% of comparisons between draws with all 26 roles fixed and in 54.5% with roles reshuffled. Both figures require damage in both draws. On Wild layout 44, with Surges on, seven different zombies strike first across eight draws of the same lineup.

The offline replay includes 130 layouts. **Join the rush** shows the last pace decision for any runner, all three forecasts and who got through while the player recovered from a parry or shove. Select **Yard surges** to compare two runners over the same four seconds in two versions of a chase. **Edit one role** holds 25 of the 26 assignments fixed. **Swap roles** offers all 24 arrangements in a four-body ambush. **Clever choices** and **Pace and lead** show a pursuer deciding whether to accelerate or change course. Use the arrows to step through its forecasts and **First hit** to see whether it reached the player.

## Second cast and master lab · 29 December 2026

[README](README.md) · [How it was done, results and what is next](docs/SECOND_CAST.md) · [Film](evidence/cast2/New_zombies_on_rubble.mp4)

Twenty-six zombies, eleven of the networks trained on broken, collapsing ground. `web/master.html` brings every zombie, every kind of ground and the crowd scenes together. Training is stopped; the shipped checkpoints are `train/runs/keep/cast2_*.pt`. Open: hands, the brute and ball at tall walls, the half crawler on bumps, the first eleven on rubble, the new cast in the crowd.

## Phase 2 · 28 December 2026, evening

[Current handover](HANDOVER_4.md) · [Recipe book](docs/PHASE_2_RECIPE_BOOK.md) · [Scenes](docs/PHASE_2_EXPERIMENTS.md) · [Aftershock](evidence/mobile/Zombie-Lab-Aftershock-Phone.mp4)

The yard supports eleven fully articulated pursuers. The district scales to 6,000 using 11, 17 or 23 articulated slots. The platform lab runs 11, 23 or 47 powered bodies. The teenager can sprint through a pack, transfer weight and brace with his hands. Repeating the climb on fresh layouts is the open problem. No one reached the player in the [2,016 matched trials](evidence/siege/pack-comparison.md) at 2.90 m.

The local Git baseline is `a690a8ef6583`. Build with `npm --prefix web run build` after installing dependencies. The follow-up guide adds `npm --prefix web run verify:handover` to compare the built assets, training checkpoints and recorded evidence.

## Archived Phase 1 status

**28 December 2026, 09:30. The page was built at 09:17.** Eleven zombies chase you, take a hit, fall and get up again, all by physics and learned control. Ten stand and one crawls. Open http://localhost:4173 (`README.md` has the keys).

No person has played this build yet, and nobody has listened to the sound. Everything below was measured by programs pressing real keys, or on the page's own physics.

## What works, on the page as it is served

Twenty tries each. "Up in 12 s" is back on its feet and chasing within 12 seconds of a real knock-down.

| Zombie | Real falls it got up from | Up in 12 s | Usual time to rise | Leans (film 6 to 18 deg) | Steps a minute (film 60 to 95) |
| --- | --- | --- | --- | --- | --- |
| Office worker | 20 of 20 | 19 | 5.0 s | 18 | 104 |
| Nurse | 20 of 20 | 20 | 4.6 s | 20 | 125 |
| Builder | 20 of 20 | 19 | 6.4 s | 19 | 123 |
| Farmer | 20 of 20 | 20 | 5.7 s | 18 | 115 |
| Teenager in a hoodie | 20 of 20 | 17 | 7.8 s | 20 | 129 |
| Man in a hoodie | 20 of 20 | 20 | 5.4 s | 16 | 120 |
| One-armed man | 20 of 20 | 20 | 3.9 s | 12 | 119 |
| Mutant | 20 of 20 | 20 | 3.8 s | 15 | 128 |
| Stalker | 20 of 20 | 20 | 4.2 s | 16 | 135 |
| Giant | 3 of 3 (the other 17 tries did not floor him) | 3 | 7.6 s | 1 | 104 |

- **Started on the floor** (key F): all ten stand up 12 times out of 12, the giant included.
- **Reaching you:** 197 of 200 when you stand still, 198 of 200 when you circle. 87 of the second kind come later than the protocol's clock, because they now stop and sway on the way. The stalker is worst: 10 of 20 in time, twice not at all, because he falls over.
- **Pushed against a wall, bumped, turned round while down:** 17 to 20 of 20 everywhere. Lowest: the stalker at a wall and turned round, the farmer turned round.
- **Crawler:** hauls itself on its belly with alternating arms, reaches you 20 of 20 times, and its face is within 45 degrees of your eyes the whole way.
- **Falls to a mere walking bump, in 200:** man in a hoodie 10, office worker 9, nurse 9, farmer 6, teenager 6, builder 2. The mutant fell 2 times in 20, the others in 20 not at all.
- **Recordings** (key V): sound within a few milliseconds of the picture, exactly 60 pictures a second. Tested on a simulated 120 Hz screen like yours, not yet on the real one.
- **Page:** 60 pictures a second; no code moves a body during play (every solver step was watched on the 01:50 and 06:25 builds; only starting again, R or F, places it).

## What a hard film critic said, three times through the night

1. 03:40: "Close up, these are zombies. From five metres most of them are living people out for a walk."
2. 05:20: "Up close these are now zombies most of the time." It could name 8 of 10 from their silhouettes.
3. 06:50: "Up close this is now a zombie film. From five metres they are better but not there." The deeper stoop it asked for went in afterwards.

## Not solved, in order of what a viewer would gain

1. **Hands getting up.** Film zombies push with their hands for 25 to 45% of the work. The six standard ones now do 8 to 11% (the earlier set 6 to 11%), the stalker 19%. They lean on them harder than before: about half their body weight at the peak, was two fifths.
2. **They get up with borrowed strength.** The six standard zombies have legs and back 1.5 times stronger while their hips are near the floor; without it only 67 of 120 falls end standing. Slow muscles keep the power to 15 to 18 W/kg at the peak (a person getting up: 3 to 6, a person's best jump: 50 to 60). **The teenager reaches 22 and is the one that may still look springy.** The "Earlier set" under Lab needs no extra strength (10 to 16 W/kg), but stoops less and kneels up straighter. Tom chose to keep the new set, extra strength included (28 December 2026).
3. **The grab does not pull.** Hands arrive, faces come up, then the hands only rest on you. A reflex built into the muscles would fix it in an hour, but that is scripted movement: your decision.
4. **They step too quickly**, 104 to 135 a minute.
5. **They straighten a little when they set off.** Most of the stoop is in the stops.
6. **The giant** hardly leans, and one man floors him about one time in seven.
7. **Sound** needs your ears: is the skull knock too loud or woody? Do the farmer, one-armed man and man in a hoodie sound too alike?
8. **Corners** (measured on an earlier build). Shoved into a corner, the farmer gets out about two times in three.

## Where things are

- [Phase 1 findings and recipes](docs/PHASE_1_RECIPE_BOOK.md) · [Overnight handover](HANDOVER_3.md) · [Training log](NIGHT_LOG.md)
- `docs/ACCEPTANCE_RESULTS.md`: the full tables. `docs/FILM_ZOMBIE_MOTION_STUDY.md`: the film measurements.
- `evidence/film/zombie_lab_film_1080p.mp4` (and `_phone`): the one-minute film, all from the 09:17 page.
- `evidence/clips/`: `lab3_*` and `lab2_*`, filmed in the page on earlier builds; `lab4_*` show the version that was too strong for about twenty minutes; `critic_pick_1` to `3` are the critic's choice.
- `train/runs/keep/`: every controller that was shipped or worth keeping, by time.
- Disk: about 11 GB free on the laptop.
