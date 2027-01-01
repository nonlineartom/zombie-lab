# Zombie Engine-Readiness Training Log
Started: 2026-12-31T17:10:20Z
Branch: train/engine-26-terrain (base 3b15291)
Host: ogma (Apple M6, 12 cores, 32 GB RAM), workspace /Volumes/ogma-store/zombie-engine-train

## Step 1: Cast-1 Margins & Step Heights
```
office_worker     73.7 kg  hip  1.93  knee  2.03  spine  1.50  l_shoulder  6.16  r_shoulder  6.13
nurse             60.2 kg  hip  2.04  knee  2.14  spine  1.54  l_shoulder  7.21  r_shoulder  7.02
builder          146.1 kg  hip  1.84  knee  2.02  spine  1.46  l_shoulder  7.18  r_shoulder  6.75
hoodie_teen       77.1 kg  hip  1.70  knee  1.93  spine  1.36  l_shoulder  5.91  r_shoulder  5.99
farmer            74.6 kg  hip  2.19  knee  2.10  spine  1.71  l_shoulder  6.19  r_shoulder  6.13
hoodie_premium    81.6 kg  hip  1.66  knee  1.87  spine  1.33  l_shoulder  6.00  r_shoulder  6.09
one_arm           78.1 kg  hip  2.02  knee  2.10  spine  1.59  l_shoulder 249.62  r_shoulder  6.28
mutant_arm        75.6 kg  hip  1.67  knee  1.92  spine  1.18  l_shoulder  8.78  r_shoulder  5.52
lanky_stalker     30.9 kg  hip  1.83  knee  2.15  spine  1.27  l_shoulder  4.52  r_shoulder  4.58
bloated_giant    475.6 kg  hip  1.72  knee  2.87  spine  2.03  l_shoulder  9.86  r_shoulder  9.48
legless           26.8 kg  spine  0.99  l_shoulder 11.67  r_shoulder 12.02
knuckle_brute    395.5 kg  hip  2.40  knee  2.95  spine  2.20  l_shoulder  6.31  r_shoulder  6.57
ball              93.3 kg  hip  1.80  knee  3.58  spine  1.47  l_shoulder  5.86  r_shoulder  5.77
half_crawler      43.5 kg  spine  0.95  r_shoulder  9.91
---
office_worker  leg 0.78 m; can push up from a step of L 0.04 R 0.07 m; tallest block at 80 % ground 0.51 m, typical 0.20 m
nurse          leg 0.71 m; can push up from a step of L 0.06 R 0.07 m; tallest block at 80 % ground 0.46 m, typical 0.18 m
builder        leg 0.75 m; can push up from a step of L 0.06 R 0.02 m; tallest block at 80 % ground 0.50 m, typical 0.19 m
hoodie_teen    leg 0.72 m; can push up from a step of L 0.07 R 0.07 m; tallest block at 80 % ground 0.48 m, typical 0.19 m
farmer         leg 0.77 m; can push up from a step of L 0.03 R 0.07 m; tallest block at 80 % ground 0.50 m, typical 0.19 m
hoodie_premium leg 0.73 m; can push up from a step of L 0.06 R 0.03 m; tallest block at 80 % ground 0.47 m, typical 0.18 m
one_arm        leg 0.76 m; can push up from a step of L 0.07 R 0.05 m; tallest block at 80 % ground 0.50 m, typical 0.19 m
mutant_arm     leg 0.62 m; can push up from a step of L 0.06 R 0.04 m; tallest block at 80 % ground 0.42 m, typical 0.16 m
lanky_stalker  leg 1.04 m; can push up from a step of L 0.10 R 0.12 m; tallest block at 80 % ground 0.66 m, typical 0.26 m
bloated_giant  leg 0.68 m; can push up from a step of L 0.16 R 0.12 m; tallest block at 80 % ground 0.46 m, typical 0.18 m
knuckle_brute  leg 0.72 m; can push up from a step of L 0.18 R 0.16 m; tallest block at 80 % ground 0.52 m, typical 0.20 m
ball           leg 0.42 m; can push up from a step of L 0.19 R 0.17 m; tallest block at 80 % ground 0.28 m, typical 0.11 m
```

## Step 1: Cast-1 Baselines (flat-floor checkpoints on uneven ground)
### reach.py (.4,.8,1.0; kinds 2,4,0; n=96)
```
office_worker keep/final2_40M.pt             n~60 | blocks 0.4: 37%/48% nans | blocks 0.8: 17%/25% nans | blocks 1: 8%/13% nans | walls 0.4: 43%/62% 16s | walls 0.8: 20%/33% nans | walls 1: 10%/23% nans | any 0.4: 55%/73% 13s | any 0.8: 22%/40% nans | any 1: 10%/27% nans
nurse         keep/final2_40M.pt             n~60 | blocks 0.4: 43%/62% 17s | blocks 0.8: 15%/27% nans | blocks 1: 10%/23% nans | walls 0.4: 47%/62% 16s | walls 0.8: 25%/37% nans | walls 1: 12%/28% nans | any 0.4: 67%/82% 11s | any 0.8: 25%/50% nans | any 1: 18%/43% nans
builder       keep/final2_40M.pt             n~60 | blocks 0.4: 27%/42% nans | blocks 0.8: 8%/17% nans | blocks 1: 10%/13% nans | walls 0.4: 25%/47% nans | walls 0.8: 8%/23% nans | walls 1: 3%/17% nans | any 0.4: 37%/60% 19s | any 0.8: 13%/30% nans | any 1: 8%/17% nans
hoodie_teen   keep/final2_40M.pt             n~60 | blocks 0.4: 57%/63% 12s | blocks 0.8: 18%/27% nans | blocks 1: 18%/22% nans | walls 0.4: 63%/70% 11s | walls 0.8: 27%/37% nans | walls 1: 17%/28% nans | any 0.4: 67%/80% 9s | any 0.8: 37%/57% 22s | any 1: 20%/37% nans
farmer        keep/final2_40M.pt             n~60 | blocks 0.4: 32%/43% nans | blocks 0.8: 10%/18% nans | blocks 1: 13%/17% nans | walls 0.4: 23%/43% nans | walls 0.8: 8%/23% nans | walls 1: 2%/13% nans | any 0.4: 40%/63% 18s | any 0.8: 13%/25% nans | any 1: 10%/20% nans
hoodie_premium keep/final2_40M.pt             n~60 | blocks 0.4: 35%/48% nans | blocks 0.8: 17%/20% nans | blocks 1: 13%/22% nans | walls 0.4: 50%/62% 15s | walls 0.8: 20%/40% nans | walls 1: 10%/25% nans | any 0.4: 62%/75% 13s | any 0.8: 25%/47% nans | any 1: 15%/30% nans
one_arm       keep/one_arm_0650.pt           n~60 | blocks 0.4: 57%/63% 12s | blocks 0.8: 12%/17% nans | blocks 1: 10%/18% nans | walls 0.4: 58%/70% 11s | walls 0.8: 20%/32% nans | walls 1: 17%/18% nans | any 0.4: 58%/65% 12s | any 0.8: 13%/22% nans | any 1: 8%/18% nans
mutant_arm    keep/mutant_arm_0610.pt        n~60 | blocks 0.4: 27%/38% nans | blocks 0.8: 3%/10% nans | blocks 1: 0%/3% nans | walls 0.4: 25%/38% nans | walls 0.8: 3%/10% nans | walls 1: 5%/7% nans | any 0.4: 47%/65% 16s | any 0.8: 8%/18% nans | any 1: 7%/17% nans
lanky_stalker keep/lanky_stalker_0650.pt     n~61 | blocks 0.4: 46%/59% 16s | blocks 0.8: 13%/20% nans | blocks 1: 15%/20% nans | walls 0.4: 41%/54% 20s | walls 0.8: 23%/34% nans | walls 1: 11%/20% nans | any 0.4: 66%/85% 10s | any 0.8: 28%/44% nans | any 1: 25%/33% nans
bloated_giant keep/giant_g7.pt               n~61 | blocks 0.4: 21%/33% nans | blocks 0.8: 3%/8% nans | blocks 1: 5%/8% nans | walls 0.4: 10%/38% nans | walls 0.8: 2%/10% nans | walls 1: 3%/11% nans | any 0.4: 25%/46% nans | any 0.8: 7%/20% nans | any 1: 3%/10% nans
legless        keep/legless_0430.pt               0.00: came   5% up  78% falls 0.6 v 0.11/0.15 | 0.25: came  68% up  79% falls 0.8 v 0.09/0.15 | 0.50: came  48% up  77% falls 1.2 v 0.07/0.15 | 0.75: came  40% up  73% falls 1.6 v 0.05/0.15 | 1.00: came  32% up  71% falls 2.2 v 0.04/0.15
```
### recover.py (0 and 0.6)
```
office_worker ground 0: within 5 s 84%, 10 s 98%, 20 s 100%
office_worker ground 0.6: within 5 s 49%, 10 s 82%, 20 s 95%
nurse         ground 0: within 5 s 94%, 10 s 100%, 20 s 100%
nurse         ground 0.6: within 5 s 66%, 10 s 85%, 20 s 94%
builder       ground 0: within 5 s 59%, 10 s 94%, 20 s 99%
builder       ground 0.6: within 5 s 24%, 10 s 68%, 20 s 89%
hoodie_teen   ground 0: within 5 s 56%, 10 s 95%, 20 s 98%
hoodie_teen   ground 0.6: within 5 s 46%, 10 s 74%, 20 s 86%
farmer        ground 0: within 5 s 56%, 10 s 86%, 20 s 96%
farmer        ground 0.6: within 5 s 28%, 10 s 62%, 20 s 85%
hoodie_premium ground 0: within 5 s 74%, 10 s 97%, 20 s 99%
hoodie_premium ground 0.6: within 5 s 38%, 10 s 74%, 20 s 91%
one_arm       ground 0: within 5 s 96%, 10 s 98%, 20 s 98%
one_arm       ground 0.6: within 5 s 63%, 10 s 76%, 20 s 87%
mutant_arm    ground 0: within 5 s 98%, 10 s 99%, 20 s 99%
mutant_arm    ground 0.6: within 5 s 69%, 10 s 84%, 20 s 92%
lanky_stalker ground 0: within 5 s 98%, 10 s 100%, 20 s 100%
lanky_stalker ground 0.6: within 5 s 52%, 10 s 69%, 20 s 82%
bloated_giant ground 0: within 5 s 45%, 10 s 90%, 20 s 99%
bloated_giant ground 0.6: within 5 s 14%, 10 s 48%, 20 s 73%
legless       ground 0: within 5 s 53%, 10 s 58%, 20 s 68%
legless       ground 0.6: within 5 s 54%, 10 s 61%, 20 s 71%
```
### power.py (Cast-1 shipped bundles)
```
office_worker   peak 18 W/kg (worst 19), over 15 W/kg 5% of the rise, hands 0.11
nurse           peak 17 W/kg (worst 20), over 15 W/kg 6% of the rise, hands 0.07
builder         peak 15 W/kg (worst 17), over 15 W/kg 0% of the rise, hands 0.07
hoodie_teen     peak 22 W/kg (worst 26), over 15 W/kg 20% of the rise, hands 0.11
farmer          peak 15 W/kg (worst 19), over 15 W/kg 1% of the rise, hands 0.07
hoodie_premium  peak 18 W/kg (worst 21), over 15 W/kg 7% of the rise, hands 0.08
one_arm         peak 15 W/kg (worst 17), over 15 W/kg 1% of the rise, hands 0.06
mutant_arm      peak 18 W/kg (worst 22), over 15 W/kg 3% of the rise, hands 0.06
lanky_stalker   peak 19 W/kg (worst 27), over 15 W/kg 10% of the rise, hands 0.18
bloated_giant   peak 23 W/kg (worst 27), over 15 W/kg 36% of the rise, hands 0.21
```

