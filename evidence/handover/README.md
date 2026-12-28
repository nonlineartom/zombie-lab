# Clean checkout verification · 28 December 2026

[Handover](../../HANDOVER_4.md) · [Repeat these checks](../../docs/PHASE_2_RECIPE_BOOK.md#9-verify-the-release)

The source tree for `a690a8ef6583` was exported from the Git index into an empty directory. The verification helper and this report were added afterwards. The checkout received fresh locked Node and Python installs, a new native training library, a new public asset sync and a new production build. It used its own temporary Chrome profiles. No original `node_modules`, `dist`, `.venv`, raw takes or training scratch folders were reused.

## Checks

| Operation | Result |
| --- | --- |
| `npm ci` and `npm run build` in `web` | 11 fitted rigs, 11 characters, 12 visible controllers, six hidden and `family_preview` current |
| `npm test`, `npm run test:horde`, `npm run test:phase2` | All three passed. The Phase 2 runner completed all 60 checks. |
| [High platform](../siege/shipped.jsonl) | 33 configurations and a repeat of each. All 66 matched the stored cases independent of run order. The fresh comparison covered 113,919,190 pose components and 751 load frames per run with no mismatch. |
| [Ramps, banks and active supports](ramps.jsonl) | 22 cases and their repeats. The fresh worker and Node matched across 10,707,032 pose components. Active support cases also matched their per-frame load records. |
| Native trainer | Locked Python 3.12 environment, MuJoCo 4.2.0 and a new C build. Four body types passed the C/Python checks. All 18 browser/trainer runs agreed. |
| Small training jobs | One PPO update and a 20-fall teenager trial completed. One-generation palm and steering fits replayed successfully. The swarm archive test evaluated 42 combinations. These jobs verified the commands and left shipped controllers unchanged. |
| [Film](../showcase/README.md) | All 29 takes were rendered from the camera settings. The audio mix matched the original byte for byte. The two new H.264/AAC films and both committed originals passed full decode, 1,500-frame, 60-second, fast-start and blackout checks. Rendering can change encoded bytes. |
| Contact comparison | [Steer](steer.jsonl) passed five bodies versus zero walking, at the same start. [Stampede and Roam](pair.jsonl) produced chains of five and three respectively on start 811499929. The 15-second sprint from inside the pack on seed 4013553 exactly reproduced the corresponding [saved row](../surge/platform-28.jsonl). |
| Support trace | The loaded left foot reached 0.332679 m hip rise at 8.48 s in the 50 Hz stream. The selected 200 Hz [audit](../siege/replant-check.jsonl) records 0.332681 m at 8.485 s. A fresh full reset still missed the player. |

The 2,016 platform results and 336 in-pack sprint pairs were checked against saved rows. Only the selected pairs above and the release suites were simulated again. The small training probes are omitted from the repository.

## Performance check

[Raw benchmark results](budget.jsonl) · [Exact commands](../../docs/PHASE_2_RECIPE_BOOK.md#3-build-and-measure-a-swarm)

The local Mac ran a 1,000-agent wide view with seed 7 at 921,600 pixels. Each pass recorded 30 s after a three-second warm-up. Both completed 1,500 ticks in 30.015 s of wall time and averaged 60 displayed fps. There were no stalled frames or worker ticks over 20 ms in either sample.

| Articulated slots | Reduced walkers | Worker ms/tick | Neural ms/tick | Solver ms/tick | Crowd ms/tick |
| --- | --- | --- | --- | --- | --- |
| 11 | 989 | 2.519 | 0.180 | 1.679 | 0.441 |
| 23 | 977 | 4.353 | 0.310 | 3.140 | 0.549 |

The worker total includes other tasks. The timing harness measures submitted frames. These short samples describe this machine, camera and load. The [earlier 1080p and 6,000-agent results](../../docs/PHASE_2_EXPERIMENTS.md#what-a-thousand-zombies-cost) cover different conditions.
