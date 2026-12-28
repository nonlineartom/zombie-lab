# Scoreboard

2026-12-28 00:49:08. 20 tries of everything for each zombie, no harness, in 137 s. Made by `python scoreboard.py` in `train/`; do not edit by hand.

## Every zombie at full strength, with a floppy neck (0.25)

| Zombie | Run, steps | Gets up unaided | Seconds to rise | Reaches you | Recovers after run-ins | Peak W/kg, rising / moving | Steps a minute | Knee bend, L / R | Facing off by | Head nod / roll | Film score | Crawl verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| office worker | u1_family, 90M | 17/20 | 3.3 | 20/20 | 60/60 | 19 / 9 | 98 | 51 / 51 | 7° | 10° / 23° | 0.85 shambler | - |
| nurse | u1_family, 90M | 20/20 | 3.0 | 20/20 | 60/60 | 18 / 9 | 111 | 53 / 53 | 7° | 11° / 21° | 0.82 shambler | - |
| builder | u1_family, 90M | 15/20 | 4.2 | 18/20 | 60/60 | 19 / 10 | 108 | 54 / 55 | 6° | 7° / 25° | 0.80 shambler | - |
| hoodie teen | u1_family, 90M | 15/20 | 3.5 | 20/20 | 60/60 | 18 / 9 | 109 | 52 / 53 | 6° | 8° / 22° | 0.84 shambler | - |
| farmer | u1_family, 90M | 16/20 | 3.1 | 20/20 | 60/60 | 19 / 9 | 99 | 51 / 51 | 7° | 8° / 22° | 0.85 shambler | - |
| hoodie premium | u1_family, 90M | 12/20 | 5.5 | 20/20 | 60/60 | 18 / 8 | 107 | 53 / 53 | 6° | 9° / 22° | 0.85 shambler | - |
| one arm | u1_one_arm, 30M | 20/20 | 2.7 | 20/20 | 60/60 | 19 / 11 | 116 | 52 / 49 | 9° | 24° / 15° | 0.75 shambler | - |
| mutant arm | u1_mutant_arm, 30M | 19/20 | 2.1 | 20/20 | 60/60 | 24 / 9 | 119 | 58 / 58 | 5° | 8° / 18° | 0.73 shambler, 0.77 aggressor | - |

## Every zombie with its own values (`model/characters.json`)

| Zombie | Run, steps | Gets up unaided | Seconds to rise | Reaches you | Recovers after run-ins | Peak W/kg, rising / moving | Steps a minute | Knee bend, L / R | Facing off by | Head nod / roll | Film score | Crawl verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| office worker | u1_family, 90M | 0/20 | >12 | 20/20 | 52/60 | 15 / 8 | 112 | 46 / 49 | 6° | 10° / 20° | 0.73 shambler | - |
| nurse | u1_family, 90M | 16/20 | 3.6 | 20/20 | 60/60 | 17 / 8 | 117 | 54 / 53 | 5° | 11° / 24° | 0.82 shambler | - |
| builder | u1_family, 90M | 0/20 | >12 | 20/20 | 60/60 | 17 / 6 | 120 | 53 / 51 | 5° | 11° / 20° | 0.74 shambler | - |
| hoodie teen | u1_family, 90M | 14/20 | 4.4 | 20/20 | 59/60 | 16 / 10 | 140 | 56 / 52 | 5° | 21° / 26° | 0.72 shambler, 0.83 aggressor | - |
| farmer | u1_family, 90M | 0/20 | >12 | 20/20 | 46/60 | 14 / 5 | 91 | 39 / 47 | 8° | 7° / 24° | 0.83 shambler | - |
| hoodie premium | u1_family, 90M | 1/20 | >12 | 20/20 | 55/60 | 13 / 10 | 138 | 51 / 51 | 5° | 14° / 24° | 0.78 shambler | - |
| one arm | u1_one_arm, 30M | 20/20 | 2.8 | 20/20 | 60/60 | 17 / 10 | 132 | 56 / 50 | 9° | 18° / 13° | 0.72 shambler, 0.78 aggressor | - |
| mutant arm | u1_mutant_arm, 30M | 17/20 | 2.5 | 20/20 | 60/60 | 22 / 8 | 125 | 63 / 50 | 6° | 7° / 14° | 0.72 shambler, 0.74 aggressor | - |

## What is worst for each

Worst first, with its own values. "Film" gives the range measured or judged in the film study.