## Step 1: Post-Freeze Cast-2 Audit (shipped keep/ vs ~/zombie-lab-cast2)
```
ball          keep/cast2_ball.pt             n~60 | blocks 0.4: 55%/65% 14s | blocks 0.8: 23%/28% nans | blocks 1: 17%/32% nans | walls 0.4: 53%/68% 14s | walls 0.8: 18%/37% nans | walls 1: 10%/20% nans | any 0.4: 65%/82% 13s | any 0.8: 33%/63% 22s | any 1: 30%/45% nans
ball          t6_ball/latest.pt              n~60 | blocks 0.4: 50%/63% 15s | blocks 0.8: 23%/38% nans | blocks 1: 15%/25% nans | walls 0.4: 48%/65% 16s | walls 0.8: 23%/38% nans | walls 1: 15%/25% nans | any 0.4: 60%/78% 13s | any 0.8: 37%/50% nans | any 1: 25%/40% nans
big_head      keep/cast2_big_head.pt         n~60 | blocks 0.4: 77%/80% 10s | blocks 0.8: 72%/78% 11s | blocks 1: 58%/65% 13s | walls 0.4: 75%/78% 11s | walls 0.8: 72%/75% 11s | walls 1: 68%/73% 12s | any 0.4: 88%/95% 10s | any 0.8: 88%/95% 10s | any 1: 73%/85% 10s
big_head      t6_big_head/latest.pt          n~60 | blocks 0.4: 73%/78% 10s | blocks 0.8: 70%/80% 10s | blocks 1: 62%/78% 13s | walls 0.4: 77%/78% 10s | walls 0.8: 73%/77% 10s | walls 1: 68%/72% 11s | any 0.4: 87%/93% 9s | any 0.8: 82%/93% 9s | any 1: 83%/95% 10s
tiny_husk     keep/cast2_tiny_husk.pt        n~60 | blocks 0.4: 85%/88% 7s | blocks 0.8: 70%/78% 9s | blocks 1: 58%/65% 12s | walls 0.4: 83%/83% 8s | walls 0.8: 63%/68% 11s | walls 1: 55%/65% 11s | any 0.4: 87%/95% 7s | any 0.8: 78%/92% 8s | any 1: 67%/82% 10s
tiny_husk     t7_tiny_husk/latest.pt         n~60 | blocks 0.4: 83%/87% 7s | blocks 0.8: 68%/73% 11s | blocks 1: 52%/67% 13s | walls 0.4: 82%/83% 8s | walls 0.8: 67%/72% 10s | walls 1: 52%/60% 14s | any 0.4: 87%/95% 7s | any 0.8: 85%/95% 7s | any 1: 75%/82% 10s
half_crawler   keep/cast2_half_crawler.pt         0.00: came   5% up  84% falls 0.4 v 0.06/0.12 | 0.25: came  47% up  88% falls 0.4 v 0.05/0.11 | 0.50: came  31% up  88% falls 0.4 v 0.04/0.11 | 0.75: came  25% up  87% falls 0.5 v 0.03/0.11
half_crawler   t5_half_crawler/latest.pt          0.00: came   4% up  84% falls 0.4 v 0.07/0.12 | 0.25: came  49% up  87% falls 0.4 v 0.05/0.11 | 0.50: came  43% up  87% falls 0.4 v 0.03/0.11 | 0.75: came  30% up  83% falls 0.4 v 0.02/0.11
one_leg        keep/cast2_one_leg.pt              0.00: came  16% up  89% falls 0.7 v 0.16/0.22 | 0.25: came  79% up  90% falls 0.7 v 0.15/0.21 | 0.50: came  76% up  89% falls 0.7 v 0.13/0.21 | 0.75: came  72% up  90% falls 0.7 v 0.12/0.22
one_leg        t2_one_leg/latest.pt               0.00: came  15% up  94% falls 0.8 v 0.15/0.22 | 0.25: came  73% up  94% falls 0.9 v 0.14/0.21 | 0.50: came  68% up  94% falls 1.0 v 0.13/0.21 | 0.75: came  66% up  92% falls 1.0 v 0.11/0.21
half_crawler  ground 0: within 5 s 57%, 10 s 61%, 20 s 71%
half_crawler  ground 0: within 5 s 58%, 10 s 61%, 20 s 71%
one_leg       ground 0.6: within 5 s 80%, 10 s 84%, 20 s 87%
one_leg       ground 0.6: within 5 s 96%, 10 s 97%, 20 s 99%
ball          ground 0.6: within 5 s 44%, 10 s 71%, 20 s 90%
ball          ground 0.6: within 5 s 42%, 10 s 69%, 20 s 88%
knuckle_brute keep/cast2_knuckle_brute.pt    n~60 | blocks 0.4: 63%/70% 10s | blocks 0.8: 40%/45% nans | blocks 1: 25%/32% nans | walls 0.4: 65%/68% 11s | walls 0.8: 20%/27% nans | walls 1: 13%/22% nans | any 0.4: 78%/85% 10s | any 0.8: 52%/70% 13s | any 1: 38%/52% 28s
riot_officer  keep/cast2_people5.pt          n~60 | blocks 0.4: 70%/78% 9s | blocks 0.8: 45%/55% 19s | blocks 1: 37%/45% nans | walls 0.4: 73%/77% 9s | walls 0.8: 53%/58% 14s | walls 1: 37%/52% 26s | any 0.4: 83%/95% 8s | any 0.8: 65%/82% 11s | any 1: 50%/68% 15s
bride         keep/cast2_people5.pt          n~60 | blocks 0.4: 80%/85% 7s | blocks 0.8: 57%/63% 14s | blocks 1: 35%/48% nans | walls 0.4: 78%/82% 8s | walls 0.8: 57%/65% 13s | walls 1: 53%/60% 14s | any 0.4: 88%/95% 7s | any 0.8: 65%/83% 11s | any 1: 57%/78% 13s
chef          keep/cast2_people5.pt          n~60 | blocks 0.4: 55%/65% 12s | blocks 0.8: 40%/48% nans | blocks 1: 33%/43% nans | walls 0.4: 73%/77% 11s | walls 0.8: 43%/62% 16s | walls 1: 32%/45% nans | any 0.4: 73%/92% 10s | any 0.8: 52%/82% 14s | any 1: 45%/70% 20s
old_woman     keep/cast2_people5.pt          n~60 | blocks 0.4: 45%/63% 16s | blocks 0.8: 18%/27% nans | blocks 1: 15%/28% nans | walls 0.4: 50%/65% 16s | walls 0.8: 27%/47% nans | walls 1: 22%/40% nans | any 0.4: 43%/73% 17s | any 0.8: 23%/55% 23s | any 1: 22%/47% nans
runner        keep/cast2_people5.pt          n~60 | blocks 0.4: 85%/88% 8s | blocks 0.8: 58%/70% 11s | blocks 1: 48%/58% 17s | walls 0.4: 87%/87% 6s | walls 0.8: 83%/85% 8s | walls 1: 60%/68% 11s | any 0.4: 90%/95% 6s | any 0.8: 80%/90% 8s | any 1: 73%/78% 9s
```

## Step 2/CLIMBS: Cast-1 Margins & Step Heights AFTER CLIMBS (hip_y & knee x1.4, wmax x0.75)
```
office_worker     73.7 kg  hip  2.70  knee  2.84  spine  1.50  l_shoulder  6.16  r_shoulder  6.13
nurse             60.2 kg  hip  2.86  knee  2.99  spine  1.54  l_shoulder  7.21  r_shoulder  7.02
builder          146.1 kg  hip  2.57  knee  2.83  spine  1.46  l_shoulder  7.18  r_shoulder  6.75
hoodie_teen       77.1 kg  hip  2.38  knee  2.70  spine  1.36  l_shoulder  5.91  r_shoulder  5.99
farmer            74.6 kg  hip  3.07  knee  2.95  spine  1.71  l_shoulder  6.19  r_shoulder  6.13
hoodie_premium    81.6 kg  hip  2.32  knee  2.62  spine  1.33  l_shoulder  6.00  r_shoulder  6.09
one_arm           78.1 kg  hip  2.83  knee  2.93  spine  1.59  l_shoulder 249.62  r_shoulder  6.28
mutant_arm        75.6 kg  hip  2.33  knee  2.69  spine  1.18  l_shoulder  8.78  r_shoulder  5.52
lanky_stalker     30.9 kg  hip  2.56  knee  3.01  spine  1.27  l_shoulder  4.52  r_shoulder  4.58
---
office_worker  leg 0.78 m; can push up from a step of L 0.07 R 0.14 m; tallest block at 80 % ground 0.51 m, typical 0.20 m
nurse          leg 0.71 m; can push up from a step of L 0.13 R 0.13 m; tallest block at 80 % ground 0.46 m, typical 0.18 m
builder        leg 0.75 m; can push up from a step of L 0.11 R 0.05 m; tallest block at 80 % ground 0.50 m, typical 0.19 m
hoodie_teen    leg 0.72 m; can push up from a step of L 0.14 R 0.14 m; tallest block at 80 % ground 0.48 m, typical 0.19 m
farmer         leg 0.77 m; can push up from a step of L 0.05 R 0.15 m; tallest block at 80 % ground 0.50 m, typical 0.19 m
hoodie_premium leg 0.73 m; can push up from a step of L 0.12 R 0.05 m; tallest block at 80 % ground 0.47 m, typical 0.18 m
one_arm        leg 0.76 m; can push up from a step of L 0.15 R 0.10 m; tallest block at 80 % ground 0.50 m, typical 0.19 m
mutant_arm     leg 0.62 m; can push up from a step of L 0.12 R 0.07 m; tallest block at 80 % ground 0.42 m, typical 0.16 m
lanky_stalker  leg 1.04 m; can push up from a step of L 0.20 R 0.26 m; tallest block at 80 % ground 0.66 m, typical 0.26 m
```

