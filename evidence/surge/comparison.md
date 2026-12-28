# Sprinting through a moving pack

Each pair runs from the same positions and pack traits with sprint enabled or disabled. The first four learned profiles use 23 fully powered bodies and the same 24 layouts across six crowd settings. Every run lasts nine seconds. No extra forces, velocity changes or contact overrides are used. The control keeps the same teenager at the back of the group.

The last two comparisons use different sets of eight layouts. The 47-body trial has nine crawlers. The final comparison starts the teenager in his ordinary shuffled position among 23 walkers for ten seconds with the Transfer model and Brace + feet enabled. Both use the Sprint weights.

## Means per run

| Profile | Runs | Peak m/s | Forward m | Passed | Contacts | Sideways | Up s | Fell | Side N·s | Arm N·s | Near six |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Walk | 144 | 1.08 | 3.27 | 0.33 | 1.21 | 0.19 | 8.38 | 23.6% | 11.72 | 4.40 | 4.63 |
| Sprint | 144 | 2.13 | 5.29 | 1.90 | 4.45 | 1.01 | 3.74 | 93.1% | 70.78 | 27.52 | 4.69 |
| Tuck through | 144 | 1.83 | 5.86 | 2.54 | 5.60 | 0.97 | 5.44 | 90.3% | 59.90 | 24.14 | 4.74 |
| Flow | 144 | 2.11 | 6.10 | 2.72 | 5.68 | 1.10 | 5.06 | 91.0% | 65.36 | 27.16 | 4.72 |
| Steer | 144 | 2.09 | 5.98 | 2.44 | 5.15 | 0.85 | 5.91 | 78.5% | 56.34 | 19.59 | 4.77 |
| 47 bodies · walk | 48 | 1.07 | 3.05 | 0.54 | 1.98 | 0.21 | 7.81 | 37.5% | 12.85 | 5.42 | 4.73 |
| 47 bodies | 48 | 2.15 | 3.70 | 1.48 | 4.69 | 0.94 | 2.51 | 97.9% | 68.03 | 34.48 | 4.42 |
| In the pack · walk | 48 | 0.78 | 1.81 | 0.52 | 4.94 | 0.65 | 8.84 | 37.5% | 79.17 | 38.58 | 4.15 |
| In the pack | 48 | 1.42 | 2.02 | 1.75 | 6.94 | 1.10 | 7.30 | 47.9% | 137.77 | 55.39 | 4.29 |

Peak is the best 300 ms forward speed before falling. Forward is final hip displacement along the approach. Passed counts contacted bodies that began ahead and ended at least 18 cm behind him. Some were already down. Contacts count distinct recipients after 6 N·s of outward horizontal impulse. Sideways counts recipients upright at first contact who then moved at least 22 cm laterally within 0.85 s. This includes their own movement. Up is time in the upright posture. Fell counts any low posture during the trial, even if he recovered.

Side and Arm sum the absolute net sideways impulses per qualifying upright recipient. Arm includes hands. The window starts with the qualifying burst and extends 250 ms beyond the threshold. These are impulses delivered by the teenager through actual solver contacts. Near six fixes the six closest non-crawlers before movement and counts how many move 22 cm sideways between 1.5 and 4.5 s regardless of contact.

## Change relative to walking

| Profile | Passed | Side impulse in N·s | Near six over 22 cm | Mean peak lateral displacement per neighbour in m |
| --- | ---: | ---: | ---: | ---: |
| Sprint | 1.56 (1.19 to 1.94) | 59.06 (51.98 to 66.31) | 0.07 (-0.09 to 0.22) | 0.02 (-0.00 to 0.05) |
| Tuck through | 2.21 (1.85 to 2.56) | 48.18 (40.88 to 55.11) | 0.11 (-0.01 to 0.24) | 0.01 (-0.01 to 0.03) |
| Flow | 2.39 (2.13 to 2.63) | 53.64 (44.35 to 64.46) | 0.10 (-0.07 to 0.28) | 0.02 (-0.00 to 0.04) |
| Steer | 2.11 (1.83 to 2.40) | 44.62 (35.21 to 53.92) | 0.15 (-0.01 to 0.31) | 0.02 (0.00 to 0.05) |
| 47 bodies | 0.94 (0.31 to 1.58) | 55.19 (47.63 to 62.12) | -0.31 (-0.71 to 0.00) | -0.03 (-0.07 to 0.01) |
| In the pack | 1.23 (0.58 to 2.02) | 58.59 (-6.01 to 111.44) | 0.15 (-0.06 to 0.33) | 0.03 (-0.01 to 0.07) |

Parentheses show descriptive 95% bootstrap intervals over the starting layouts. Each resampled layout retains all six matched packs. The same layouts were used to inspect different controllers. These exploratory ranges do not account for selecting a policy or a video after inspection.

## Who moved after a contact

| Profile | Comparable contacts | Runner over 22 cm | Walk over 22 cm |
| --- | ---: | ---: | ---: |
| Sprint | 413 | 136 | 117 |
| Tuck through | 465 | 127 | 132 |
| Flow | 485 | 147 | 125 |
| Steer | 387 | 116 | 99 |
| 47 bodies | 103 | 41 | 40 |
| In the pack | 231 | 50 | 45 |

For each sprint contact, measure the same recipient in both simulations for 43 control ticks starting just before the impact. Count a comparison only when the recipient was upright in both and the whole window is available. This comparison selects contacts from the sprint. Use the preselected six for the broader effect on the crowd.

The six settings are #66 Push, Wild draw, Fever, Tangle, Stampede and #42 Bursts. No one touched the player in these paired trials.

[Sprint](validation-charge.jsonl) · [Tuck through](validation-F.jsonl) · [Flow](validation-G.jsonl) · [Steer](validation-H.jsonl) · [47 bodies](push47.jsonl) · [In the pack](inpack-23.jsonl)
