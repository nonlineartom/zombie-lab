# Individual speed and strength

Use [the yard](http://localhost:4173/horde.html?variety&seed=6231) or [close contact](http://localhost:4173/horde.html?fight&variety&seed=6243&view=close). The switch affects the 11-body yard and contact modes only. Replay the seed with R or draw a fresh cast with N. For seed 6243, the Node solver gave three hand impacts, two loaded grips and a mouth impact around 10.3–11.0 s. The ordinary yard can diverge across runtimes.

[The implementation](../../web/src/individual.ts) draws once on reset from the seed and roster slot. Pace and fatigue vary independently with a small fatigue penalty to pace. It preserves each character’s preferred pace as the starting point, the configured weak side, the original neck, lean, reach, vigour and lurch, all missing parts and the trained limits on speed and limbs. An existing impairment reduces the extra fatigue on the healthy side. Limb torque stays at or below the configured ceiling, and unchanged training mechanics still reduce arm tone at a distance. All decisions and actual contact reactions run through the normal policy and physics paths.

The [11,264-profile check](profiles.txt) covered 1,024 cast seeds. The office worker drew 0.39–0.81 m/s before lurch. The giant drew 0.34–0.54 m/s. On that rig the stronger leg always retained at least about 95% of the original torque limit. The teen’s weak arm stayed at 10%. The regular rigs use a 10% arm floor and 40% leg floor, and the crawler, giant and other specialists each use their own controller limits. The better leg stays at or above 70% when both legs exist. This follows [Traits.fit](../../web/src/traits.ts) and [sample_traits](../../train/zfast/zenv.c).

## Matched physics trials

Results come from [the final report](results.json). The paired runs start from identical placements and the same random stream. Trial counts include failures. Node 26 ran the actual 200 Hz MuJoCo solver and the 50 Hz policy. Seeds 6231 through 6270 were held out while setting the variation range. Earlier files ending in a, b and c are exploratory calibration runs. Use only the files ending in final for the numbers here.

| Test | Fixed characters | Varied individuals |
| --- | ---: | ---: |
| 5 s straight approaches finishing upright or correctly crawling | 427/440 | 426/440 |
| Mean of each rig’s speed standard deviation, m/s | 0.017 | 0.076 |
| Mean forward speed across all 11 rigs, m/s | 0.609 | 0.600 |
| Falls recovered within 14 s, staying up for 0.5 s | 392/400 | 390/400 |
| Median of peak positive power during recovery, W/kg | 16.58 | 15.96 |
| 32 yard chases, mean distinct pursuers reaching player | 1.44 | 1.47 |
| Yard upright or correctly crawling time | 84.9% | 82.5% |
| 32 contact chases, mean contacts per run | 1.84 | 2.19 |
| Mean loaded latches per contact run | 1.00 | 1.22 |
| Mean damage per contact run | 18.28 | 18.50 |
| Contact upright or correctly crawling time | 85.2% | 82.1% |

The walking trials use a steady command and measure five seconds of actual forward travel. The full chases run for 16 s with normal lurch, player autopilot, terrain and collision. Fewer upright frames and slightly lower recovery success are reasons to keep the feature optional. The sample is too small to infer a damage advantage.

In the rise test, average positive actuator torque times actuator velocity over each four solver steps and divide by body mass. This uses the energy convention of the [trainer metrics](../../train/zlab/metrics.py). Here the power window includes the first half-second of stable standing. The independent [standard power check](baseline-power.txt) runs the existing Python task on unchanged character settings. The teen remains high at a 21.1 W/kg median peak in the varied trials, versus 21.5 fixed. The giant was 24.6 versus 24.4 W/kg. The full-chase telemetry uses the web sim’s absolute mechanical work, which includes braking. Compare these metrics only within the same test.

## Who gives way

In [800 counterflow runs](push-final.jsonl), two copies of a walking rig received the same steady speed command toward opposite goals. The stronger profile and the most fatigued profile among 128 seeded draws traded sides for the second run at every placement. No force, position or action override pushed either body. The test integrated the actual signed contact forces at 200 Hz.

Both sides of the swap produced contact at 253 of 400 placements. In those 506 encounters the stronger one gained more ground in 317. It advanced 22.6 cm on average over 0.8 s after impact, compared with 20.6 cm for the weaker one. Builders averaged 21.9 versus 17.7 cm. The nurse, mutant and giant sometimes reversed the advantage. The absolute difference is modest and depends on balance, posture and turn.

The [two-pursuer test](queue-final.jsonl) changes only the rear walker’s torque profile. Of 180 starting arrangements, both variants made contact in 41. In that subset the stronger pursuer passed seven times and the weaker one three times. Average forward impulse on the leader was 31.0 versus 34.2 N·s. The stronger one disengaged earlier on average, and a higher torque limit did not guarantee a harder impact. Most pairings found space without touching. The gain in speed spread is much clearer than any change in collision outcome.

## Reproduce

Run from the project root. The output here goes to separate check files.

```sh
cd web
node tests/individual.mjs
for task in walk rise push
do
  node tests/individual-motion.mjs "$task" 40 6231 > "../evidence/individual/$task-check.jsonl"
done
for task in yard contact
do
  node tests/individual-motion.mjs "$task" 32 6231 > "../evidence/individual/$task-check.jsonl"
done
node tests/individual-queue.mjs 20 7701 > ../evidence/individual/queue-check.jsonl
node tests/individual-report.mjs check > ../evidence/individual/results-check.json
cd ../train
.venv/bin/python power.py family_preview office_worker,nurse,farmer,hoodie_premium,builder,hoodie_teen
```