## Step 3: Wave 1A Launched (2026-12-31T17:31:25Z)
- e1_humanoid11 (pid 23709)
- e1_one_arm (pid 23710)
- e1_lanky_stalker (pid 23711)

## Optimization Study Complete (2026-12-31T18:08Z)
- Full report committed to `docs/MID_TIER_PC_OPTIMIZATION.md`.
- Recommendation for Step 6: add optional terrain DAgger distillation (`Lite [176,128]` / `[144,112]`) + per-row INT8w binary export track alongside FP32 teachers.

## Wave 1A Check-in #1 — 1h Mark (2026-12-31T18:31Z)
- Internal SSD: 13 GiB free (untouched). `/Volumes/ogma-store`: 694 GiB free.
- `e1_humanoid11` (PID 23709, 61.5M / 240M, 17.4k sps, ~2.85h left): `kl=0.016`, `std=0.14`, `ground=[0.380, 0.408, 0.375, 0.432, 0.366]`, `T` climbed linearly `0.346 -> 0.400` with `t_ok=0.65-0.71`. `builder` caught up (`up 0.70, rise 0.78, rise0 0.87, t_ok 0.67`). All 11 `W/kg 4.6-6.4` (`hoodie_teen 6.2`). All 6 DR params now at 100% ramp.
- `e1_one_arm` (PID 23710, 52.2M / 150M, 14.6k sps, ~1.86h left): `ground=[0.195, 0.347, 0.191, 0.362, 0.188]`, `T 0.100 -> 0.256`, `t_ok=0.76-0.84`, `rise=0.84`, `own=0.85`, `W/kg=5.5`.
- `e1_lanky_stalker` (PID 23711, 48.3M / 150M, 13.5k sps, ~2.10h left): `ground=[0.168, 0.288, 0.165, 0.296, 0.161]`, `T 0.100 -> 0.222`, `t_ok=0.69-0.79`, `rise=0.87`, `own=0.90`, `W/kg=6.8`.
- **Curriculum pacing fix via `control.json`:** Because `2,046` envs runs half as many episode rounds per million steps as `1,020` envs and `t_ok` sits at `65-84%`, raised symmetric `t_up=t_dn` (`0.03 -> 0.07` on `e1_humanoid11`, `0.03 -> 0.05` on `e1_one_arm` and `e1_lanky_stalker`) so equilibrium stays unchanged at 50% while letting the terrain ladder reach `T ~ 0.7-0.85` within the step budget.

## Wave 1A Check-in #2 — 2h Mark (2026-12-31T19:31Z)
- Internal SSD: 13 GiB free (untouched). `/Volumes/ogma-store`: 694 GiB free.
- All 3 `control.json` updates (`t_up=t_dn`) picked up cleanly; `kl=0.015-0.016`.
- `e1_humanoid11` (PID 23709, 123.1M / 240M, 17k sps, ~1.9h left): `ground=[0.465, 0.505, 0.458, 0.598, 0.418]`, all 11 bodies at `T=0.45-0.53`, `t_ok=0.52-0.63`, `up=0.71-0.79`, `rise=0.71-0.87`, `W/kg=4.4-6.3` (`hoodie_teen 6.0`).
- `e1_one_arm` (PID 23710, 103.8M / 150M, 14k sps, ~55 min left): `ground=[0.331, 0.465, 0.319, 0.547, 0.300]`, `T=0.41`, `t_ok=0.62`, `rise=0.78`, `own=0.83`, `W/kg=5.5`.
- `e1_lanky_stalker` (PID 23711, 96.6M / 150M, 13k sps, ~68 min left): `ground=[0.272, 0.377, 0.261, 0.448, 0.243]`, `T=0.33`, `t_ok=0.63`, `rise=0.77`, `own=0.76`, `W/kg=6.9`.

## Wave 1A Check-in #3 & Wave 1B Start — 3h Mark (2026-12-31T20:30Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 694 GiB free.
- **`e1_one_arm` FINISHED** (150M steps, PID 23710 exited cleanly): final `ground=[0.452, 0.505, 0.425, 0.635, 0.380]`, `T=0.49`, `t_ok=0.60`, `rise=0.71`, `own=0.72`, `W/kg=5.2`. (Will run full `reach.py`/`recover.py`/`power.py` gate at Wave 1 end.)
- `e1_lanky_stalker` (PID 23711, 143.6M / 150M, ~7 min left): `ground=[0.379, 0.422, 0.354, 0.533, 0.318]`, `T=0.40`, `t_ok=0.56`, `rise=0.79`, `own=0.81`, `W/kg=6.6`.
- `e1_humanoid11` (PID 23709, 182.0M / 240M, ~55 min left): `ground=[0.535, 0.545, 0.520, 0.681, 0.454]`, all 11 bodies at `T=0.50-0.61` (`chef/runner 0.61, nurse 0.60`), `t_ok=0.49-0.69`, `W/kg=4.4-6.1`.
- **Wave 1B started:** Launched `e1_mutant_arm` (140M steps, 1,020 envs, 3 threads, from `mutant_arm_0610.pt`, `t_up=t_dn=0.05`, DR `[20, 70]`).

## `e1_lanky_stalker` Complete & `e1_bloated_giant` Launched (2026-12-31T20:40Z)
- **`e1_lanky_stalker` FINISHED** (150M steps, PID 23711): final `ground=[0.379, 0.422, 0.354, 0.533, 0.318]`, `T=0.41`, `t_ok=0.54`, `rise=0.82`, `own=0.84`, `W/kg=6.6`.
- `e1_mutant_arm` healthy (PID 10590, 7.8M / 140M, 13k sps, `up=0.85, rise=0.87, t_ok=0.72, T=0.17, kl=0.015`).
- `e1_humanoid11` (PID 23709, 193.8M / 240M, ~45 min left): `ground=[0.553, 0.549, 0.534, 0.694, 0.462]`, `chef=0.63, runner=0.62, bride=0.60`.
- Launched **`e1_bloated_giant`** (140M steps, 1,020 envs, 3 threads, from `giant_g7.pt`, `super_wkg=10.0, super_walk=6.5, c_super=0.8`, `t_up=t_dn=0.05`, DR `[20, 70]`, `--mirror 0`).

## `e1_humanoid11` Complete & `e1_legless` Launched — Wave 1B (2026-12-31T21:30Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 694 GiB free.
- **`e1_humanoid11` FINISHED** (240M steps, PID 23709 exited cleanly at ~21:25Z, `std=0.12`, `kl=0.016`, `17k sps`):
  - Final `ground (broken, blocks, rubble, walls, mixed)`: **`[0.617, 0.576, 0.595, 0.737, 0.497]`** (`tlev=0.607`, `tlk=[0.621, 0.577, 0.598, 0.739, 0.499]`, `level_chr=0.015`).
  - Per-body final metrics (239.6M): `chef` `T=0.67` (`W/kg=4.6`), `runner` `T=0.66` (`6.1`), `nurse` `T=0.65` (`5.2`), `bride` `T=0.64` (`5.2`), `riot_officer` `T=0.62` (`5.3`), `old_woman` `T=0.60` (`4.3`), `hoodie_teen` `T=0.59` (`5.9`), `farmer` `T=0.58` (`5.0`), `office_worker` `T=0.57` (`5.4`), `builder` `T=0.57` (`5.2`), `hoodie_premium` `T=0.54` (`5.3`); `t_ok=0.46-0.63`, `up=0.67-0.77`, `rise=0.69-0.90`.
  - Early gate evals (`reach.py`, `recover.py`, `score.py --only rise --procs 2`, and zero-shot `train/reskin_probe.py`) launched in background (`eval_w1_part1.sh`, PID 73949, 2 threads).
- **`e1_mutant_arm`** (PID 10590, 47.0M / 140M, 13k sps, ~1h58m left): `ground=[0.257, 0.367, 0.253, 0.402, 0.236]`, `T=0.30-0.31`, `t_ok=0.66-0.70`, `up=0.78-0.80`, `rise=0.79-0.83`, `own=0.74-0.86`, `W/kg=5.4`.
- **`e1_bloated_giant`** (PID 21284, 38.5M / 140M, 13k sps, ~2h10m left): `ground=[0.185, 0.210, 0.186, 0.257, 0.169]`, `T=0.22`, `t_ok=0.62`, `up=0.71`, `rise=0.89`, `own=0.93`, `W/kg=7.0`, `burst=0.092`.
- **Launched `e1_legless`** (PID 71808, 120M steps, 1,020 envs, 3T, `--init runs/keep/legless_0430.pt --terrain 1 --tlev 0.15 --std-min 0.12 --reset-std 0.18 --mirror 0`, `feeble=0, cr_flat=0.35, w_clamber=4, fric=0.5-1.3, t_flat=0.2, t_up=t_dn=0.05`, `t_event` `[0.05,0.20,5,35]`, `t_loose` `[0.05,0.15,5,35]`, DR `[20,60]`): started cleanly at `20k sps` (`1.3M`: `up=0.91, rise=0.43, rise0=0.79, T=0.16, t_ok=0.85, W/kg=3.1, kl=0.016`, ETA ~23:10Z).
- Added [train/reskin_probe.py](train/reskin_probe.py) (zero-shot unseen humanoid XML robustness probe).

## `e1_humanoid11` Gate Diagnostic & Eval-DR Fix (2026-12-31T21:55Z)
- **Bug caught in eval scripts:** `train/reach.py`, `train/recover.py`, and `train/terrain_eval.py` inherited `ck["env_params"]` without zeroing `dr_*` or standardizing `fric_lo/fric_hi`. Thus `e1_humanoid11` ran under FULL DR (`dr_mass=0.10, dr_pd=0.15, dr_damp=0.15, dr_sol=0.25, dr_touch=0.20, dr_delay=0.08, fric=0.5-1.3`) while `cast2_people5.pt` ran at `dr=0, fric=0.7-1.2`.
- **DR-stressed diagnostic (`eval_w1_part1.log`, 5 Cast-2 people, `n~56` vs `cast2_people5` `n~60`):**
  - `riot_officer`: `any 0.4/0.8/1.0` 95/82/68% -> 80/55/43% (-15/-27/-25), `blocks 1.0` 45->30%, `walls 0.4/0.8/1.0` 77/58/52% -> 88/59/46%.
  - `bride`: `any 0.4/0.8/1.0` 95/83/78% -> 88/70/66% (-7/-13/-12), `blocks 1.0` 48->54%, `walls 0.8` 65->75%.
  - `chef`: `any 0.4/0.8/1.0` 92/82/70% -> 71/59/48% (-21/-23/-22), `blocks 0.4` 65->79%, `walls 0.4` 77->82%.
  - `old_woman`: `any 0.4/0.8/1.0` 73/55/47% -> 59/41/30% (-14/-14/-17), `blocks 0.4/0.8` 63/27% -> 70/32%.
  - `runner`: `any 0.4/0.8/1.0` 95/90/78% -> 88/79/70% (-7/-11/-8), `walls 0.4/1.0` 87/68% -> 95/80%.
