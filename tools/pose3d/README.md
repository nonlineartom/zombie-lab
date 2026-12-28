# Measuring body pose from pictures and video (SAM 3D Body)

27 December 2026. `measure.py` finds a person in each frame, estimates their joints in 3D, and writes joint angles over time as JSON, in the units of `docs/film_motion_targets.json`. It is a measuring stick for comparing with the simulator. It must not be used as a source of motion.

## Verdict

**Useful, and now used.** Three clips were measured on 27 December 2026. Results: `docs/film_crawl_targets.json` and the section "Measured from footage" in `docs/FILM_ZOMBIE_MOTION_STUDY.md`.

- Seen from the side or at 45 degrees, it reads trunk lean, side lean, arm raise and the knee nearest the camera to within about 1 to 4 degrees (median). Reading by eye was about 10 at best.
- It works on a legless body crawling on its belly, and gave us our first crawl targets.
- It reads how far a head nods against the trunk to about 3 degrees, from the side or at 45 degrees.
- It does not help with timing alone (step rate, pauses, rise time), which only needs frame counting, or with speed, foot height, sliding or forces.
- The main limit is now footage. Most film targets come from one or two people in one shot, and better angles do not fix that.

## Running it

From `tools/pose3d/`:

```
nice -n 15 .venv/bin/python measure.py clip.mov --out clip.json --every 2 --camera-pitch 5
nice -n 15 .venv/bin/python measure.py folder_of_images/ --out poses.json
nice -n 15 .venv/bin/python measure.py clip.mov --start 3 --end 9 --box 400,120,900,1000
```

- `--head`: adds head pitch, side tilt and turn against the trunk, from a second, closer look. Takes twice as long.
- `--camera-pitch`: how many degrees the camera points down. Level is assumed, and a wrong value shifts lean by up to the same amount.
- `--box x1,y1,x2,y2`: where the person is, in pixels. Without it, macOS's built-in person finder is used (no download). It found all 45 standing, stepping and crouching test pictures but only 36 of 45 on the floor, so **give a box for floor work**, or check the output. In video a lost person keeps the last box for up to half a second, marked `box_held` (14 of 200 crawl frames).
- One person at a time. With several in shot, give a box.
- `lean` is about 90 when face down and -90 when on the back. `side_lean` and `sway_side` only mean something when upright.
- If the legs are missing or out of shot, the model invents them. Ignore the knee and hip values.
- Speed: about 0.6 s a frame on this laptop with two training runs going, plus about 0.2 s to find the person.

## Measured accuracy

Test: 30 poses of our own textured characters (26 whole bodies, 4 legless), each from the side, at 45 degrees and from the front: 90 pictures with exactly known joints. The model was given the exact person box. Each cell is **median / 90th percentile error in degrees**.

| | knee | hip | trunk lean | side lean | shoulder raise | arm raise | elbow |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **All whole bodies (78)** | 5 / 17 | 5 / 13 | 3 / 7 | 1 / 3 | 6 / 15 | 3 / 7 | 6 / 18 |
| from the side | 4 / 8 | 4 / 8 | 2 / 6 | 2 / 4 | 7 / 14 | 2 / 7 | 6 / 18 |
| at 45 degrees | 4 / 15 | 5 / 10 | 1 / 6 | 1 / 1 | 5 / 15 | 3 / 6 | 6 / 14 |
| from the front | 8 / 27 | 8 / 19 | 5 / 9 | 1 / 1 | 7 / 18 | 3 / 7 | 8 / 18 |
| standing | 3 / 7 | 2 / 11 | 1 / 5 | 1 / 2 | 5 / 11 | 2 / 7 | 5 / 21 |
| mid-step | 4 / 9 | 4 / 10 | 2 / 5 | 1 / 4 | 7 / 13 | 2 / 5 | 6 / 9 |
| lunge, crouch, kneel, sit | 7 / 22 | 5 / 11 | 2 / 5 | 1 / 3 | 8 / 18 | 2 / 6 | 5 / 14 |
| all fours | 7 / 29 | 10 / 24 | 6 / 9 | - | 9 / 15 | 3 / 8 | 14 / 20 |
| face down, crawling | 8 / 19 | 6 / 13 | 5 / 7 | - | 5 / 15 | 4 / 8 | 9 / 18 |
| on the back | 5 / 8 | 3 / 10 | 6 / 9 | - | 5 / 16 | 4 / 6 | 4 / 8 |
| **Legless, crawling (12)** | - | - | 3 / 5 | - | 10 / 20 | 4 / 7 | 13 / 26 |
| All whole bodies, made to look like old film | 9 / 35 | 6 / 25 | 4 / 12 | 1 / 5 | 7 / 36 | 4 / 22 | 10 / 41 |
| Legless, made to look like old film | - | - | 5 / 18 | - | 23 / 66 | 10 / 26 | 21 / 65 |
| *macOS built-in 3D pose, whole bodies* | 13 / 61 | 11 / 60 | 16 / 89 | 2 / 8 | 10 / 50 | 18 / 75 | 25 / 59 |

