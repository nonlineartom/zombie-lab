# Autopilot defense

[Replay the close contact test](http://localhost:4173/horde.html?fight&defend&seed=827&view=close) with the lab running. From 7.1 to 7.9 seconds, an attacker is shoved, a second lands a 9 HP hand hit and holds on, and the player parries while gripped. The equivalent manual mode is [Contact](http://localhost:4173/horde.html?fight&seed=827&view=close).

This optional player controller chooses idle, Q or E once per 20 ms decision. The player still follows the existing navigation controller. Keyboard or touch input takes priority and a held button has to be released before another press can register. The policy issues the same request a human would. The existing interaction solver owns the cooldown, the first contact, grip release, deflection, recoil and damage. A registered shove can still miss the chest of a prone opponent.

## What was learned

Two ten-weight linear heads compete against an idle margin. Input features describe the current hand or head surface gap, closing speed, transverse speed, height, torso distance, head indicator, head alignment, physical contact, loaded grip and relative torso closing speed. A shared proximity factor attenuates evidence from distant effectors. The highest response wins. There is no target ID, animation track, clock, episode ID, random stream, anticipated hit, path or future player state in the observation. Cooldown is used to mask unavailable actions. Missing hands are excluded.

The first search (45 generations, 17 candidates, 11 rigs, 8,415 training episodes) started with twenty zeros. Each candidate saw matched starting conditions in each generation. The population moved towards lower loss through weighted elite selection and decreasing random perturbations. Loss in damage units is damage + 1.8 per loaded latch + 2 per second of grip + 0.48 per Q + 1.16 per E + 1.4 per missed request, with a small L2 penalty on the policy weights. The first search converged mostly on shoves. A second effort-sensitive search (32 generations, 5,984 training episodes) initialized both heads with the first winning push response and added 1.8 to the cost of a shove. This encourages a cheaper parry where it suffices.

Every few generations the centre and generation winner faced a separate set of 55 starts. The best four checkpoints from each run then faced 88 further paired solo starts and 8 full yard starts, half with the attention, footing and individual variation options. Selection uses mean solo cost plus 0.2 times mean yard cost, prioritizing controllers that successfully used both actions in both settings. The archived logs retain the single-action alternatives. All held-out evaluation used a frozen policy and fresh seeds.

The selected checkpoint was the first update of the second run (effort generation 0), initialized from the first run's generation 10 shove response. On the second validation set it registered 115 parries and 88 shoves across 88 solo starts, plus three parries and eight shoves across eight yard starts. Later updates regressed on that set. A shove-only candidate had lower combined validation cost but failed the dual-action requirement.

## Frozen tests

| Evaluation | Damage without defense | Simple trigger | Learned | Trigger presses / misses | Learned presses / misses |
| --- | ---: | ---: | ---: | ---: | ---: |
| 264 solo starts, 3.6 s each | 2,986 | 1,065 | 853 | 702 / 82 | 632 / 38 |
| 32 yard starts, 16 s each | 507 | 120 | 73 | 99 / 13 | 55 / 2 |
| 32 yard starts with attention, footing and strength variation | 438 | 135 | 121 | 91 / 20 | 58 / 5 |
| 16 Full chase starts with compact networks also active | 201 | 81 | 74 | 41 / 8 | 28 / 1 |

All 11 rigs took part. Solo trials cover 24 starts per rig. In the yard, the learned player took less damage than the unguarded player on 31 of 32 seeds. Its 14 Q and 41 E requests registered 12 parries and 41 shoves. It initiated 39 of the 41 E requests before contact, but no shove can impart force until real contact. The average yard path shortened from 12.20 m unguarded and 11.90 m with the simple trigger to 11.29 m under learned defense. The solver's recoil changes subsequent movement and the attacks that occur.

Estimated damage saved per standard yard episode was 13.56 HP versus no defense (95% paired bootstrap interval 10.13 to 17.50) and 1.47 HP versus the simple trigger (−0.09 to 3.19). These starts show fewer requests and misses. They leave uncertainty around the damage advantage over the simple trigger. The paired solo comparison with the simple trigger saved an estimated 0.80 HP per episode (0.10 to 1.51).

In [Full chase](http://localhost:4173/horde.html?fight&defend&attention&footing&student&variety&seed=972&view=close), the player gets hit by multiple hands, parries, takes a loaded grip and shoves the attacker away between 13.0 and 14.6 s. Across all 16 starts, guarding reduced damage by 63% against the undefended drive and registered 27 contacts in 28 requests. The small difference in damage against the simple trigger is uncertain (−3.06 to 3.81 HP per episode). The compact policy ran in all 48 trials.

## Crowd-aware movement

[Try the district](http://localhost:4173/horde.html?crowd=1000&travel&handoff&fight&defend&attention&footing&view=close&seed=21) or [increase it to 6,000](http://localhost:4173/horde.html?crowd=6000&travel&handoff&fight&defend&attention&footing&view=close&seed=21). Proximity handoff and learned travel must both be on to expose the worker's proxy positions to the pilot. The defense switch is independent. Without the optional input, the original steering has an exact trajectory regression check.

The existing steering search now reads nearby traffic at 10 Hz. It scans the disk arrays once, predicts short motion from each nearby disk's heading and speed, then compares 40 escape directions against the first occupied distance and local density. Work per update scales with the total number of disks plus 40 times the number within six metres. The player can walk toward an opening and brake if it closes. Physical threats get priority when they can actually pin the player. Only those articulated attackers can trigger the existing escape sprint. This is reactive steering. The crowd's travel model, zombie controllers and player's Q/E policy are learned. The pilot reads the current world without modifying any proxy positions or granting proxies attack powers.

The comparison uses the same fitted travel, live handoff pool, 11 simulated bodies, compact networks, attention, footing, learned defense and chase camera runs. Only the pilot's access to disks changes. Each pair starts with the same seed. The evolving movements then differ. The raw data and paired summaries are under [pursuit-flow](../pursuit-flow/). Pilot overhead compares both steering variants on the same states in alternating batches, taking the median of each trial and averaging the medians. It excludes drawing and physics.

We count a player pressing into the crowd on any 30 Hz update when the player moves above 0.25 m/s and advances more than 3 mm into an existing proxy's stride clearance. The simulator normally moves the disk out of the way. Depth sums the greatest intrusion each frame, counting simultaneous overlaps once. Clear travel uses the remaining frames. A physical escape requires actual solver contact, then 0.24 s clear of all 11 articulated bodies by over 1.35 m within four seconds. An unresolved encounter can span several contacts. Real contact totals use the lab's existing 0.75 s per-actor debounce.

Across six 22-second seeds per population and condition, there were 3,960 crowd updates on each side. The next table compares the original pilot with the pilot that sees the crowd. High speed means above 1 m/s.

| Measure | 1,000 original | 1,000 aware | 6,000 original | 6,000 aware |
| --- | ---: | ---: | ---: | ---: |
| Frames pressing into occupied space | 2,849 | 2,050 | 2,990 | 2,432 |
| High-speed frames pressing into occupied space | 572 | 113 | 616 | 69 |
| Total depth in metres | 76.4 | 36.5 | 81.3 | 47.5 |
| Clear travel in metres | 30.5 | 50.3 | 25.7 | 39.9 |
| Total travel in metres | 112.7 | 93.2 | 113.1 | 93.7 |
| Physical contacts | 34 | 45 | 34 | 59 |
| Escapes / encounters | 17 / 18 | 9 / 16 | 18 / 18 | 5 / 12 |
| Cumulative damage | 65 | 209 | 76 | 288 |
| Pilot CPU per 10 Hz decision in ms | 0.053 | 0.078 | 0.050 | 0.099 |

High-speed pressure fell by 80% and 89%. The player covered more clear ground and about 17% less total distance. Real attackers had more time to hold on and inflict damage. The pilot can still get trapped, especially with 6,000 bodies. In these paired runs, no player cylinder overlapped a disk by more than 1 mm after a crowd update. An earlier run had three such frames against a container. The pilot now leaves shoulder room, and the disk solver can slide along the wall. [The regression notes](../pursuit-flow/README.md) include the original failure and separate checks for each change.

## Runtime

The 20 coefficients occupy 160 bytes of numeric data at double precision, excluding JavaScript bookkeeping and the cached per-rig geometry indices. On an Apple M5 Pro with Node 26, a read-only batch benchmark at 2,350 naturally encountered yard states averaged 1.22 microseconds per decision for eleven rigs, with a 2.23 microsecond 95th percentile. Repeated samples at each state improve timing precision and favor warm caches. These numbers exclude physics, locomotion, rendering and browser overhead. Only local articulated rigs participate.

## Reproduce from web/

Use Node 26 and the project's synced lab assets. The optional V8 flag avoids an occasional WebAssembly compiler crash on this machine. Worker count defaults to three and can be reduced with JOBS=2.

```sh
node training/defense-search.mjs first 7287 45 17
node --no-wasm-tier-up training/defense-search.mjs effort 17673 32 17 1.8 ../evidence/defense/first/best.json
node --no-wasm-tier-up training/defense-select.mjs chosen first effort
node training/defense-export.mjs
node --no-wasm-tier-up tests/defense.mjs
node --no-wasm-tier-up tests/defense-horde.mjs
node --no-wasm-tier-up training/defense-eval.mjs eval solo
node --no-wasm-tier-up training/defense-eval.mjs eval yard
node --no-wasm-tier-up training/defense-eval.mjs eval advanced
JOBS=2 node --no-wasm-tier-up training/defense-eval.mjs eval combined 16
node training/defense-report.mjs
node training/defense-bench.mjs
node tests/pursuit.mjs
node tests/pursuit-flow.mjs
node --no-wasm-tier-up tests/pursuit-flow-yard.mjs
node tests/pursuit-flow-summary.mjs
```

The unguarded comparison runs the normal player drive. The simple comparison uses the reactive rule from interaction-yard with both controls enabled, shoving in contact or parrying if a hand centre minus its radius is within 11.5 cm of the player cylinder. The learned comparison uses the optional defense hook. The lab continues after zero HP, so damage measures cumulative exposure. All reported successes are registered solver contacts during the legal guard window. They need not correspond to prevented damage. See the raw per-seed rows and matched bootstrap estimates in eval/.