- **Apples-to-apples `dr=0, fric=0.7-1.2` diagnostic (`riot_officer` & `chef`):**
  - `riot_officer`: `any 0.8/1.0` jumped 55/43% -> **72%/59%** (-10/-9 pts vs `cast2_people5` 82/68%).
  - `chef`: `any 0.8/1.0` jumped 59/48% -> **74%/55%** (-8/-15 pts vs `cast2_people5` 82/70%).
- **Root cause:** Two factors: (1) eval-DR confounder (`reach.py`/`recover.py`/`terrain_eval.py` now patched to default `dr_*=0, fric=0.7-1.2` before `--set`), and (2) real under-training on non-tough terrains (`broken`/`rubble`/`mixed`) because `e1_humanoid11` ran 240M steps across 11 bodies (21.8M/body vs 86M/body in `cast2_people5`) with `t_tough=0.55` (ending `tlk=[0.621, 0.577, 0.598, 0.739, 0.499]` vs `cast2_people5` `[0.853, 0.686, 0.806, 0.866, 0.615]`).
- **Action:**
  - Patched `reach.py`, `recover.py`, `terrain_eval.py` to zero DR & standardize `fric=0.7-1.2` by default.
  - Lowered `t_tough` live to `0.20` via `control.json` on active `e1_mutant_arm` (`67.9M/140M`, `T=0.36`) and `e1_bloated_giant` (`58.8M/140M`, `T=0.26`, `burst=0.081`).
  - Planned Stage-2 continuation **`e1_humanoid11_s2`** (+160M steps from `e1_humanoid11/latest.pt`, omitting `--tlev` to restore `tlk`, `t_tough=0.20`, `t_up=t_dn=0.06`, DR active) once `e1_legless` (`30.7M/120M`, `19k sps`, `T=0.31`, `t_ok=0.83`) frees its slot (~22:55Z).
  - Launched clean `dr=0` Wave-1 part-1 eval (`eval_w1_clean.sh`, PID 941, 2T) covering `e1_one_arm`, `e1_lanky_stalker`, `e1_humanoid11` (6 Cast-1 bodies), `recover.py`, `eval_power.py`, and `reskin_probe.py`.

## Wave 1 Clean `dr=0` Part-1 Results & Mid-Run Check (2026-12-31T22:22Z)
- Confirmed `control.json` `{"env": {"t_tough": 0.2}}` picked up on both `e1_mutant_arm` (line 116) and `e1_bloated_giant` (line 101).
- Active Wave 1B (`/` 13 GiB free, `ogma-store` 694 GiB free):
  - `e1_legless` (PID 71808): **65.3M / 120M** (21k sps, ETA ~23:05Z), `ground=[0.500, 0.438, 0.461, 0.480, 0.439]`, `T=0.47`, `t_ok=0.74-0.77`, `up=0.90`, `W/kg=2.9`.
  - `e1_mutant_arm` (PID 10590): **92.0M / 140M** (14k sps, ETA ~23:18Z), `ground=[0.407, 0.434, 0.387, 0.520, 0.342]` (`broken`/`rubble` jumped +11.7/+10.5 pts after `t_tough=0.20`), `T=0.42`, `t_ok=0.64`, `rise=0.82`, `own=0.87`, `W/kg=5.3`.
  - `e1_bloated_giant` (PID 21284): **82.3M / 140M** (14k sps, ETA ~23:28Z), `ground=[0.297, 0.288, 0.305, 0.399, 0.239]`, `T=0.31`, `t_ok=0.66`, `rise=0.90`, `own=0.89`, `W/kg=6.6`, `burst=0.076` (down from 0.114).
- Clean `dr=0` `reach.py` (`any 1.0`, 30 s, vs flat-trained Cast-1 baseline, `eval_w1_clean.log` still running `power` + `reskin_probe.py`):
  - `office_worker`: 27% -> **47%** (+20) | `rec 0/0.6`: **100% / 97%** | `power`: **14 W/kg** (worst 16, 0% >15)
  - `nurse`: 43% -> **67%** (+24) | `rec 0/0.6`: **100% / 99%** | `power`: **15 W/kg** (worst 16, 1% >15)
  - `builder`: 17% -> **34%** (+17) | `rec 0/0.6`: **99% / 92%** | `power`: **11 W/kg** (worst 12, 0% >15)
  - `hoodie_teen`: 37% -> **81%** (+44) | `rec 0/0.6`: **100% / 98%**
  - `farmer`: 20% -> **40%** (+20) | `rec 0/0.6`: **99% / 94%**
  - `hoodie_premium`: 30% -> **57%** (+27) | `rec 0/0.6`: **99% / 96%**
  - `one_arm`: 18% -> **42%** (+24) | `rec 0/0.6`: **100% / 91%** (was 98/87)
  - `lanky_stalker`: 33% -> **59%** (+26) | `rec 0/0.6`: **100% / 89%** (was 100/82)
  - Cast-2 5 inside `e1_humanoid11` `rec 0/0.6` (before `s2`): `riot_officer` 100/96, `bride` 100/99, `chef` 100/99, `old_woman` 99/95, `runner` 99/97 (vs `cast2_people5` 99/99, 100/99, 99/99, 100/98, 99/99).

## Wave 1 Clean Power + Reskin Probe Complete, `e1_legless` Done & `e1_humanoid11_s2` Launched (2026-12-31T23:05Z)
- **Wave-1 part-1 `eval_power.py` (`score.py --only rise --trials 20 --procs 2`) — all 13 pass `<= 20 W/kg`!**
  - `office_worker` **14** (worst 16, 0% >15, hands 0.05) | `nurse` **15** (16, 1%, 0.06) | `builder` **11** (12, 0%, 0.05)
  - `hoodie_teen` **17** (19, 7%, 0.05; down from **22 W/kg** baseline!) | `farmer` **12** (12, 0%, 0.04) | `hoodie_premium` **14** (16, 0%, 0.06)
  - `riot_officer` **14** (17, 0%, 0.05) | `bride` **15** (18, 1%, 0.06) | `chef` **12** (13, 0%, 0.06) | `old_woman` **9** (11, 0%, 0.04) | `runner` **20** (23, 15%, 0.06)
  - `one_arm` **15** (18, 1%, 0.05) | `lanky_stalker` **20** (25, 17%, 0.19)
- **Zero-shot reskin probe (`train/reskin_probe.py`, `e1_humanoid11/latest.pt` on unseen humanoid XML variants, `n=44-64`):**
  - `base_ow`: flat up 75% (0.27 m/s) | `reach0.6` 68%/82% | `rec0` 100%/100% | `rec0.6` 97%/100%
  - `heavy_p12` (+12% mass): flat up 74% (0.27) | `reach0.6` 75%/82% | `rec0` 98%/100% | `rec0.6` 91%/98%
  - `light_m12` (-12% mass): flat up 76% (0.28) | `reach0.6` 73%/84% | `rec0` 100%/100% | `rec0.6` 100%/100%
  - `long_limb10` (+10% limbs): flat up 75% (0.27) | `reach0.6` 77%/84% | `rec0` 100%/100% | `rec0.6` 92%/97%
  - `asym_combo` (+12% mass, -15% force, +/-8% asym leg): flat up 66% (0.25) | `reach0.6` 43%/64% | `rec0` 81%/100% | `rec0.6` 72%/91%
- **`e1_legless` FINISHED** (120M steps, PID 71808 exited cleanly): final `ground=[0.748, 0.595, 0.635, 0.678, 0.599]`, `T=0.66`, `t_ok=0.70`, `up=0.88`, `W/kg=2.9`. `dr=0` eval (`eval_legless.sh`, PID 72175) running.
- **Launched `e1_humanoid11_s2`** (PID 72172, 160M steps, 2,046 envs, 4T, `--init runs/e1_humanoid11/latest.pt --terrain 1` omitting `--tlev` to restore `tlk`, `t_tough=0.20, t_up=t_dn=0.06, dr_sol=0.20, dr_touch=0.15, dr_delay=0.04, --mirror 0`, `--anneal {}`).
- Wave 1B nearing finish: `e1_mutant_arm` `135.8M/140M` (`ground=[0.528, 0.458, 0.498, 0.570, 0.400]`, `T=0.50`, ETA ~23:09Z); `e1_bloated_giant` `126.0M/140M` (`ground=[0.408, 0.326, 0.436, 0.470, 0.300]`, `T=0.39`, `rise=0.89`, `W/kg=6.5`, `burst=0.066`, ETA ~23:20Z).

## Wave 1B Complete & Cast-2 Outliers (`knuckle_brute`, `ball`) Launched (2026-12-31T23:22Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 694 GiB free.
- **`e1_legless` `dr=0` gate PASS** (`eval_legless.log`):
  - `terrain_eval.py` (vs `legless_0430.pt`): `0.25`: came 70%->**77%** (up 84%, falls 0.8->**0.4**) | `0.50`: came 52%->**69%** (+17 pts, up 83%, falls 1.2->**0.5**) | `0.75`: came 46%->**60%** (+14 pts, up 83%, falls 1.7->**0.6**).
  - `recover.py` (`0 / 0.6` within 20s): **68% / 69%** (baseline 68/71%). `eval_power.py`: **peak 10 W/kg** (worst 12, **0% >15**).
- **`e1_mutant_arm` FINISHED** (140M steps, PID 10590 exited cleanly): final `ground=[0.546, 0.465, 0.515, 0.575, 0.407]`, `T=0.51`, `t_ok=0.60`, `up=0.76`, `rise=0.77`, `own=0.74`, `W/kg=5.1`, `burst=0.006`.
- **`e1_bloated_giant` FINISHED** (140M steps, PID 21284 exited cleanly): final `ground=[0.438, 0.339, 0.475, 0.494, 0.316]`, `T=0.42`, `t_ok=0.61`, `up=0.68`, `rise=0.87`, `own=0.89`, `W/kg=6.7`, `burst=0.072`.
  - Clean `dr=0` evals (`eval_w1b.sh`, PID 90664, 2T) launched for `e1_mutant_arm` and `e1_bloated_giant`.
- **`e1_humanoid11_s2`** (PID 72172): **24.9M / 160M** (24k sps, ETA ~00:55Z), `ground=[0.640, 0.574, 0.613, 0.741, 0.507]`, all 11 bodies `T=0.61-0.65`.
- **Launched Cast-2 terrain outliers** (100M steps, 1,020 envs, 3T each, omitting `--tlev` to restore `tlk`, `t_tough=0.40, t_up=t_dn=0.05`, DR `[10,50]` with `dr_sol=0.20, dr_touch=0.15, dr_delay=0.04`, `--mirror 0`):
  - `e1_knuckle_brute` (PID 90660, from `cast2_knuckle_brute.pt`, `w_clamber=7, w_climb=4, c_lift=0.4, vig_muscle=0.6, std_min=0.16`).
  - `e1_ball` (PID 90661, from `cast2_ball.pt`, `w_clamber=7, w_climb=4, c_lift=0.4, p_bear=0.25, std_min=0.16`).