*Shoulder raise* is the upper arm against the trunk. *Arm raise* is the shoulder-to-hand line from straight down, as in the targets. "Old film" means 150 pixels tall, black and white, soft, dim, grainy, with the person box up to 10% off. The macOS row is what is available free with no model; it misses lying bodies badly.

**Most of the worst errors are hidden limbs.** Standing or stepping, side view, the near knee was 2 / 3 and the far knee 5 / 9. An arm hidden behind the body tends to be copied from the visible one (71 degrees wrong in one picture). `test/overlay.jpg` shows this in the last frame.

**Moving clips** (8 s each, 25 frames a second, known motion, person found automatically):

| Limping walk, 65 degrees from front | true | measured |
| --- | --- | --- |
| lean, mean | 8.5 | 8.8 |
| side sway, half range | 4.3 | 4.2 |
| sway frequency, Hz | 0.62 | 0.62 |
| knee peak per step, left / right | 56 / 22 | 58 / 29 |
| arm raise, left / right | 48 / 21 | 50 / 15 |
| elbow, left / right | 40 / 14 | 34 / 23 |

| Legless belly crawl, 60 degrees from front | result |
| --- | --- |
| near arm: elbow, arm raise | median error 4 and 1 degrees |
| far arm: elbow, arm raise | median error 6 and 3; elbow 32 at the 90th percentile |
| trunk angle | 1.8 too low, steady |
| moment of furthest reach, 6 strokes | 5 within 0.04 s, one 0.24 s early |

Frame-to-frame jitter was mostly under 1 degree on the walk and 1 to 4 on the crawling arms.

**Limits of this test.** These are drawings of AI-made characters in a plain room, not filmed people. Loose clothing, motion blur, crowds and things in the way were not tested. Expect real footage to fall between the clean rows and the old-film rows. Facing direction and foot height were not tested, so the script does not report them.

### Head tilt against the trunk

90 pictures of known neck angles, and 45 upright ones redone as old film with a person 280 pixels tall. Median / 90th percentile error in degrees, after removing one steady offset (8 degrees, checked on characters it was not learnt from). Leave dashes empty: they miss the 8 degree limit.

| | nod, forward or back | tilt, sideways |
| --- | --- | --- |
| Upright, side | 2 / 7 | - (9 / 13) |
| Upright, 45 degrees | 3 / 8 | 4 / 9 |
| Upright, front | 4 / 14 | 3 / 4 |
| Crawling, side or 45 degrees | 3 / 9 | - |
| Crawling, front | 6 / 12 | 5 / 11 |
| Old film, side or 45 degrees | 3 / 10 | - |
| Old film, front | - (11 / 16) | 3 / 8 |

Sideways tilt reads 30 to 40% too small, so treat it as a lower limit. In a clip with a wobbling head, the nod followed the truth closely (16.0 measured, 15.9 true, half range), before the closer look was added.

## Which targets it could improve

| | Targets |
| --- | --- |
| **Better than by eye**, with suitable footage | `lean`, `side_lean`, `sway_side`, `sway_fore`, `sway_hz`, `arm_raise_far`, `arm_difference`, `arm_extension_near`; `swing_knee` and `stance_knee` from the side |
| **A little better** | `elbow`, `arm_swing` |
| **No gain: count frames** | `cadence`, `step_time_asymmetry`, `step_time_cv`, `swing_time_s`, `double_support`, `pause_fraction`, `reach_time`, `stagger`, `rise_time`, `rise_all_fours` |
| **Cannot do** | `speed_mps`, `surge_ratio`, `contact_speed`, `reach_onset`, step lengths in metres (need a known distance in shot); `foot_clearance`, `toe_drag`, `foot_slip` (too fine); `rise_hand_share`, `rise_knee_share`, `fall_brace` (forces) |
| **Now possible with `--head`** | `head_pitch`, and head wobble, which has no target yet |
| **Not tested** | `heading_error`, `head_lead`, `rise_head_speed` |
| **New, and the best use** | belly crawl: trunk angle, how far each arm reaches, elbow angle through the pull, strokes a minute, how evenly the arms alternate |

## The model