- **office worker**: gets up in only 0 of 20 tries; comes back after a run-in in only 52 of 60 tries; gets up with 15 W/kg at the peak (a person 3 to 6); distance at which arms come up: 0 m (film 1.1 to 1.8); step-length asymmetry: 0.38 (film 0.05 to 0.2).
- **nurse**: gets up in only 16 of 20 tries; gets up with 17 W/kg at the peak (a person 3 to 6); cadence: 117 steps a minute (film 60 to 95); step-time asymmetry: 0 (film 0.08 to 0.25); fastest upward head speed: 1.5 m/s (film 0.4 to 1.1).
- **builder**: gets up in only 0 of 20 tries; cadence: 120 steps a minute (film 60 to 95); gets up with 17 W/kg at the peak (a person 3 to 6); step-length asymmetry: 0.39 (film 0.05 to 0.2); trunk lean toward the player: -7.3 degrees (film 2 to 16).
- **hoodie teen**: gets up in only 14 of 20 tries; gets up with 16 W/kg at the peak (a person 3 to 6); hands' share of the push: 0.044 (film 0.2 to 0.4); arm angle from hanging, player far: 11 / 10 degrees (film 25 to 60); stamps: up to 3.0 body weights on the floor while walking (a person 1.1 to 1.3).
- **farmer**: gets up in only 0 of 20 tries; comes back after a run-in in only 46 of 60 tries; time spent nearly stopped: 0 (film 0.05 to 0.2); stamps: up to 2.1 body weights on the floor while walking (a person 1.1 to 1.3); head rolls from side to side: 24 degrees each way (film 3 to 10).
- **hoodie premium**: gets up in only 1 of 20 tries; cadence: 138 steps a minute (film 60 to 95); rock frequency: 1.1 (film 0.3 to 0.8); stamps: up to 3.0 body weights on the floor while walking (a person 1.1 to 1.3); time spent nearly stopped: 0 (film 0.05 to 0.2).
- **one arm**: gets up with 17 W/kg at the peak (a person 3 to 6); hands' share of the push: 0.0083 (film 0.2 to 0.4); distance at which arms come up: 0 m (film 1.2 to 2.5); floor to standing: 2.8 s (film 1 to 2.2); stamps: up to 3.1 body weights on the floor while walking (a person 1.1 to 1.3).
- **mutant arm**: gets up in only 17 of 20 tries; gets up with 22 W/kg at the peak (a person 3 to 6); step-length asymmetry: 0.26 (film 0 to 0.12); speed over the ground: 0.64 m/s (film 1.1 to 1.5); arm angle from hanging, player far: 7.9 / 11 degrees (film 25 to 60).

## Progress over the night

One line per run each time it was scored, grouped by zombie: averages over its zombies, with the 0.25 neck. "Harness" is how much the training still held them up then; the scores never use it.

| Scored | Run | Steps | Harness | Zombies | Gets up | Seconds to rise | Reaches you | Recovers | Peak W/kg rising | Steps a minute | Head nod / roll | Film score |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 23:44 | t2_family | 40M | 0.05 | 6 | 91% | 1.9 | 100% | 100% | 22 | 107 | 6° / 38° | 0.75 |
| 23:49 | t2_family | 50M | 0.03 | 6 | 95% | 1.9 | 100% | 100% | 21 | 106 | 4° / 36° | 0.75 |
| 00:49 | u1_family | 90M | 0.03 | 6 | 79% | 3.4 | 98% | 100% | 19 | 105 | 9° / 23° | 0.83 |
| 23:44 | t2_one_arm | 10M | 0.51 | 1 | 75% | 3.0 | 100% | 93% | 19 | 142 | 37° / 40° | 0.62 |
| 23:49 | t2_one_arm | 20M | 0.32 | 1 | 100% | 2.9 | 100% | 100% | 19 | 131 | 12° / 33° | 0.71 |
| 00:49 | u1_one_arm | 30M | 0.00 | 1 | 100% | 2.7 | 100% | 100% | 19 | 116 | 24° / 15° | 0.75 |
| 23:44 | t2_mutant_arm | 10M | 0.51 | 1 | 75% | 6.1 | 100% | 80% | 28 | 127 | 39° / 41° | 0.63 |
| 23:49 | t2_mutant_arm | 20M | 0.32 | 1 | 80% | 2.6 | 100% | 92% | 25 | 119 | 30° / 34° | 0.64 |
| 00:49 | u1_mutant_arm | 30M | 0.00 | 1 | 95% | 2.1 | 100% | 100% | 24 | 119 | 8° / 18° | 0.73 |
| 23:49 | t2_lanky_stalker | 10M | 0.52 | 1 | 60% | 7.3 | 100% | 88% | 27 | 130 | 21° / 23° | 0.72 |
| 23:49 | t2_bloated_giant | 10M | 0.58 | 1 | 0% | - | 70% | 87% | 16 | 116 | 5° / 18° | 0.73 |
| 23:44 | t3_legless | 60M | 0.00 | 1 | 55% | 6.0 | 100% | 97% | 12 | - | 17° / 21° | 0.71 mixed |
| 23:49 | t4_legless | 5M | 0.35 | 1 | 55% | 6.5 | 100% | 100% | 13 | - | 22° / 19° | 0.70 mixed |

## How to read it

- **Gets up unaided**: from a limp random heap, on its feet within 12 s and still up 2.5 s later. A body with no legs has to close 1 m on the player instead. **Seconds to rise** is the middle try, failures counting as longer than 12 s.
- **Reaches you**: from 6 m away, any direction, within 3 s plus one and a half times what its own walking speed needs.
- **Recovers after run-ins**: walked into, run into head on, run into off centre. It has to be on its feet and 1 m closer again within 12 s of the player standing clear.
- **Peak W/kg**: the most power its joint motors put out, per kg of body, over 20 ms; the middle try. People: getting up from the floor about 3 to 6, the best jump 50 to 60. Joint speeds, floor load and contact force are in `scores/latest.json`; people: joints walking about 6 at the knee, a fast kick or jump 12 to 17 rad/s, load on the floor walking 1.1 to 1.3, running 2 to 3, landing from a jump 4 to 7 body weights.
- **Knee bend**: the most each knee bends in a swing. **Facing off by**: the angle between where the hips point (the crawler: the spine) and the player.
- **Head nod / roll**: how far the head swings against the chest each way, forward and back, and sideways. Film, loose necks: 8 to 16 and 3 to 10.
- **Film score**: 1 means every measure is inside the film study's range (`docs/film_motion_targets.json`; for the crawler `docs/film_crawl_targets.json`). It shows the slow shambler, and the style it is nearest to if that is another one.