## Wave 1B Final `dr=0` Gate Results & Option B Decision (2026-12-31T23:42Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 694 GiB free.
- **`e1_mutant_arm` (140M) — PASS:**
  - `reach.py` (`dr=0`, `n~60`): `blocks 0.4/0.8/1.0` = `73%/32%/23%` | `walls` = `75%/38%/38%` | `any` = `90%/67%/**57%**` (**+40 pts** vs 17% baseline!).
  - `recover.py` (`0 / 0.6`, 20 s): **100% / 94%** (baseline 99% / 92%).
  - `eval_power.py`: **peak 16 W/kg** (worst 21, 2% >15, hands 0.04).
- **`e1_bloated_giant` (140M) — huge gains, 1 W/kg over cap -> queued 40M power-polish (`e1_bloated_giant_pow`):**
  - `reach.py` (`dr=0`, `n~61`): `blocks 0.4/0.8/1.0` = `70%/33%/23%` | `walls` = `66%/33%/21%` | `any` = `75%/49%/**48%**` (**+38 pts** vs 10% baseline!).
  - `recover.py` (`0 / 0.6`, 20 s): **100% / 84%** (baseline 99% / **73%, +11 pts!**).
  - `eval_power.py`: **peak 21 W/kg** (worst 25, 20% >15, hands 0.17; improved from 23 W/kg, 36% >15 baseline).
  - **Decision:** Run 40M-step power-polish `e1_bloated_giant_pow` (`super_wkg=8.0, super_walk=6.0, c_super=1.2`, DR active, omitting `--tlev`) in the next freed slot (~01:30Z); promote ONLY if peak `<= 20 W/kg` and `any 0.8/1.0` & `rec0.6` stay within `-3 pts` of `e1_bloated_giant`.
- Active runs (23:42Z):
  - `e1_humanoid11_s2` (PID 72172): **45.8M / 160M** (20-21k sps, ETA ~01:13Z), `ground=[0.692, 0.589, 0.653, 0.756, 0.534]`, all 11 bodies `T=0.61-0.68`.
  - `e1_knuckle_brute` (PID 90660): **15.7M / 100M** (13k sps, ETA ~01:30Z), `ground=[0.834, 0.568, 0.746, 0.726, 0.557]`, `T=0.69, rise=0.90, own=0.92, W/kg=6.7`.
  - `e1_ball` (PID 90661): **16.3M / 100M** (13k sps, ETA ~01:29Z), `ground=[0.616, 0.449, 0.682, 0.678, 0.432]`, `T=0.58, rise=0.80, own=0.82, W/kg=5.8`.

## `e1_humanoid11_s2`, `e1_knuckle_brute`, `e1_ball` Complete & Next Wave Launched (2027-01-01T01:36Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 694 GiB free.
- **`e1_humanoid11_s2` FINISHED** (160M steps, 400M cumulative from `cast2_people5.pt`, PID 72172 exited cleanly):
  - Final `tlk`: **`[0.853, 0.633, 0.798, 0.805, 0.613]`** (`tlev=0.740`, catching `cast2_people5.pt` `[0.853, 0.686, 0.806, 0.866, 0.615]` on broken/rubble/mixed WITH full DR and 11 bodies!).
  - All 11 bodies finished at **`T=0.69-0.80`**: `chef 0.80, runner 0.80, nurse 0.77, bride 0.76, riot_officer 0.75, old_woman 0.75, hoodie_teen 0.73, office_worker 0.70, farmer 0.70, builder 0.69, hoodie_premium 0.69`; mean `W/kg=4.2-6.0`.
- **`e1_knuckle_brute` FINISHED** (100M steps, PID 90660 exited cleanly):
  - Final `tlk`: **`[0.923, 0.631, 0.833, 0.783, 0.610]`** (`tlev=0.756`, up from `cast2_knuckle_brute.pt` `[0.817, 0.572, 0.732, 0.722, 0.554]`, +5.6 to +10.6 pts across all 5 kinds!), `T=0.76, rise=0.87, own=0.89, W/kg=6.8`.
- **`e1_ball` FINISHED** (100M steps, PID 90661 exited cleanly):
  - Final `tlk`: **`[0.666, 0.480, 0.762, 0.705, 0.459]`** (`tlev=0.614`, up from `cast2_ball.pt` `[0.614, 0.463, 0.676, 0.697, 0.437]`), `T=0.61, rise=0.72, own=0.79, W/kg=5.8`.
- **Gate eval (`eval_h11s2_kb_ball.sh`, PID 30509, 2T) launched:** `dr=0` `reach.py`/`recover.py`/`eval_power.py` + DR-stressed 5-body `reach.py` vs `cast2_people5.pt` + `reskin_probe.py`.
- **Next wave launched (3 concurrent, 9T, `--mirror 0`, omitting `--tlev`):**
  - `e1_half_crawler` (PID 30504, 100M, from `t5_half_crawler/latest.pt`, `cr_flat=0.42, w_clamber=4, p_fallen=0.35, std_min=0.14`, DR `[10,50]`).
  - `e1_bloated_giant_pow` (PID 30505, 40M, from `e1_bloated_giant/latest.pt`, `super_wkg=8.0, super_walk=6.0, c_super=1.2, t_tough=0.20`, DR active).
  - `e1_one_leg` (PID 30506, 40M DR polish, from `t2_one_leg/latest.pt`, `t_tough=0.20, std_min=0.12`, DR `[5,30]`).

## Option A Decision (Zero-Regression Humanoid Split), `e1_one_leg` Complete & `e1_big_head` Launched (2027-01-01T02:19Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 693 GiB free.
- **`e1_humanoid11_s2` vs `cast2_people5.pt` (`eval_h11s2_kb_ball.log`, `reach.py` 30 s):**
  - 5 Cast-2 people (`dr=0`, `cast2_people5` -> `h11_s2`): `riot_officer` `any` 95/82/68 -> 86/69/64, `bride` 95/83/78 -> 91/81/78, `chef` 92/82/70 -> 88/74/48, `old_woman` 73/55/47 -> 76/53/36, `runner` 95/90/78 -> 91/91/81. (Mean `any 0.8/1.0`: 78.4/68.2% -> 73.6/61.4%.)
  - 5 Cast-2 people (full DR stress `any 0.8/1.0`): `riot_officer` 69/62 -> 64/54, `bride` 75/73 -> 75/66, `chef` 65/60 -> 59/52, `old_woman` 55/51 -> 50/39, `runner` 80/76 -> 73/71.
  - 6 Cast-1 humanoids (`dr=0`, flat baseline -> `h11_s2`, `any 1.0`): `office_worker` 27->**43%**, `nurse` 43->**60%**, `builder` 17->**43%**, `hoodie_teen` 37->**81%**, `farmer` 20->**41%**, `hoodie_premium` 30->**62%**.
  - Early `rec 0/0.6`: `office_worker` **100/99%**, `nurse` **100/100%**, `builder` **100/95%**, `hoodie_teen` **100/97%**.
- **Option A Decision — Zero-Regression Split (18 unique 50 Hz locomotion nets + 2 pursuit nets):**
  - Retain shipped `runs/keep/cast2_people5.pt` (+ `runs/keep/hunt_dash_40M.pt`) for the 5 Cast-2 people (`riot_officer, bride, chef, old_woman, runner`).
  - Promote `e1_humanoid11_s2` (once `eval_power.py <= 20 W/kg` finishes) for the 6 Cast-1 humanoids + universal reskin base, paired with new **`e1_hunt_rush11`** (11-body pursuit net).
- **Cast-2 outliers `reach.py` (`dr=0`, shipped -> `e1_*`):**
  - `e1_knuckle_brute` **WIN across all 9 cells**: `blocks` 70/45/32 -> **72/50/37**, `walls` 68/27/22 -> **77/45/32**, `any` 85/70/52 -> **93/75/58** (pending `recover`/`power`).
  - `e1_ball` mixed: `blocks` 65/28/32 -> 62/35/28, `walls` 68/37/20 -> 68/32/13, `any` 82/63/45 -> 87/62/50 (pending `recover`/`power`).
- **`e1_one_leg` FINISHED** (40M DR polish, PID 30506 exited cleanly): `tlk=[0.978, 0.741, 0.966, 0.852, 0.882]` (`tlev=0.884`), `T=0.88, up=0.97, W/kg=4.5`.
- **Launched `e1_big_head`** (PID 75997, 40M DR polish, 3T, from `t6_big_head/latest.pt`, omitting `--tlev`, `t_tough=0.20`, DR `[5,30]`, `--mirror 0`).
- Active: `e1_bloated_giant_pow` (`32.6M/40M`, `burst=0.039`, ETA ~02:27Z), `e1_half_crawler` (`55.5M/100M`, `ground=[0.405, 0.324, 0.336, 0.381, 0.287]`, ETA ~02:52Z), `e1_big_head` (just started).

## `e1_humanoid11_s2` / `e1_knuckle_brute` / `e1_ball` Final Gates, `e1_bloated_giant_pow` Done & `e1_hunt_rush11` Launched (2027-01-01T02:35Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 693 GiB free.
- **`e1_humanoid11_s2` (frozen to `runs/keep/engine_humanoid11_base.pt`) — PASS for 6 Cast-1 humanoids + universal reskin base:**
  - `eval_power.py` (all 11 <= 20 W/kg!): `office_worker` **13** (0% >15, rec 100/99), `nurse` **14** (0%, 100/100), `builder` **11** (0%, 100/95), `hoodie_teen` **18** (7%, 100/97), `farmer` **12** (0%, 100/94), `hoodie_premium` **14** (0%, 99/98); (5 Cast-2 inside it: `riot_officer` 14, `bride` 14, `chef` 12, `old_woman` 10, `runner` 19).
  - `reskin_probe.py`: `base_ow` flat 74% (0.28 m/s) `reach0.6` **89%** `rec0/0.6` **100/100%** | `heavy_p12` 82% `100/98%` | `light_m12` 89% `100/100%` | `long_limb10` 77% `100/98%` | `asym_combo` **68%** `97/92%` (up from 64% / 91% in `e1_humanoid11`!).