| | |
| --- | --- |
| Weights | [mlx-community/sam-3d-body-dinov3-bf16](https://huggingface.co/mlx-community/sam-3d-body-dinov3-bf16), revision `6d8a283b`: `model.safetensors`, 2,800,859,335 bytes, SHA-256 `879c3b6b...6af47`, checked after download. Community conversion of [Meta's SAM 3D Body](https://huggingface.co/facebook/sam-3d-body-dinov3) |
| Code | `mlx-vlm` 0.8.6 from PyPI (MIT), in `.venv`, separate from `train/.venv` |
| Disk | 2.8 GB weights, 0.8 GB environment. To remove everything: delete `weights/` and `.venv/` |
| Network | none when running |

**Licence.** The weights are under Meta's SAM License (`weights/LICENSE`), which binds by use. Tom was told the main terms and accepted on 27 December 2026. It is free, including commercially; no military, weapons or ITAR use; no reverse engineering; acknowledge it in published research; the user indemnifies Meta; California law. Meta's own copy sits behind a form it approves by hand; this copy does not. The body rig inside is Apache 2.0.

**One correction.** The model card says `mlx-vlm` uses the wrong activation function (ReLU, not GELU) in the decoder. Correcting that lowered knee error from 7 / 20 to 5 / 17 and helped or matched almost everything else, so it is the default (`--variant gelu`). `--variant port` is the package untouched. The card's box-size differences made no useful difference, nor did supplying the true lens angle.

## Filming a reference clip

A phone clip made for this would still beat the footage we have, above all for the crawl: the soldiers pushed with their legs.

- **Camera:** on a tripod, level, not zoomed or panned. About 45 degrees from the front, so both arms show, then again from the side. Knee height for crawling, hip height for walking.
- **Framing:** 3 to 4 m away, whole body in shot throughout, filling half the frame or more, one person only.
- **Light and clothes:** bright and even, 50 or 60 frames a second, fitted clothes that contrast with the floor, bare forearms.
- **Scale:** two tape marks 1 m apart on the floor along the path. That gives speed and stroke length.
- **Length:** 10 to 15 s per action, two or three takes.

Actions, most useful first:

1. **Belly crawl with dead legs**, ankles together and dragging, arms only, left and right in turn. At least ten pulls. Belly and hips stay on the floor.
2. The same, pulling with both arms at once, then with one arm weak.
3. Slow rise from face down and from the back, a hand planted until the hips are up.
4. Walk with one dead leg, 5 m.
5. Heavy shamble with stops, 5 m.

## Lawful footage

The first three were downloaded with Tom's approval on 27 December 2026, into `footage/`, each with a `SOURCE.txt`. The night crawl turned out to have nothing usable. The last two were not downloaded and not watched.

| File | Size | Licence | Use |
| --- | --- | --- | --- |
| [`NightOfTheLivingDeadRawUnrestored.mp4`](https://archive.org/download/Night_Of_The_Living_Dead_raw_HD_WS/NightOfTheLivingDeadRawUnrestored.mp4), 640x480, 96 min ([page](https://archive.org/details/Night_Of_The_Living_Dead_raw_HD_WS)) | 816 MB | Public domain in the US (released without a copyright notice); status elsewhere not checked | shambling, chase, rise |
| [`DOD_108998854.mp4`](https://d34w7g4gy10iej.cloudfront.net/video/2205/DOD_108998854/DOD_108998854.mp4), low crawl under wire, 36 s ([page](https://www.dvidshub.net/video/843936/soldiers-low-crawl-under-barbed-wire-b-roll)) | 44 MB | Marked public domain (US Army) | crawl |
| [`DOD_111042928.mp4`](https://d34w7g4gy10iej.cloudfront.net/video/2506/DOD_111042928/DOD_111042928.mp4), low and high crawl at night, 24 s ([page](https://www.dvidshub.net/video/965105/nightfall-dominance)) | 31 MB | Marked public domain (US Army) | crawl, probably dark |
| [173rd Airborne reel (977814)](https://commons.wikimedia.org/wiki/File:REEL-_173rd_Airborne_Brigade_Paratroopers_Launch_E2B_Testing_with_Physical_Fitness_Assessment_(977814).webm), 1111x1920, 21 s | 10 MB | Public domain (US Army) | short low crawl among other shots |
| [`Zombie_Walk.ogv`](https://archive.org/details/Utica_Zombie_Walk_2009), Utica 2009, 544x304, 234 s | 19 MB | CC BY 3.0 | amateur shambling, crowds |

- Soldiers push with their legs as well, so military crawls are only a partial guide to a legless one.
- US military footage carries [its own conditions](https://www.dvidshub.net/about/copyright): no implied endorsement, and the people shown keep their privacy rights. We would only measure it, not show it.
- The Edinburgh [WeightGait](https://homepages.inf.ed.ac.uk/rbf/WeightGait/) limping videos would suit us but are for academic use only, so they are out.
- I found no openly licensed clip of a person crawling with the arms alone.

## Files

- `measure.py`: the tool.
- `test/`: the test set and its scripts. `render_set.py` and `render_clips.py` make the pictures and clips (run with `train/.venv`); `compare.py gelu [--film]` and `compare_clips.py` score them; `render_heads.py`, `run_heads.py`, `run_heads2.py`, `compare_heads2.py` and `run_heads_film.py` are the head test; `overlay.jpg` shows truth in green, measured in red (left) and blue (right).