- **`e1_knuckle_brute` (frozen to `runs/keep/engine_knuckle_brute.pt`) — PROMOTED:** beats `cast2_knuckle_brute.pt` across all 9 `reach.py` cells (`walls 0.8`: 27->45%, `any 1.0`: 52->58%), `rec 0/0.6`: **99/99%** (5s rubble 86->88%), peak **19 W/kg** (<= 20 W/kg).
- **`e1_ball` — RETAINED `cast2_ball.pt`:** `rec 0/0.6` tied (100/90%), power tied (**13 W/kg**), `tlk` higher (0.614 vs 0.577), but 9-cell mean `dr=0` `reach.py` was 48.6% vs 48.9% (`walls 1.0`: 20->13%). Kept `cast2_ball.pt` per strict zero-regression rule (`e1_ball` archived as DR-trained alt).
- Also frozen: `engine_mutant_arm.pt`, `engine_one_arm.pt`, `engine_lanky_stalker.pt`, `engine_legless.pt`.
- **`e1_bloated_giant_pow` FINISHED** (40M steps): `ground=[0.492, 0.335, 0.541, 0.513, 0.337]`, `T=0.44`, `W/kg=6.0`, **`burst=0.038`** (down from 0.072!).
- **Added [train/hunt/rush11.zsh](train/hunt/rush11.zsh) & launched `e1_hunt_rush11`** (PID 92727, 48M steps, 2,046 envs, 4T, `--init runs/keep/engine_humanoid11_base.pt --terrain 1 --tlev .25 --mirror 0`, mild DR `dr_mass=0.06, dr_pd=0.10, dr_damp=0.10, fric=0.55-1.25`).
- Launched `dr=0` eval (`eval_ol_bgp.sh`, PID 92730, 2T) for `e1_one_leg` and `e1_bloated_giant_pow`.
- Active: `e1_half_crawler` (`79.6M/100M`, 23k sps, ETA ~02:50Z), `e1_big_head` (`13.1M/40M`, `ground=[0.979, 0.952, 0.977, 0.971, 0.949]`, `T=0.97`, ETA ~03:04Z), `e1_hunt_rush11` (ETA ~03:20Z).

## `e1_one_leg` Promoted, `e1_bloated_giant_pow` Rejected, `e1_half_crawler` Done & `e1_tiny_husk` Launched (2027-01-01T02:56Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 693 GiB free.
- **`e1_one_leg` (frozen to `runs/keep/engine_one_leg.pt`) — PROMOTED:**
  - `recover.py` (`0 / 0.6`, 20 s): **`100% / 100%`** (5s: 99/99%) vs `t2_one_leg` 99/99% vs shipped `cast2_one_leg.pt` **91/87% (+13 pts on rubble recovery!)**.
  - `terrain_eval.py` (`dr=0`): `0.25`: came 74% (`t2`) -> **77%** (`cast2` 80%, up **94%** vs 91%) | `0.50`: **74%** (ties `cast2`, +6 vs `t2`) | `0.75`: **70%** (+5 vs `t2`, `cast2` 72%, up **94%** vs 90%).
  - `eval_power.py`: **peak 16 W/kg** (0% >15).
- **`e1_bloated_giant_pow` — REJECTED (`runs/keep/engine_bloated_giant.pt` retained from `e1_bloated_giant`):**
  - Tightening `super_wkg=8.0, c_super=1.2` lowered `>15 W/kg` share (20%->9%) **but left peak power at 21 W/kg** (worst 26 vs 25) while dropping `any 1.0` reach **48%->34% (-14 pts)** and `rec 0.6` **84%->73% (-11 pts)**. Kept `e1_bloated_giant` (+38 pts reach, +11 pts rec0.6 vs baseline, 21 W/kg vs 23 W/kg baseline).
- **`e1_half_crawler` FINISHED** (100M steps, PID 30504 exited cleanly): `tlk=[0.409, 0.329, 0.344, 0.383, 0.294]` (`tlev=0.352`, up from `t5_half_crawler` `[0.368, 0.293, 0.297, 0.336, 0.263]` and `cast2_half_crawler` `[0.350, 0.310, 0.305, 0.353, 0.280]`). `dr=0` eval (`eval_hc.sh`, PID 14627) running.
- **Launched `e1_tiny_husk`** (PID 14624, 40M DR polish, 3T, from `runs/keep/cast2_tiny_husk.pt`, `feeble=0, t_tough=0.20`, DR `[5,30]`, omitting `--tlev`, `--mirror 0`).
- Active: `e1_big_head` (`33.9M/40M`, `T=0.97`, ETA ~03:02Z), `e1_hunt_rush11` (`27.5M/48M`, 22k sps, ETA ~03:11Z), `e1_tiny_husk` (ETA ~03:35Z).

## `e1_half_crawler` Promoted, `e1_hunt_rush11` & `e1_big_head` Complete, Wildcard Batch 1 Launched (2027-01-01T03:16Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 693 GiB free.
- **`e1_half_crawler` (frozen to `runs/keep/engine_half_crawler.pt`) — PROMOTED:**
  - `terrain_eval.py` (`dr=0` vs `cast2_half_crawler` / `t5_half_crawler`): `0.25` 46%/48% -> **49%** (`up` 88%) | `0.50` 30%/41% -> **38%** (+8 pts vs shipped!) | `0.75` 28%/30% -> **28%** (`falls` 0.4 vs 0.5).
  - `recover.py` (`0 / 0.6`, 20 s): **71% / 74%** (beats shipped `71/72%`, matches `t5` `71/74%`). `eval_power.py`: **peak 9 W/kg** (0% >15).
- **`e1_hunt_rush11` (frozen to `runs/keep/engine_hunt_rush11.pt`) — COMPLETE (48M steps, mild DR):**
  - Final `tlk`: **`[0.310, 0.322, 0.307, 0.321, 0.300]`** (`tlev=0.312`, matching `hunt_dash_40M.pt` `[0.307, 0.318, 0.305, 0.320, 0.300]`). All 11 humanoids `up=0.84-0.92`, `v=0.50-0.64 / 1.14-1.26 m/s`, `t_ok=0.60-0.84`, `W/kg=4.1-5.9`.
- **`e1_big_head` — COMPLETE (40M DR polish):** `tlk=[0.982, 0.945, 0.980, 0.972, 0.951]` (`tlev=0.966`, `T=0.97, W/kg=5.6`). `dr=0` eval (`eval_bh.sh`, PID 35427) running.
- **Launched Cast-2 DR polish Batch 1** (40M steps, 1,020 envs, 3T each, omitting `--tlev`, `feeble=0, t_tough=0.20`, DR `[5,30]`, `--mirror 0`):
  - `e1_armless` (PID 35423, from `cast2_armless.pt`).
  - `e1_scythe_arm` (PID 35424, from `cast2_scythe_arm.pt`).
- Active: `e1_tiny_husk` (`24.2M/40M`, `ground=[0.975, 0.886, 0.971, 0.954, 0.842]`, ETA ~03:28Z), `e1_armless`, `e1_scythe_arm`.

## `e1_big_head` Gate -> `t6_big_head` Promoted (2027-01-01T03:31Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 693 GiB free.
- **`big_head` `dr=0` comparison (`eval_bh.log`):**
  - `cast2_big_head.pt`: 9-cell mean `reach.py` `78.2%` (`blocks 1.0`: 65%, `any 1.0`: 85%), `rec 0/0.6` **100/100%**.
  - **`t6_big_head/latest.pt` (PROMOTED -> `runs/keep/engine_big_head.pt`):** 9-cell mean **`82.7%` (+4.5 pts; `blocks 1.0`: 78%, `any 1.0`: 95%!)**, `rec 0/0.6` **100/100%** (5s rubble 99%).
  - `e1_big_head/latest.pt`: 9-cell mean `79.2%` (`any 1.0`: 92%), `rec 0/0.6` **100/100%**, peak **15 W/kg** (1% >15, hands 0.20). Kept `t6_big_head` as strict `dr=0` winner (`e1_big_head` archived as DR alt).
- Active: `e1_tiny_husk` (`37.9M/40M`, ~2 min left), `e1_armless` (`13.7M/40M`, ETA ~04:00Z), `e1_scythe_arm` (`11.8M/40M`, ETA ~04:07Z).

## `tiny_husk` Retained, `e1_armless` Complete & `e1_two_heads` Launched (2027-01-01T04:02Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 693 GiB free.
- **`tiny_husk` `dr=0` gate (`eval_th.log`) -> RETAINED `runs/keep/cast2_tiny_husk.pt`:**
  - `cast2_tiny_husk.pt`: 9-cell mean `reach.py` **`75.7%`** (`blocks 1.0`: **65%**), `rec 0/0.6` **100/100%**, peak **16 W/kg** (worst 21, 3% >15).
  - `e1_tiny_husk/latest.pt`: 9-cell mean `reach.py` `71.2%` (`blocks 1.0`: 48%), `rec 0/0.6` 100/99%, peak 16 W/kg (worst 19, 2% >15). Retained `cast2_tiny_husk.pt` per strict zero-regression rule (`e1_tiny_husk` archived as DR alt).
- **`e1_armless` FINISHED** (40M DR polish): `tlk=[0.971, 0.809, 0.959, 0.932, 0.796]` (`tlev=0.893`). `dr=0` eval (`eval_arm.sh`, PID 84518) running.
- **Launched final Cast-2 wildcard `e1_two_heads`** (PID 84515, 40M DR polish, 3T, from `cast2_two_heads.pt`, omitting `--tlev`, `feeble=0, t_tough=0.20`, DR `[5,30]`, `--mirror 0`).
- Confirmed all hands-up params (`p_fallen`, `kneel_cap`, `p_bear`, `kneel_hand`, `w_hands`, `w_handlift`) exist in `train/zfast/zenv.c`.
- Active: `e1_scythe_arm` (`37.9M/40M`, ~2.5 min left), `e1_stilt_legs` (`22.2M/40M`, ETA ~04:23Z), `e1_two_heads` (ETA ~04:42Z).

## `armless` Retained, `e1_scythe_arm` & `e1_stilt_legs` Complete (2027-01-01T04:23Z)
- Internal SSD: 13 GiB free. `/Volumes/ogma-store`: 693 GiB free.
- **`armless` `dr=0` gate (`eval_arm.log`) -> RETAINED `runs/keep/cast2_armless.pt`:**
  - `cast2_armless.pt`: 9-cell mean `reach.py` `81.0%` (`any 1.0`: 82%), `rec 0/0.6` **100/100%**, peak **15 W/kg** (1% >15).
  - `e1_armless/latest.pt`: 9-cell mean `reach.py` `81.0%` (`any 1.0`: 80%, 1s faster on 6 of 9 cells), `rec 0/0.6` 100/99%, peak 15 W/kg (1% >15). Retained `cast2_armless.pt` per strict zero-regression rule (`e1_armless` archived as DR alt).
- **`e1_scythe_arm` FINISHED** (40M): `tlk=[0.964, 0.743, 0.947, 0.910, 0.746]` (`tlev=0.862`).
- **`e1_stilt_legs` FINISHED** (40M): `tlk=[0.919, 0.647, 0.847, 0.830, 0.629]` (`tlev=0.774`, up from shipped `0.758`!).
- Launched `dr=0` gate (`eval_scy_stilt.sh`, PID 2T) for `scythe_arm` & `stilt_legs`.
- Active: `e1_two_heads` (`18.3M/40M`, 15k sps, ETA ~04:47Z).

### `scythe_arm` & `stilt_legs` `dr=0` Gates (Cast-2 Polish)
- **`scythe_arm` (`RETAINED cast2_scythe_arm.pt`):**
  - 9-cell `reach.py` (`blocks/walls/any × 0.4/0.8/1.0`, `n~60`, `dr=0`):
    - `cast2_scythe_arm.pt`: `82/53/32 | 77/50/48 | 92/70/62` (mean **62.9%**, `blocks 0.8` 53%, `any 1.0` 62%)
    - `e1_scythe_arm` (40M DR polish): `77/45/32 | 78/55/50 | 92/75/60` (mean **62.7%**, `blocks 0.8` 45%, `any 1.0` 60%)
  - `recover.py` (20 s, `dr=0`): `cast2` **100/99%** vs `e1` 100/98%.
  - `eval_power.py` (`dr=0`): both peak **15 W/kg** (`cast2` worst 19 / 1% >15; `e1` worst 18 / 1% >15).
- **`stilt_legs` (`RETAINED cast2_stilt_legs.pt`):**
  - 9-cell `reach.py` (`n~61`, `dr=0`):
    - `cast2_stilt_legs.pt`: `80/51/33 | 80/64/61 | 90/84/67` (mean **67.8%**, `walls 1.0` 61%, `any 0.8/1.0` 84/67%)
    - `e1_stilt_legs` (40M DR polish): `74/46/31 | 84/57/38 | 90/70/62` (mean **61.3%**, `walls 1.0` 38%, `any 0.8/1.0` 70/62%)
  - `recover.py` (20 s, `dr=0`): `cast2` **99/96%** vs `e1` 100/94%.
  - `eval_power.py` (`dr=0`): both peak **20 W/kg** (`cast2` worst 25 / 13% >15; `e1` worst 27 / 10% >15).

### `two_heads` `dr=0` Gate (26/26 Bodies Locked In)
- **`two_heads` (`RETAINED cast2_two_heads.pt`):**
  - 9-cell `reach.py` (`blocks/walls/any × 0.4/0.8/1.0`, `n~60`, `dr=0`):
    - `cast2_two_heads.pt`: `75/58/47 | 78/73/50 | 88/67/57` (mean **65.9%**, `blocks 1.0` 47%, `walls 0.8` 73%, `any 1.0` 57%)
    - `e1_two_heads` (40M DR polish): `75/57/35 | 73/67/52 | 85/73/65` (mean **64.7%**, `blocks 1.0` 35%, `walls 0.8` 67%, `any 1.0` 65%)
  - `recover.py` (20 s, `dr=0`): `cast2` 100/98% vs `e1` 100/98%.
  - `eval_power.py` (`dr=0`): `cast2` peak **13 W/kg** (worst 15, 0% >15) vs `e1` peak **14 W/kg** (worst 17, 0% >15).
- **Final 26-body winning roster (17 locomotion + 2 pursuit = 19 50 Hz nets):**
  - Humanoid split (Option A): `engine_humanoid11` (6 Cast-1 humanoids; Step 2 `e1_hands_humanoid11` A/B running) + `engine_hunt_rush11`; `cast2_people5` (5 Cast-2 people) + `hunt_dash`.
  - Cast-1 wildcards (5): `engine_one_arm`, `engine_mutant_arm`, `engine_lanky_stalker`, `engine_bloated_giant`, `engine_legless`.
  - Cast-2 wildcards (10): `engine_knuckle_brute`, `cast2_ball`, `engine_half_crawler`, `engine_one_leg`, `engine_big_head`, `cast2_tiny_husk`, `cast2_armless`, `cast2_scythe_arm`, `cast2_stilt_legs`, `cast2_two_heads`.

### Step 2 — Hands-Up A/B (`e1_hands_humanoid11`, 90M steps, REJECTED on `hand_share` gate)
- Warm-started from `engine_humanoid11_base.pt` (`kneel_hand=0.75, kneel_cap=0.65, p_bear=0.25, w_handlift=3.0, w_hands=0.8, p_fallen=0.55`, full DR, `tlk` `[0.905, 0.640, 0.857, 0.827, 0.638]`, `tlev=0.773`).
- Strict 4-way `dr=0` gate across the 6 Cast-1 humanoids (`office_worker`, `nurse`, `builder`, `hoodie_teen`, `farmer`, `hoodie_premium`):
  - (a) Mean `hand_share >= 0.20`: **FAIL** — `0.052` (5.2%; `0.06, 0.05, 0.05, 0.05, 0.05, 0.05`) vs base `0.057` (5.7%).
  - (b) Mean flat rise (`rec 0` 20 s) >= 95%: **PASS** — `99.7%` (`rec 0.6`: `96.7%`).
  - (c) Mean rubble `reach.py` within −2 pp: **PASS** — `any 0.8`: `52.3% → 55.0%` (+2.7 pp); `any 1.0`: `39.5% → 44.7%` (+5.2 pp).
  - (d) Peak rise power <= 20 W/kg on all 6: **PASS** — `14, 15, 11, 18, 12, 14` W/kg (base `13, 14, 11, 18, 12, 14`).
- **Decision:** Rejected strictly per gate (a); retained existing `runs/keep/engine_humanoid11_base.pt` + `runs/keep/engine_hunt_rush11.pt`. (Note: checkpoint retained locally on `ogma` in `train/runs/e1_hands_humanoid11/latest.pt` as a rubble-reach bonus reference if hands-up is revisited later with stronger `w_hands` / lower `kneel_cap`.)

### Step C — 8-Pass Terrain-DAgger Distillation (`policies_lite/`) & `dr=0` Gates
- Distilled all 19 policies via `train/student_distill.py --terrain --passes 8 --steps 512 --envs 256 --epochs 10 --device mps` (`144,112` for 3 crawlers, `176,128` for 16 others) and quantized via `export_int8w.py` (~10.5 min on 2 MPS lanes).
- Strict `dr=0` gates (`reach.py --levels .8,1.0 --kinds 0 --n 256`, `terrain_eval.py .25/.50/.75 --n 128` for crawlers, `recover.py 0/0.6`, `gate_pursuit_lite.py`): **11/19 PASS** (**18/26 bodies** on `policies_lite/` incl. all 4 shared nets; **8/19 FAIL** routed to `policies_int8w/`):
  - `cast2_armless`: **PASS** — any0.8=74.0->76.0(+2.0pp) any1.0=63.0->65.0(+2.0pp) rec0=+0.0pp rec0.6=-1.0pp
  - `cast2_ball`: **PASS** — any0.8=31.0->32.0(+1.0pp) any1.0=26.0->23.0(-3.0pp) rec0=-1.0pp rec0.6=+1.0pp
  - `cast2_people5`: **PASS** — any0.8=57.4->57.4(+0.0pp) any1.0=47.2->46.0(-1.2pp) rec0=+0.0pp rec0.6=-1.2pp
  - `cast2_scythe_arm`: **PASS** — any0.8=64.0->64.0(+0.0pp) any1.0=53.0->52.0(-1.0pp) rec0=+0.0pp rec0.6=+0.0pp
  - `cast2_stilt_legs`: **FAIL -> policies_int8w** — any0.8=75.0->71.0(-4.0pp) any1.0=63.0->57.0(-6.0pp) rec0=+0.0pp rec0.6=+0.0pp
  - `cast2_tiny_husk`: **FAIL -> policies_int8w** — any0.8=78.0->77.0(-1.0pp) any1.0=72.0->65.0(-7.0pp) rec0=+0.0pp rec0.6=-1.0pp
  - `cast2_two_heads`: **PASS** — any0.8=68.0->67.0(-1.0pp) any1.0=54.0->59.0(+5.0pp) rec0=+0.0pp rec0.6=-2.0pp
  - `engine_big_head`: **PASS** — any0.8=75.0->75.0(+0.0pp) any1.0=72.0->72.0(+0.0pp) rec0=+0.0pp rec0.6=+0.0pp
  - `engine_bloated_giant`: **FAIL -> policies_int8w** — any0.8=27.0->27.0(+0.0pp) any1.0=26.0->20.0(-6.0pp) rec0=+0.0pp rec0.6=-1.0pp
  - `engine_half_crawler`: **PASS** — came=38.3->35.7(-2.7pp) rec0=+0.0pp rec0.6=+0.0pp
  - `engine_humanoid11`: **PASS** — any0.8=48.2->46.7(-1.5pp) any1.0=38.2->38.8(+0.7pp) rec0=-0.2pp rec0.6=-0.3pp
  - `engine_knuckle_brute`: **FAIL -> policies_int8w** — any0.8=56.0->52.0(-4.0pp) any1.0=40.0->38.0(-2.0pp) rec0=+0.0pp rec0.6=-1.0pp
  - `engine_lanky_stalker`: **FAIL -> policies_int8w** — any0.8=48.0->51.0(+3.0pp) any1.0=42.0->37.0(-5.0pp) rec0=+0.0pp rec0.6=-1.0pp
  - `engine_legless`: **PASS** — came=68.7->65.7(-3.0pp) rec0=+0.0pp rec0.6=+1.0pp
  - `engine_mutant_arm`: **FAIL -> policies_int8w** — any0.8=43.0->38.0(-5.0pp) any1.0=34.0->31.0(-3.0pp) rec0=+0.0pp rec0.6=+0.0pp
  - `engine_one_arm`: **FAIL -> policies_int8w** — any0.8=57.0->47.0(-10.0pp) any1.0=38.0->38.0(+0.0pp) rec0=+0.0pp rec0.6=-1.0pp
  - `engine_one_leg`: **FAIL -> policies_int8w** — came=73.7->70.0(-3.7pp) rec0=+0.0pp rec0.6=+0.0pp
  - `hunt_dash`: **PASS** — up=0.945->0.955 v=0.728->0.728 dv=-0.04% nans=0
  - `hunt_rush11`: **PASS** — up=0.895->0.881 v=0.654->0.634 dv=-3.03% nans=0

### Step D — LOD Export & Full Verification Suite (2027-01-01)
- `export-lod-26.mjs ../engine_export`: **26/26 bodies `lowFrames=0`**, seam costs `0.0002–0.0031`, `crowd-walk-26.bin` (`1,236,496 B`), `promotion-26.bin` (`114,332 B`), `gait-loops-26.json`.
- `check_env.py office_worker one_arm lanky_stalker legless bloated_giant`: **9/9 OK** (`max |obs| <= 3.22e-6`, `max |qpos| <= 8.65e-7`).
- `terrain_parity.mjs` + `train/terrain_parity.py` (5 Cast-1 terrain policies): **5/5 OK** (`inputs <= 6.3e-6`, `positions <= 2.8e-6 m` over first 60 decisions).
- `ground_reach.mjs` (WASM MuJoCo, `mixed 0.8 20`): `office_worker/engine_humanoid11` 25%/45% (15s/30s, falls 1.35, 0% down <3s); `bloated_giant/engine_bloated_giant` 0%/15% (15s/30s, falls 0.95, 10% down <3s).
- `check-attention-handoff.mjs ../engine_export`: **PASS** (`parityMaxErr=2.97e-8`, 844 promo / 813 demo, 568 live switches, `maxSwitchDrift=0`, `1.31 ms/tick` single-thread JS on M6).
- `npm --prefix web run build` (`23 controllers`), `npm --prefix web test` (`autopilot.mjs` 27/27 ok), and `npm --prefix web run test:hunt` (all checks incl. `contact-run`, `rush`, `hunt-cast`): **ALL PASS (exit 0)**.
- Static LOD files `web/public/crowd-walk.bin` and `evidence/promotion/promotion.bin`: untouched (`git diff --stat` empty).

### Phase 2 Wave A1 — `e2_hands_humanoid11` (35M Early Stop) & Launch `e2_hands_v2` (2027-01-01T12:43Z)
- `e2_hands_humanoid11` (`w_handlift=52, w_hands=1.8, kneel_hand=1.0, kneel_cap=0.50, c_kneel=20, c_vz=1.5`) early 35M check (`score.py --only rise --trials 20`):
  - `office_worker`: `lift_hand_share=0.07`, `hand_share=0.07`, `lift_knee_share=0.45`, `all_fours_s=0.34s`, `peak=16 W/kg` (`hands_used=19/20`).
  - `nurse`: `lift_hand_share=0.07`, `hand_share=0.07`, `lift_knee_share=0.42`, `all_fours_s=0.36s`, `peak=15 W/kg` (`hands_used=17/20`).
- Stopped early per `< 0.10` rule; launched sharper `e2_hands_v2` (`w_handlift=85, w_hands=2.8, kneel_cap=0.35, c_kneel=30, c_vz=2.2`, 90M steps, seed 303).

### Phase 2 Wave A1 — `e2_hands_v2` (30M Stop), Hands-First Retirement & `e1_hands_humanoid11` Reskin Gate (2027-01-01T13:04Z)
- `e2_hands_v2` (`w_handlift=85, w_hands=2.8, kneel_cap=0.35, c_kneel=30, c_vz=2.2`, PID `41739`) stopped cleanly at 32.7M steps due to severe reward hacking / complete rise collapse:
  - 1.3M: `office_worker` `up 0.39 rise 0.30 own 0.44 stand 0.42 v 0.11/0.58 rew 3.07`; `nurse` `up 0.43 rise 0.38 own 0.36 stand 0.56 v 0.12/0.58 rew 3.26`.
  - 2.6M: `office_worker` `up 0.53 rise 0.53 own 0.35 stand 0.52 v 0.16/0.56 rew 3.41`.
  - 32.7M: ALL 11 bodies collapsed (`up 0.03-0.09, rise 0.00-0.01, rise0 0.00, own 0.00, stand 0.03-0.11, v -0.01..0.02`), yet `rew` climbed to `3.69-5.90` (`office_worker 5.48, nurse 5.34, riot_officer 5.90`).
  - `score.py --only rise --trials 20` (30M `latest.pt`): `office_worker` `rose 0/20`, `Floor to standing >12s`, `peak 17 (20) W/kg`; `nurse` `rose 0/20`, `Floor to standing >12s`, `peak 15 (18) W/kg`.
- **Root cause (`train/zfast/zenv.c:1203`)**: `r_hands` pays `P_w_hands * down * min(fw/0.15, 1) * front + P_w_handlift * down * min(fw, 0.35) * max(front, 0) * clamp(comv, -0.6, 0.6)` per hand. At `w_hands=2.8, w_handlift=85`, staying `down=1` on both hands pays up to `+5.6/step` indefinitely, dominating standing. Below that (`e1_hands_humanoid11` 90M, `e2_hands_humanoid11` 35M), `CLIMBS` knees already stand in `99.7%` of trials (`11-18 W/kg`) with `lift_hand_share=0.05-0.07`. Hands-first tuning retired for Phase 2.
- `reskin_probe.py runs/e1_hands_humanoid11/latest.pt --n 64 --threads 4` (`dr=0`):
  - `base_ow`: flat up 74% v 0.28 | `reach0.6` 70%/84% (n=44) | `rec0` 98%/100% | `rec0.6` 98%/100% (**FAIL: 84% < 85%**)
  - `heavy_p12`: flat up 73% v 0.26 | `reach0.6` 70%/82% (n=44) | `rec0` 98%/100% | `rec0.6` 91%/95% (PASS)
  - `light_m12`: flat up 74% v 0.28 | `reach0.6` 75%/86% (n=44) | `rec0` 100%/100% | `rec0.6` 100%/100% (PASS)
  - `long_limb10`: flat up 74% v 0.26 | `reach0.6` 68%/82% (n=44) | `rec0` 100%/100% | `rec0.6` 97%/98% (PASS)
  - `asym_combo`: flat up 68% v 0.27 | `reach0.6` 59%/80% (n=44) | `rec0` 84%/98% | `rec0.6` 73%/89% (**FAIL: 89% < 90%**)
- **Decision**: retained current `runs/keep/engine_humanoid11_base.pt` + `runs/keep/engine_hunt_rush11.pt` (`e1_hands_humanoid11/latest.pt` kept locally on `ogma`); proceeding directly to Wave B1 3x3T outlier PPO runs (`e2_bloated_giant`, `e2_ball`, `e2_half_crawler`).

### Phase 2 Wave B1 — 3×3T Parallel Outlier PPO & Strict `dr=0` Gates (2027-01-01T14:59Z)
- All 3 120M runs finished cleanly with zero physics NaNs (`/` 12 GiB free, `/Volumes/ogma-store` 621 GiB free):
  - `e2_bloated_giant` (seed 310, `T=0.530`, `burst 0.126->0.048`): 9-cell mean `45.89% -> 47.00%` (`+1.11 pp`; `walls 0.8: 35->41%`, `walls 1.0: 23->31%`, `any 0.8: 48->50%`, `any 1.0: 43%`), `rec 0: 100%->100%`, `rec 0.6: 84%->81%` (**-3 pp**), `peak 21->20 W/kg` (over 15 W/kg `20%->15%`). **FAIL strict gate** (`rec 0.6` drop `-3 pp < -1 pp`) — retained `runs/keep/engine_bloated_giant.pt` (`e2_bloated_giant/latest.pt` kept locally on `ogma`).
  - `e2_ball` (seed 311, `T=0.651` vs `0.577`): 9-cell mean **`49.22% -> 54.33%` (`+5.11 pp`**, beat 8/9 cells; `walls 1.0: 21->38%`, `blocks 0.8: 34->44%`, `any 0.8: 62->64%` `21s->16s`, `any 1.0: 45->52%` `26s`), `rec 0: 100%->100%`, `rec 0.6: 90%->92%` (`+2 pp`), `peak 13 W/kg` (over 15 W/kg `0%`). **PASS -> PROMOTED** to `runs/keep/engine_ball.pt`, exported under invariant policy ID `--id cast2_ball` (`assist=0.00`, INT8w `173,500 B`, `max_err(exp2_p3)=0.01982`, clamped `tlev=0.651`).
  - `e2_half_crawler` (seed 312, `T=0.378` vs `0.352`): 3-level `terrain_eval` `49/38/28% (38.33%) -> 46/38/27% (37.00%)` (**-1.33 pp**), `rec 0/0.6: 71/74% -> 69/72%`, `peak 9 W/kg` (worst `15->13`). **FAIL** — retained `runs/keep/engine_half_crawler.pt`.

### Phase 2 Wave C & D — Lite Re-Distillation, LOD Re-Export & Final Verification (2027-01-01T15:30Z)
- Re-distilled 9 Lite nets (2 parallel MPS lanes, `--passes 12 --envs 512 --steps 512 --epochs 12 --terrain --export-pt` + `export_int8w.py`), strictly gated at `dr=0`:
  - **FAIL → PASS (+3):** `engine_one_arm` (`208,144`, `70,504 B`, `any0.8: 57→61%`, `any1.0: 38→39%`, `rec: 0/+1pp`), `cast2_stilt_legs` (`208,144`, `71,516 B`, `any0.8: 75→72% [-3pp]`, `any1.0: 63→61% [-2pp]`, `rec: +1/0pp`), `engine_one_leg` (`176,128`, `53,452 B`, `came: 73.7→71.7% [-2pp]`, `rec: 0/0pp`).
  - **PASS → FAIL (-1):** `cast2_ball` vs upgraded `engine_ball.pt` (`176,128`, `58,108 B`, `any0.8: 39→42%`, `any1.0: 34→29% [-5pp]`, `rec: 0/0pp`) — routed to `policies_int8w/` to retain full `+5.11 pp` teacher gain.
  - **Remained FAIL (reverted to HEAD `<0.04` INT8w parity):** `engine_mutant_arm` (`any1.0: -4pp`), `engine_lanky_stalker` (`any1.0: -6pp`), `engine_bloated_giant` (`any1.0: -4pp`), `engine_knuckle_brute` (`any0.8: -6pp`, 208x144 `max_err=0.05843`), `cast2_tiny_husk` (`any1.0: -6pp`, 208x144 `max_err=0.04450`).
- **Final Lite track:** **13/19 PASS** (**20/26 bodies** on `policies_lite/`; **6/19** on `policies_int8w/`), active mixed runtime track **`1.69 MiB` (`1,773,056 B`)** (vs `2.94 MiB` all-INT8w, `16.09 MiB` FP32 JSON). All temporary `student.pt` deleted.
- **Wave D verification (ALL exit 0):**
  - `export-lod-26.mjs ../engine_export`: 26/26 `lowFrames=0` (`ball` `cost=0.0000`, `crowd-walk-26.bin` `1,236,496 B`, `promotion-26.bin` `114,332 B`).
  - `build-engine-manifest.mjs`: 26 bodies, 19 policies (13 lite-gated), 201 hashed files.
  - `engine_sdk/` `make clean && make test`: **5/5 PASS** (`test_int8w_parity` 38/38 `worst=0.02690/0.03557`, `4.77 us/z` Lite 1T NEON; `test_brains_parity.py` 26/26 `max_err=5.72e-6`; `test_heightfield` `15.81 us` 64z×51p; `test_horde_10k` `1.02–1.58 ms/f` 1T `drift=0.0`; `test_cpp_compat` C++17 OK).
  - `verify-engine-export.mjs`: `ok: true`, `maxFp32SelfTest=2.98e-7`, `maxInt8Exp2P3Err=0.03557`, `liteGatedCount=13`, 28 brains / 75,329 params, 0 `.pt`.
  - `check-attention-handoff.mjs`: `ok: true`, `maxSwitchDrift=0`, `parityMaxErr=2.97e-8`, `1.304 ms/tick`.
  - `terrain_parity` (`cast2_ball`): `2.1e-6` obs / `2.4e-7 m` qpos OK.
  - `web` clean `build` (`23 controllers`) / `test` (`autopilot` 27/27) / `test:hunt`: ALL PASS. Static `web/public/crowd-walk.bin` and `evidence/promotion/promotion.bin` untouched.
