# How film zombies move, in numbers

27 December 2026. Written for Zombie Lab. The numbers are for scoring the simulated zombie and choosing reward settings. They are not motion to copy, and no motion data was taken from any film.

The same target table, for the scorer to read, is in `docs/film_motion_targets.json`.

## How far to trust this

Every number carries one of these marks.

- **M**: I read it by eye from paused frames of a clip playing in the browser. Step times are good to about one sampling gap (0.04 to 0.25 s). Angles are good to about 10 degrees at best. Speeds need a guess at the lens or the person's height, so allow 30 to 40% either way.
- **R**: a source reports it. Links are given.
- **J**: my judgement.
- **not measured**: I could not see it well enough, and I have not filled the gap.

Most M values come from one or two people in one shot. They show what a film did once, not an average for that film. No pose-tracking software was run. I found no published measurement of zombie walking, so the clinical figures come from people with stroke, ataxia (poor coordination from cerebellar damage) and Parkinson's.

## What matters most

1. **Shamblers do not step very slowly.** The walkers I could time took 60 to 135 steps a minute, which overlaps ordinary walking. They look slow because they stop, shift weight on the spot and take short, uneven steps.
2. **Uneven timing is the strongest cue.** The best heavy shambler I found (Day of the Dead, 1985) had step times of 0.58, 0.70, 0.45 and 0.60 s, after a full second of shifting its weight.
3. **They stand straighter than people remember.** Shambler torsos were mostly within 10 degrees of upright, with short lurches to about 25.
4. **Arms hang slightly out from the sides and barely swing.** They come up late, about 1 m from the victim, and take 0.4 to 0.6 s. Often only one arm reaches.
5. **They do not slow down before contact.** In the Walking Dead clip the walker carries on into the car and then folds onto it.
6. **They do not save themselves.** The Train to Busan movement director trained performers not to put a hand out when falling. The shoved zombie in Shaun goes down backwards with her arms flung wide.
7. **Fast infected get up in 1 to 1.7 s without kneeling.** Hands and feet are down, hips rise first, and they are already running as the hands leave the floor.
8. **A slow rise takes far longer.** Healthy older people take about 4 to 6 s. The one full slow rise I could time took about 15 s, though she was impaled on a pole.
9. **Screen runners are outside the present controller's range.** Real running is 2.5 to 4.5 m/s. The controller is trained to 1.2 m/s, and training penalises having both feet off the ground.
10. **The current controller's step rate is about three times too high.** The project's own scorer gives `combo_e_132M` 280 steps a minute at 1 m/s, where a person takes about 100. It also has the body turned about 67 degrees away from the player and one foot always landing behind the other. Taken together, that describes a fast sideways shuffle. Fix it before tuning any style.

## Style by style

"Leg" means leg length. Asymmetry is the size of left minus right, divided by their average.

### Steps and legs

| Style | Speed (m/s) | Steps per minute | Step / leg | Unevenness | Swing knee peak | Loaded knee; foot lift |
| --- | --- | --- | --- | --- | --- | --- |
| Night of the Living Dead, 1968 | not measured | about 135 while chasing the car (M) | not measured | step times vary by about 11%, no steady left-right bias (M) | 50 to 60 (M) | not measured |
| Dawn of the Dead, 1978 | about 0.33 (M, one man) | about 70; another man 80 to 120 (M) | not measured | one foot scuffs, with 0.5 s standing on both feet mid-walk (M) | not measured | scuffing seen; height not measured |
| Day of the Dead, 1985 | 0.9 to 1.1 (M, assumed lens) | about 103 (M) | about 0.6 (from speed and step rate) | about 0.2 in step time, from four steps, so weak (M) | not measured | not measured |
| The Walking Dead | 0.6 and 0.9 (M, two walkers) | 60 and 105 to 115 (M) | 0.5 to 0.7 (M) | not measured | about 45 (M) | not measured |
| Shaun of the Dead | not measured | 75 to 100 (M) | not measured | side-to-side shifts of 0.5 to 0.6 s on the spot (M) | not measured | wide stance; height not measured |
| 28 Days Later | not measured; sprinting | not measured, too dark and too many cuts | not measured | not measured | not measured | not measured |
| Dawn of the Dead, 2004 | not measured; sprinting | 200 to 270 (M, landings hard to see) | not measured | not measured | 90 to 110 (M) | not measured |
| Train to Busan | not measured; sprinting | not measured | not measured | not measured | not measured | squat of 120 to 130 degrees in the rise (M) |
| World War Z | no faster than a real person (R) | not measured | not measured | not measured | not measured | not measured |
| The Last of Us, clicker | near zero for 16 s (M) | not measured | not measured | wide stance (M) | not measured | 30 to 40 when folded forward (M) |
| Return of the Living Dead, Tarman | near zero (M) | feet out of frame | not measured | not measured | not measured | not measured |
| Thriller | not measured | not measured | not measured | side rock with a half cycle of 1.2 s (M) | not measured | not measured |

### Body, head and arms

| Style | Torso lean and sway | Head | Arms |
| --- | --- | --- | --- |
| Night, 1968 | not measured | not measured | one arm 30 to 40 degrees out, little swing; both up in the chase, one at shoulder height with a bent elbow (M) |
| Dawn, 1978 | 0 to 25 degrees, changing within a second (M) | not measured | 35 to 45 degrees out, or one hand forward at waist height (M) |
| Day, 1985 | within 5 degrees of upright (M) | not measured | 15 to 25 degrees out, elbows 20 to 30, no counter-swing (M); one woman swings hers to 70 to 80 (M) |
| The Walking Dead | 5 to 10, then 30 to 45 onto the car (M) | pitched forward 20 to 30 (M); each performer keeps their own tilt (R) | loose, slumped shoulders, not held straight out (R) |
| Shaun of the Dead | rocks from side to side (M) | turns before the body (M) | 15 to 25 out, then one or both reach (M) |
| 28 Days Later | not measured; 28 Weeks Later about 5 to 15 (M) | jerks on the spot (M) | low, wide and uneven (M) |
| Dawn, 2004 | 10 to 20 running, 50 to 60 coming off the floor (M) | not measured | wide in turns, then uneven pumping (M) |
| Train to Busan | about 40 leaving the floor (M) | leads the move, with rabies-like shaking (R) | trail behind the head and chest (R); one flung overhead in the rise (M) |
| World War Z | leads with the head (R) | teeth first, twitching (R) | not measured |
| The Last of Us | cycles between 10 and 45 to 50 every 4 to 6 s (M) | leads, and the body follows (R) | two-handed grapple in the attack (M) |
| Tarman | leans from the hips and sloshes side to side (R) | drifts sideways (M) | one 45 to 70 degrees out, the other 30 to 40 lower (M) |
| Thriller | about 5 one way to 2 the other, at about 0.4 Hz (M) | not measured | bent in front, later 45 to 60 out with hands hanging (M) |

### Rhythm, falls and contact

| Style | Pauses and surges | Hit or shoved, and falling | Getting up | Within reach of the victim |
| --- | --- | --- | --- | --- |
| Night, 1968 | steady chase (M) | not measured | from a crouch with hands down, about 1 s (M) | both arms up (M) |
| Dawn, 1978 | some people static for the whole shot (M) | not measured | not measured | not measured |
| Day, 1985 | 1.0 s of weight shifting before setting off (M) | not measured | not measured | not measured |
| The Walking Dead | delayed reactions, wandering path (R) | not measured; Fear the Walking Dead performers drop loosely (R) | not measured | arm rises 0.4 to 0.6 s before touching, no braking (M) |
| Shaun of the Dead | more than 3 s rocking on the spot (M) | shoved: several steps back, down in about 2.5 s, arms wide, no hand put out. Objects to the head: no flinch (M) | about 15 s: knee up, forearm, one straight arm, hips, hand last (M; impaled on a pole) | one-armed reach from about 1 m, full in 0.6 s (M) |
| 28 Days Later | quick, animal bursts (R) | not measured | forearms to hands in about 0.5 s (M) | not measured |
| Dawn, 2004 | none seen (M) | not measured | 1.0 to 1.1 s, both hands and feet, no kneeling (M) | not measured |
| Train to Busan | delays, then bursts (R) | rebounds off objects; wrist folds and the elbow or hip lands (R) | about 1.65 s from face down to running, one hand planted (M). The famous waist-only rise used wires (R) | runs into the victim without slowing (M) |
| World War Z | constant attack (R) | should not shield the head; crawls after leg or spine hits (R) | not measured | lunges teeth first (R) |
| The Last of Us | surges, then withers; broken tempo (R) | not measured | not measured | two-handed grapple (M) |
| Tarman | not measured | not measured | not measured | shoulders and arms lunge to stay upright (R) |
| Thriller | dance timing, not useful for pauses | not measured | not measured | not measured |

## Clips and times

Watch these for the reference shots. Uploads marked "fan" are not from the rights holder, and I did not download anything.

| Film | Clip | What to look at |
| --- | --- | --- |
| Night, 1968 | [Movieclips](https://www.youtube.com/watch?v=_d68kyNY0jI) | 1:23 rise; 1:29 chase; 2:49 following the car |
| Dawn, 1978 | [fan, 240p](https://www.youtube.com/watch?v=OVry0sp0PkE), [fan, 480p](https://www.youtube.com/watch?v=7zK_44APmbY) | 0:57 scuffed foot; 0:51 car park from above |
| Day, 1985 | [fan](https://www.youtube.com/watch?v=MFUr-0PERJc) | **5:18 to 5:22, the best heavy shambler** |
| The Walking Dead | [fan](https://www.youtube.com/watch?v=F2w38bbneys) | 0:49 to 0:52 |
| Shaun of the Dead | [Movieclips](https://www.youtube.com/watch?v=mqQ8Y9Sjp7o), [Universal](https://www.youtube.com/watch?v=Q0hH8mn3AzU) | Movieclips: 2:09 one-armed reach. Universal: 2:07 shove; 2:15 slow rise; 5:18 no flinch |
| 28 Days Later | [tunnel](https://www.youtube.com/watch?v=65TGOZHJadc), [church](https://www.youtube.com/watch?v=byHQUe9B0vI) | 0:44 in the church clip |
| 28 Weeks Later | [clip](https://www.youtube.com/watch?v=SC-eHCYXRqg) | 4:17 runners in daylight |
| Dawn, 2004 | [clip](https://www.youtube.com/watch?v=NKdSwLNrh7E) | 4:14 rise; 4:17 run |
| Train to Busan | [Studiocanal](https://www.youtube.com/watch?v=bRRfZRwG6nM), [NEW](https://www.youtube.com/watch?v=4VIrWisQNRI) | 0:01 first rise; **1:03 to 1:05, the best fast rise** |
| World War Z | [clip 1](https://www.youtube.com/watch?v=KV-T9QUagzw), [clip 2](https://www.youtube.com/watch?v=zvOfPhPxlSo) | too blurred and fast-cut to measure |
| The Last of Us | [fan](https://www.youtube.com/watch?v=oGttAmCrPBQ) | 1:53 attack; 2:35 folding on the spot |
| Return of the Living Dead | [clip](https://www.youtube.com/watch?v=OrSYy8PlN08) | 1:34 Tarman's arms |
| Thriller | [official](https://www.youtube.com/watch?v=sOnqjkJTMaA) | 7:42 side rock |

## What performers and directors say

**Romero's films.** Romero said he avoided demonstrating, told performers they were newly risen with stiff joints, and let them [improvise](https://www.kunc.org/2017-07-17/remembering-george-romero-a-filmmaker-who-brought-the-dead-to-life). His [reason for no running](https://www.paranormalpopculture.com/2010/08/master-of-dead-george-romero-on.html): "If they ran, their ankles would snap." Dawn had [little movement direction](https://www.mentalfloss.com/article/603954/dawn-of-the-dead-movie-facts), which fits how different its zombies are from each other. Accounts of what the 1968 cemetery zombie's actor based his walk on [conflict](https://dailydead.com/?p=315975).

**The Walking Dead.** Greg Nicotero asks for [slumped, loose shoulders and no straight-out arms](https://looper.com/277322/what-you-didnt-know-about-the-walking-deads-zombie-school), and for [slight drunkenness and late reactions, without a dragged leg or clawed hands](https://neuwritesd.org/2014/10/30/analyze-your-zombie-walk). Paths should [not be straight, and steps should neither glide nor stomp](https://www.insideuniversal.net/2016/06/becoming-a-walker-at-the-walking-dead-attraction-with-john-murdy-and-greg-nicotero/). Performers keep [their own head tilt, and turn the ears to a sound before the eyes](https://www.gunsandammo.com/editorial/how-amcs-the-walking-dead-creates-zombies/250078). A Fear the Walking Dead stunt performer describes the opposite legs: [stiff and dragging](https://www.yahoo.com/beauty/stunt-zombie-162458118.html).

**Shaun of the Dead.** Extras had [objects thrown at them until they stopped flinching](https://ca.news.yahoo.com/shaun-dead-oral-history-zombie-160000124.html). The choreographer worked from [slow, clumsy Romero zombies](https://cinema.com/articles/2591/shaun-of-the-dead-the-zombies.phtml).

**28 Days Later.** The infected were often [former athletes](https://www.slashfilm.com/1132598/not-just-any-old-extras-would-work-for-28-days-laters-zombie-horde), and close shots used a [fast shutter](https://theasc.com/articles/28-days-later-all-the-rage). Part of the jerkiness is therefore the camera, not the body.

**Train to Busan.** Movement director Park Jae-in trained performers [not to reach out when falling, to rebound off objects, and to move late and stiffly](http://www.heraldk.com/2016/08/03/%ea%b3%b5%ed%8f%ac%ea%b0%90%ec%9d%80-10%ec%b4%88%eb%a9%b4-%eb%81%9d%ec%a2%80%eb%b9%84-%ec%9b%80%ec%a7%81%ec%9e%84%ec%97%94-%ec%83%9d%ea%b0%81%ed%95%a0-%ed%8b%88-%ec%97%86%ec%96%b4). The head and ears lead, movement comes in bursts, and the waist-only rise was [done on wires](https://cine21.com/news/view?mag_id=84792). Do not ask the simulation to copy that rise. Jeon Young based the infected on [rabies, with the head and chest going first](https://www.korea.net/NewsFocus/Culture/view?articleId=188470).

**World War Z.** The team describes a [teeth-first lunge like an attack dog](https://www.cgw.com/Publications/CGW/2013/Volume-36-Issue-5-July-August-2013-/Zombie-Tsunami.aspx), [leading with the head and ignoring broken limbs](https://www.awn.com/print/vfxworld/zombification-world-war-z), [no faster than a person](https://cinemablend.com/new/Spines-Divine-Knees-Just-Fine-Director-Marc-Forster-Talks-World-War-Z-36663.html), and [never shielding the head](https://www.fxguide.com/?p=44318).

**The Last of Us.** Terry Notary: the [head leads, the body follows, and the tempo surges and withers](https://www.inverse.com/entertainment/last-of-us-infected-psychedelics-interview).

**Return of the Living Dead.** Allan Trautman moved Tarman [from the hips, leaning forward, sloshing sideways, with the arms lunging to keep him up](https://www.aol.com/articles/inside-strange-true-story-tarman-100000630.html).

**Where they disagree.** Foot dragging: Nicotero says no, others say yes. Muscle tone: Nicotero wants looseness, Romero stiffness. Both read as zombies, so pick one per character. I found no statement on zombie movement from the makers of Dawn 2004, and none from Michael Peters on Thriller.

## What gait research adds

- **Compare with slow healthy walking, not normal walking.** At 0.4, 0.6 and 0.8 m/s, [healthy adults](https://ruor.uottawa.ca/bitstream/10393/39866/7/Smith_Andrew_James_John_2019_thesis.pdf) take 65, 80 and 92 steps a minute, with swing knee peaks of 52, 57 and 60 degrees. The loaded knee bends only 5 to 9 degrees. Visibly bent knees are therefore a style choice, and one Tom has asked for.
- **Shambler: ataxia is the closest match**, as two neuroscientists [have argued](https://www.slate.com/articles/arts/culturebox/2014/10/why_do_zombies_lumber_a_neuroscientific_explanation_for_why_zombies_have.html). [Measured ataxic walking](https://eprints.whiterose.ac.uk/125101/8/1-s2.0-S0966636217310238-main.pdf) is 0.91 m/s and 99 steps a minute, with feet 0.17 m apart instead of 0.11. Step length varies by 9% instead of 3%.
- **Sway is smaller than expected.** Trunk side-to-side range was [9.8 degrees in ataxia against 8.7 in healthy people](https://pmc.ncbi.nlm.nih.gov/articles/PMC11174553/). The targets go above this on purpose, for the camera.
- **Limper: stroke.** Average speed is [0.74 m/s and the longer step is 1.13 times the shorter](https://pmc.ncbi.nlm.nih.gov/articles/PMC3914537/). In one study the weak side stepped [0.34 m against 0.47 m](https://pmc.ncbi.nlm.nih.gov/articles/PMC7887894/). Weak-leg swing knee peak is about [35 degrees](https://pmc.ncbi.nlm.nih.gov/articles/PMC9345751/). A knee counts as stiff [below about 44 degrees, or 17 less than the other leg](https://sites.utexas.edu/neptune/files/2024/09/clinbiomech120.pdf).
- **Runner.** At 2.5, 3.5 and 4.5 m/s, [28 runners](https://pmc.ncbi.nlm.nih.gov/articles/PMC5426356/) took 162, 171 and 183 steps a minute, with swing knee peaks of 94, 109 and 119 degrees.
- **Getting up.** Young adults take [2.6 to 3.7 s and healthy older adults 4.1 to 5.7 s](https://pmc.ncbi.nlm.nih.gov/articles/PMC7460168/). Over-65s usually go through [all fours, then one knee, pushing with a hand](https://pmc.ncbi.nlm.nih.gov/articles/PMC9958992/). After a stroke it is about [11 s](https://ira.lib.polyu.edu.hk/bitstream/10397/109716/1/12372.pdf).
- **Drunkenness is a poor numeric model.** At a 0.11% alcohol level, walking [barely changed](https://pmc.ncbi.nlm.nih.gov/articles/PMC9637089/).

Some of these figures were pulled from the papers by a page-reading tool rather than read line by line. Check the paper before quoting one elsewhere.

## Target table

Ranges for a 0.92 m leg. For another body, multiply speed by the square root of (leg / 0.92), and divide steps per minute by the same amount. Ratios and angles stay as they are. Weight 3 matters most on screen.

"Fast aggressor, now" stays inside today's speed limit. "Fast aggressor, film" is the running kind and cannot be reached without retraining.

The `combo_e_132M` column is from `evidence/scores/combo_e_132M.json` (requested speed 1.0 m/s), as left / right where there are two values. I did not check that scorer. Its left knee peak of 69 degrees disagrees with the 12 degrees in `HANDOVER_2.md`, so settle that before relying on either.

| Metric (unit) | Weight | Heavy shambler | One-sided limper | Fast aggressor, now | Fast aggressor, film | Current `combo_e_132M` | Basis |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Speed over the ground (m/s) | 2 | 0.45 to 0.8 | 0.35 to 0.65 | 1.1 to 1.5 | 3 to 4.5 | 0.99 | shambler M+R, limper R, runner R |
| Cadence (steps/min) | 3 | 60 to 95 | 55 to 85 | 115 to 140 | 165 to 200 | 279.8 | shambler M+R, limper R+J, now M (1968 zombie 135), runner R |
| Step length / leg length (ratio) | 2 | 0.4 to 0.6 | 0.33 to 0.52 | 0.58 to 0.78 | 1.1 to 1.65 | 0.21 | R, checked against two TWD walkers (M) |
| Each foot lands ahead of the other (ratio) | 2 | 0.3 to 0.6 | 0.18 to 0.45 | 0.5 to 0.78 | 1 to 1.65 | -0.36 | R+J |
| Step-time asymmetry (L-R size / mean) | 3 | 0.08 to 0.25 | 0.25 to 0.55 | 0 to 0.15 | 0 to 0.12 | 0.55 | shambler M (Day 1985 about 0.2 over 4 steps, weak), limper J: set above the published stroke median of about 0.18 (R) so that it reads |
| Step-length asymmetry (L-R size / mean) | 2 | 0.05 to 0.2 | 0.2 to 0.5 | 0 to 0.12 | 0 to 0.1 | 2 | limper R (0.28 and 0.32 from two published stroke groups; the pooled average is only 0.12), rest J |
| Step-time irregularity (SD / mean) | 2 | 0.1 to 0.25 | 0.08 to 0.2 | 0.05 to 0.12 | 0.03 to 0.1 | not computed | ataxia R (0.06 stride, 0.09 length), Day 1985 M (0.18 over 4 steps), widened J |
| Time each foot is in the air (s) | 2 | 0.4 to 0.6 | weak 0.45 to 0.7; strong 0.3 to 0.5 | 0.34 to 0.44 | 0.38 to 0.5 | 0.14 / 0.26 | calc from R; runner J |
| Both feet loaded (fraction) | 1 | 0.3 to 0.45 | 0.3 to 0.45 | 0.18 to 0.28 | 0 to 0.02 | 0.05 | R |
| Peak knee bend in swing (deg) | 2 | 42 to 62 | weak 20 to 40; strong 50 to 65 | 55 to 72 | 90 to 120 | 68.9 / 99.3 | R; film legs look at or below this (J) |
| Knee bend while loaded (deg) | 1 | 8 to 22 | weak 3 to 20; strong 10 to 25 | 12 to 25 | 20 to 35 | 16.9 / 22.5 | R for the low end, Tom's note + J for the high end |
| Foot lift in swing (m) | 1 | 0.02 to 0.07 | weak 0 to 0.03; strong 0.03 to 0.08 | 0.03 to 0.09 | 0.08 to 0.2 | 0.09 / 0.27 | J: could not be measured from film |
| Toe drag, weak side (fraction) | 1 | 0 to 0.15 | weak 0.15 to 0.5; strong 0 to 0.1 | 0 to 0.05 | 0 to 0.03 | not computed | J; sources disagree on dragging |
| Loaded foot sliding (m/s) | 2 | 0 to 0.08 | 0 to 0.12 | 0 to 0.08 | 0 to 0.15 | 0.21 / 0.6 | J |
| Trunk lean toward the player (deg) | 2 | 6 to 18 | 8 to 22 | 12 to 22 | 8 to 20 | 13.9 | M by eye (Day 1985 under 5, TWD 5-10, Dawn 1978 0-25), runner R (7-15) |
| Side-to-side rock (deg, half range) | 3 | 4 to 10 | 6 to 14 | 2 to 6 | 2 to 6 | 6.39 | Thriller M (about 4), ataxia R (about 5), widened J |
| Forward-back rock (deg, half range) | 2 | 3 to 8 | 4 to 10 | 2 to 6 | 2 to 6 | 6.84 | R low end (2), Tom's note + clicker M (10-50 slow swings) high end J |
| Rock frequency (Hz) | 2 | 0.3 to 0.8 | 0.4 to 0.75 | 0.9 to 1.2 | 1.3 to 1.7 | not computed | Thriller M (0.3-0.4), rest = half the step rate (calc) |
| Constant tilt to one side (deg, size) | 2 | 0 to 6 | 4 to 12 | 0 to 5 | 0 to 4 | -21.96 | J from frames; stroke trunk tilt is only about 2 (R) |
| Body facing away from the player (deg) | 3 | 0 to 25 | 0 to 30 | 0 to 12 | 0 to 10 | 66.7 | J from frames |
| Head hung forward of the trunk (deg) | 1 | 8 to 30 | 8 to 30 | -10 to 10 | -20 to 10 | not computed | J from frames |
| Head turns before the body (s) | 1 | 0.3 to 1 | 0.3 to 1 | 0.1 to 0.3 | 0.05 to 0.2 | not computed | R that it leads (Mainland, Notary, Park); size J |
| Arm angle from hanging, player far (deg) | 3 | 12 to 35 | weak 0 to 12; strong 20 to 55 | 25 to 60 | 30 to 70 | 70.3 / 46.3 | M by eye (Day 15-25, Night 30-40, Dawn 35-45, Tarman 45-70) |
| Left-right arm difference (deg) | 2 | 8 to 25 | 25 to 60 | 0 to 25 | 0 to 20 | 24 | J from frames; one-arm reach seen in Shaun (M) |
| Elbow bend, player far (deg) | 1 | 15 to 45 | weak 0 to 20; strong 25 to 60 | 30 to 80 | 60 to 100 | 134.2 / 0.5 | M by eye |
| Arm swing (deg, half range) | 1 | 0 to 6 | 0 to 8 | 5 to 20 | 20 to 45 | not computed | healthy total range 32, ataxia 15 (R); shambler M by eye: almost none |
| Distance at which arms come up (m) | 2 | 1.1 to 1.8 | 1.1 to 1.8 | 1.2 to 2.5 | 1.2 to 2.5 | not computed | M roughly (TWD, Shaun) |
| Time to raise the arm (s) | 1 | 0.35 to 0.8 | 0.4 to 0.9 | 0.15 to 0.35 | 0.1 to 0.3 | not computed | TWD and Shaun M (0.4-0.6); aggressor J |
| Hand ahead of shoulder, player in reach (fraction of arm) | 2 | 0.55 to 0.95 | weak 0 to 0.3; strong 0.6 to 0.95 | 0.6 to 1 | 0.6 to 1 | not computed | M by eye |
| Time spent nearly stopped (fraction) | 3 | 0.05 to 0.2 | 0.05 to 0.2 | 0 to 0.05 | 0 to 0.03 | not computed | Day 1985 and Shaun M (pauses of 1 s and over 3 s), share J |
| Surge (ratio) | 2 | 1.25 to 1.8 | 1.2 to 1.7 | 1.1 to 1.5 | 1.1 to 1.5 | not computed | R that they surge (Notary, Park); size J |
| Speed kept at contact (ratio) | 3 | 0.8 to 1.3 | 0.8 to 1.3 | 0.9 to 1.6 | 0.9 to 1.6 | not computed | R (Park, Jones), M in TWD: no slowing before the car |
| Hit to trunk on the floor (s) | 2 | 0.8 to 2.8 | 0.7 to 2.2 | 0.3 to 1.2 | 0.3 to 1.2 | not computed | Shaun M (one fall, about 2.5), rest J |
| Falls broken by a hand (fraction) | 1 | 0 to 0.35 | 0 to 0.35 | 0 to 0.35 | 0 to 0.35 | not computed | R (Park, Heo), M in Shaun |
| Floor to standing (s) | 3 | 4 to 9 | 5 to 11 | 1 to 2.2 | 1 to 2 | 1.76 | aggressor M (1.1 and 1.65), shambler between healthy older 4-6 (R) and Shaun about 15 (M) |
| Fastest upward head speed (m/s) | 2 | 0.4 to 1.1 | 0.4 to 1.1 | 1.5 to 3 | 1.5 to 3 | 2.59 | J, from rise times |
| Hands' share of the push (fraction) | 2 | 0.25 to 0.45 | 0.25 to 0.5 | 0.2 to 0.4 | 0.2 to 0.4 | 0.24 | J; hands stay down until the hips are high in the Busan, Dawn 2004 and Shaun rises (M) |
| Knees' share of the push (fraction) | 1 | 0.05 to 0.35 | 0.1 to 0.4 | 0 to 0.08 | 0 to 0.08 | 0 | shambler R (all fours, then half-kneel), aggressor M (feet and hands only) |
| Time on hands with knees or feet (s) | 2 | 0.8 to 3.5 | 1 to 4 | 0.3 to 0.9 | 0.3 to 0.9 | 0.24 | aggressor M (0.6-0.9), shambler M (Shaun, several s) trimmed J |

### How to compute each one

"Weak" and "strong" mean the weaker and stronger limb. New metrics are not in the scorer yet.

| Metric | How to compute it | Already in `train/zlab/metrics.py` | What moves it |
| --- | --- | --- | --- |
| Speed over the ground | mean horizontal speed of the centre of mass while walking. Scale by sqrt(leg length / 0.92) for other bodies | `walking.speed_mps` | speed (direct) |
| Cadence | 60 x landings / time between first and last landing, both feet. Film range seen 60-135 for walkers; scale by 1/sqrt(leg length / 0.92) | `walking.cadence_steps_per_min` | speed down; longer swing (air_target about 0.5 s) |
| Step length / leg length | foot-to-foot distance along travel at each landing / leg length; mean of the two medians. Speed = step x leg x cadence / 60, so keep the three together | `walking.step_length_over_leg` | follows from speed and cadence |
| Each foot lands ahead of the other | the smaller of the two per-foot step lengths / leg length. Below 0 means one foot never passes the other: a skip or crab walk | `min(walking.step_length_over_leg_lr)` | heading error first; leg strengths |
| Step-time asymmetry | size of median left step time - median right / mean of the two. Healthy people stay under about 0.08; the step onto the weak leg should be the slow one | `walking.step_time_asymmetry` | one leg strength lower (0.4-0.6) |
| Step-length asymmetry | size of median left step length - median right / mean size. 2.0 is not a limp: one foot always lands behind | `walking.step_length_asymmetry` | one leg strength lower |
| Step-time irregularity | standard deviation / mean of step time, each side separately, then averaged. A perfectly even gait reads as a machine | no, new | none directly: needs varied friction, delay or a varying speed request |
| Time each foot is in the air | median lift-off to landing | `walking.swing_time_s` | air_target |
| Both feet loaded | share of walking frames with both feet over 5% of body weight | `walking.double_support_fraction` | speed down |
| Peak knee bend in swing | median over swings of the largest knee angle. Stiff-knee gait is defined as under about 44 | `walking.peak_swing_knee_deg` | leg strength (scales the knee reward); knee_target 1.0 rad = 57 deg |
| Knee bend while loaded | median over stances of the mean knee angle. Healthy slow walking is nearly straight (5-9 at early stance) | `walking.mean_stance_knee_deg` | leg strength; w_stance |
| Foot lift in swing | median over swings of the highest point reached by the lowest part of the foot. Not the same quantity as published minimum toe clearance (14-24 mm) | `walking.foot_clearance_m` | leg strength; do not penalise a light toe scrape |
| Toe drag, weak side | share of the forward-moving part of swing with the toe sensor touching. A cue for the limper only; Nicotero tells performers not to drag | no, new | leg strength 0.3-0.5 on one side |
| Loaded foot sliding | load-weighted speed of the loaded foot. Anything visible reads as weightless | `walking.foot_slip_mps` | c_slip |
| Trunk lean toward the player | pelvis-to-neck line, forward angle from vertical, mean. Film shamblers are more upright than people remember | `walking.torso_line_lean_deg` | lean 0.15-0.30 rad; 0.35 aggressor |
| Side-to-side rock | half the 5th-95th percentile range of trunk side tilt after removing its 2 s mean | `walking.trunk_sway_side_amp_deg` | one leg weaker; lower speed; w_lean lower lets it move |
| Forward-back rock | same, forward tilt | `walking.trunk_sway_fore_amp_deg` | lower w_lean or draw lean slowly between two values |
| Rock frequency | dominant frequency of the detrended side tilt. It should rock once per two steps or slower, never faster | no, new | follows from cadence |
| Constant tilt to one side | size of the mean trunk side tilt. Current value comes with walking sideways, not with a limp | `walking.trunk_side_lean_deg` | unequal legs |
| Body facing away from the player | mean angle between pelvis forward and the player. Film walkers wander in path but their chest stays on the target | `walking.heading_error_deg` | w_face |
| Head hung forward of the trunk | head pitch minus chest pitch, mean. The model has no sideways neck joint, so a tilted head must come from the trunk | no, new | w_look pulls the other way |
| Head turns before the body | delay between head yaw and pelvis yaw after the player moves sideways | no, new | needs a reaction delay on the player direction |
| Arm angle from hanging, player far | angle of the shoulder-to-hand line from straight down, player beyond 1.8 m. Out from the sides and not swinging, rather than straight in front | `walking.arm_raise_deg` | reach 0.8-0.9 gives low arms far away and high arms close up |
| Left-right arm difference | size of left minus right of the angle above | `derived from walking.arm_raise_deg` | arm strengths, e.g. 0.15 and 1.0 |
| Elbow bend, player far | mean elbow angle | `walking.elbow_flex_deg` | reach |
| Arm swing | half the 5th-95th percentile range of shoulder pitch relative to the chest. Normal arm swing turns a zombie back into a person | no, new | none; penalise alternating arm swing |
| Distance at which arms come up | pelvis-to-player distance when either arm passes 45 deg | no, new | the reward now ramps from 3.0 m to 1.5 m: start later |
| Time to raise the arm | time from 45 deg to 80% of the final extension. The sudden change from dangling to grabbing is the scare | no, new | arm strength 0.6-0.8 |
| Hand ahead of shoulder, player in reach | forward hand-to-shoulder distance / arm length, player within contact radius + 0.3 m | `arm_extension, measured near` | reach 0.8-1.0 |
| Time spent nearly stopped | share of the approach with 0.3 s mean speed under 30% of the trial median. Covering 6 m in 12 s still needs about 0.5 m/s on average, pauses included | no, new | vary the speed request: 1.5-4 s walking, then 0.4-1.2 s near zero |
| Surge | 95th / 50th percentile of 0.5 s mean speed | no, new | vary the speed request up to 1.3-1.6 x for 1-2 s near the player |
| Speed kept at contact | speed toward the player in the last 0.3 s before contact / approach speed. Braking politely is a person | no, new | do not cut the speed request until after contact |
| Hit to trunk on the floor | first contact to trunk or pelvis loaded, for hits that do fell it. Several steps backward with the arms flung wide | no, new | leg strength; push training |
| Falls broken by a hand | share of falls in which a hand carries 5% of body weight before trunk or pelvis | no, new | no reward for hands during the fall, only once down |
| Floor to standing | motors on, lying, to the start of standing that lasts 0.5 s. 12 s is the project's own limit for falls | `rising.time_s` | leg strengths 0.5-0.8; lower vz_free |
| Fastest upward head speed | peak vertical head speed in the rise | `rising.head_up_speed_mps` | vz_free 0.6-0.8 for shamblers; leg strength |
| Hands' share of the push | hand impulse / total floor impulse after the trunk leaves the floor | `rising.lift_hand_share` | arm strengths at or above 0.7 on one side; w_hands |
| Knees' share of the push | knee impulse / total after the trunk leaves the floor | `rising.lift_knee_share` | leg strength |
| Time on hands with knees or feet | longest stretch with hands plus knees or feet loaded and trunk clear | `rising.all_fours_s` | as rise_time |

### Suggested score

Give 1 inside the range. Outside it, use exp(-(d / tol)^2), where d is the distance to the nearer edge and tol is half the width of the range or 10% of the larger edge, whichever is bigger. Take the weighted average and skip anything not computed.

## Settings to try

These are untested starting points (J).

| Style | Speed | Lean (rad) | Reach | Strength: left arm, right arm, left leg, right leg | Speed over time |
| --- | --- | --- | --- | --- | --- |
| Heavy shambler | 0.6 | 0.22 | 0.85 | 0.8, 0.65, 0.8, 0.65 | 1.5 to 4 s walking, 0.4 to 1.2 s nearly stopped, up to 0.9 m/s inside 2 m |
| One-sided limper | 0.5 | 0.28 | 0.85 | 0.15, 1.0, 0.45, 1.0 | the same, always with the same weak side |
| Fast aggressor, now | 1.2 | 0.33 | 1.0 | all 1.0 | constant |
| Fast aggressor, film | 3.5 | 0.25 | 1.0 | all 1.0 | constant; needs retraining |

- **Reach already depends on distance.** The training reward asks for a quarter of the reach setting when far away and 90% of it when close. A reach setting of 0.85 therefore means low arms far away and raised arms near the player. The change starts at 3 m, and film arms come up nearer 1 to 1.5 m, so start it later.
- **Pauses need no new training term at first.** Vary the requested speed while it runs. The trained range starts at 0.5 m/s, so check that it stays standing when asked for nearly zero.
- **Pauses and the time limit pull against each other.** Covering 6 m in 12 s needs about 0.5 m/s on average, pauses included.
- **Lower leg strength gives a weak leg, not automatically a stiff one.** If the weak knee does not drop to 20 to 40 degrees, the knee reward for that side needs changing.
- **The rise is far too quick for a shambler.** The scorer gives 1.76 s, with the head rising at up to 2.6 m/s. Lower leg strength and a lower `vz_free` should slow it.
- **The head cannot tilt sideways.** The neck turns and nods only, so a tilted head has to come from the trunk.

### Order to work in

1. Face the player and bring the step rate down. Until then, style scores mean little.
2. Add pauses and uneven step timing.
3. Make left and right differ, in both arms and legs.
4. Hang the arms until the last 1.5 m, then reach quickly, with no braking.
5. Slow the rise, with a hand planted until the hips are up.
6. Tune lean and side rock last.

## Turning video into 3D motion

### What "Google's new models" probably means

Most likely **GenCeption**, from Google DeepMind and collaborators ([project page](https://genception.github.io/), [paper](https://arxiv.org/html/2607.09024), [code and weights](https://github.com/google-deepmind/representations4d)). That is my inference. It turns video into depth, camera position and 3D body points. **It does not output a rigged skeleton.** The code is Apache 2.0 and the weights need no account. The files are 2.85 GB (small) or 28.7 GB (large), plus 0.51 GB. Its demo targets NVIDIA cards, I found no evidence that it runs on a Mac, and the released demo has no body-point example.

I found no public Google model that takes video and returns a rigged character. The nearest others:

- [Gemini Omni](https://deepmind.google/models/gemini-omni/) applies movement to a character but returns video.
- [D4RT](https://deepmind.google/blog/d4rt-teaching-ai-to-see-the-world-in-four-dimensions/) had no code or weights that I could find.
- [MediaPipe Pose](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) is a free 31 MB download giving 33 body points. It is not meant for people more than 4 m away, or for several people at once.

### Recommendation: SAM 3D Body, from Meta

It gives a full rig (127 joints, 70 body points and a mesh) from single frames, and a version exists for Apple chips. For Tom to approve:

| Item | Detail |
| --- | --- |
| Download | `model.safetensors`, 2.80 GB, from [mlx-community/sam-3d-body-dinov3-bf16](https://huggingface.co/mlx-community/sam-3d-body-dinov3-bf16) |
| Install | the `mlx-vlm` Python package, best kept in its own environment |
| Account and cost | none that I could see; free |
| Licence | Meta's SAM License |
| Speed | about [0.5 s a frame on an M3 Max](https://github.com/Blaizzy/mlx-vlm/tree/main/mlx_vlm/models/sam3d_body), by its authors; untested on this Mac |
| Also needed | a lawful copy of each clip as a file. I had none |

Two cautions. The page for this version warns that its results will differ from Meta's own, while the code's authors claim a near-exact match. Check a few frames against [another Mac version](https://github.com/sprited-ai/sam-3d-body-mps), which needs a Hugging Face login and Meta's approval. It also works one frame at a time, so expect jitter, and distance travelled is not reliable. This Mac's disk was 99% full (17 GB free) when I checked.

**With no download at all:** macOS already includes [Apple's 3D body pose request](https://developer.apple.com/documentation/vision/vndetecthumanbodypose3drequest). It finds 17 joints on one person and stops at the ankles, so it would help with lean, arms and knees but not foot contact.

### Alternatives

I found no confirmed Apple GPU support for any of these.

| Model | Output | Main obstacle |
| --- | --- | --- |
| [GEM-X](https://huggingface.co/nvidia/GEM-X) (NVIDIA) | body motion in world space with foot contacts | about 7.1 GB; NVIDIA examples only. Commercial use allowed. The best choice if an NVIDIA machine is available |
| [GVHMR](https://github.com/zju3dv/GVHMR) | body motion in world space | non-commercial; needs body-model accounts |
| [WHAM](https://github.com/yohanshin/WHAM), [TRAM](https://github.com/yufu-wang/tram) | body motion in world space | code is MIT, but the SMPL body model needs an account and [bars commercial use](https://smpl.is.tue.mpg.de/modellicense.html) |
| [InstantHMR](https://huggingface.co/momolesang/InstantHMR) | body pose per frame | 129 MB; mostly non-commercial |
| [Multi-HMR 2](https://github.com/naver/multi-hmr2) | several people per frame | 1.6 GB; non-commercial |

**A cheaper check first:** the [100STYLE](https://www.ianxmason.com/100style/) motion-capture set includes Zombie, DragLeftLeg, LimpLeft and Drunk walks. It is CC BY 4.0 and a [1.5 GB download](https://zenodo.org/record/8127870). Measuring its step rate, asymmetry and knee angles would test the ranges above without any video tracking. It is one actor's idea of a zombie, and it must stay a measuring stick: the project forbids it as a source of motion.

## Measured from footage (27 December 2026, late evening)

Three clips were downloaded with Tom's approval and measured with SAM 3D Body (`tools/pose3d/README.md` has the accuracy tests). These values carry the mark **MP**: measured from video by that model. Nothing above has been changed; where this section disagrees, it is the better evidence for angles.

**Small sample.** Eight film performers in shots of 0.6 to 5 seconds, and three soldiers. Each shows what one person did once. The camera's own tilt is unknown in the film, so absolute lean carries about 5 degrees of extra doubt.

### What changed

1. **The head can hang and bob a lot, but not on everyone.** The man in the white shirt walks with his head 26 degrees forward of his trunk, swinging 12 degrees either way. The coat man's hardly moves (2). This supports loose, heavy necks on some zombies, with a different amount for each.
2. **When a ghoul lunges, its head tips back.** Chasing Barbra, the cemetery ghoul leans about 33 degrees while his head tips back 12 against his trunk, so his eyes stay on her. That fits Tom's note about eyes staying locked on the player.
3. **Arms hang lower than the targets say.** Walking ghouls held them 9 to 26 degrees from straight down, both sides within 6 degrees of each other, unless one arm was reaching (69 against 13).
4. **Trunk rock is a little smaller than the targets**, 2 to 8 degrees each way.
5. **Step timing agrees with the earlier reading.** The cemetery ghoul takes about 125 to 140 steps a minute; the white-shirt man about 83, with one side 20% slower.
6. **A slow rise was found**, at 1:10:17 to 1:10:23.

### Performers in Night of the Living Dead (1968)

Times are in the archive.org file. Degrees. A dash means the view cannot measure it to about 8 degrees. "Wobble" is half the range from the 5th to the 95th percentile.

| Who, when | View | Lean | Side rock | Head forward (+) or back (-) | Head wobble, nod | Head wobble, sideways | Arm raise, left / right | Elbow, left / right |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Cemetery ghoul, chasing, 9:06 | 45 | 33 (12 to 43) | - | -12 | 16 | - | 42 / 24 | 49 / 62 |
| Same, crossing a field, 9:27 | front | - | 6 | - | - | 5 | 26 / 23 | 53 / 66 |
| Same, along the house, 11:49 | 45 | 15 (3 to 28) | 7 | -10 | 10 | - | 69 / 13 | 73 / 37 |
| Same, swinging at a lamp, 11:55 | 45 | 8 (-1 to 22) | 10 | +2 | 9 | - | 86 / 73 | 72 / 70 |
| Same, standing and looking, 12:54 | front | - | 8 | - | - | 3 | 15 / 9 | 43 / 57 |
| Nightgown woman, 68:13 | front | - | 4 | - | - | 3 | 25 / 23, forearms held up | 80 / 81 |
| Man in shorts, 68:14 | front | - | 3 | - | - | 3 | 10 / 11 | 33 / 30 |
| Man in a coat, 68:15 | 45 | 7 (3 to 13) | 3 | +2 | 2 | - | 12 / 9 | 18 / 18 |
| T-shirt man, 18:41 | front, tilted shot | - | - | - (looks bowed) | - | 1 | - | 25 / 23 |
| Man in a suit, 18:40 | front, tilted shot | - | - | - | - | 1 | - | 21 / 18 |
| White-shirt man, 70:21 | side, partly behind | 1 (-6 to 8) | 2 | **+26** (13 to 37) | 12 | - | - / 13 | - / 19 |
| Striped-dress woman, 70:24, 0.6 s | side, partly behind | 8 | - | -1 | - | - | - / 39 | - / 21 |

- Sideways head tilt reads about 40% too small in our tests at this picture quality, so true sideways wobble was probably nearer 5 to 8.
- Views from partly behind were not tested on our renders. They look right when drawn over the frames.
- Elbows are the weakest column: 10 degrees median error on old film, 41 at the 90th percentile.

### Steps and the rise, by frame counting

| | Step times | Steps a minute | Notes |
| --- | --- | --- | --- |
| Cemetery ghoul, field | 0.40 to 0.50 s, 8 steps | about 126 | even, to within the 0.1 s sampling |
| Cemetery ghoul, chasing | 0.40 to 0.47 s, 3 steps | about 140 | |
| White-shirt man | 0.70, 0.80, 0.60, 0.80 s | about 83 | asymmetry 0.21; near knee peaks 54, 72 and 66 per swing, about 15 to 25 in stance |
| Man in a suit | 0.80 s, one step | about 75 | |
| Nightgown woman, man in shorts, coat man | mostly shuffle on the spot | - | few clear steps in 2 to 5 s |

**The rise** (a different man in a white shirt, who falls in front of the truck; timed by eye from frames, and partly hidden at the end):

| Moment | Seconds after the chest leaves the ground |
| --- | --- |
| One arm planted straight, chest up | 0.2 |
| On hands and knees | 0.4 |
| First foot planted, hand still down | 1.8 |
| Hands leave the ground | about 2.2 |
| Moves off bent double, then upright and reaching | about 5.5 |

He goes hips first with one hand planted, and the trunk comes up last, already walking. He is on all fours for about 1.4 s.

### Crawling

The numbers and suggested ranges are in `docs/film_crawl_targets.json`. In short: three soldiers, seven pulls. The arms alternate, 19 to 32 pulls a minute each. The hand starts about 0.42 arm lengths ahead of the shoulder and ends about 0.19 ahead, so a pull is about 0.26 long, 0.45 at most. The forearm lies planted with the elbow bent 100 to 140 degrees, the trunk is flat and the head low. Their legs helped, so speed, raised hips and part of the trunk swing do not carry over to a body without legs. The night clip had nothing usable.

### Proposed changes to `film_motion_targets.json`

Not applied. Ranges are for `classic_heavy_shambler` unless marked.

| Target | Now | Seen | Proposed | Strength |
| --- | --- | --- | --- | --- |
| `lean` | 6 to 18 | 1, 7, 8, 15 | 2 to 16 | fair: 4 performers, 5 degrees of camera doubt |
| `lean`, fast aggressor | 12 to 22 | 33 in one chase | 12 to 30 | weak: one shot |
| `head_pitch` | 8 to 30 | -10, -1, +2, +26 | -10 to 30, **chosen per character** | fair |
| `head_pitch`, fast aggressor | -10 to 10 | -12 in one chase | -20 to 5 | weak |
| `arm_raise_far` | 12 to 35 | 9 to 26, one reaching arm 39 | 8 to 30 | good: 6 performers |
| `arm_difference` | 8 to 25 | 1 to 6 walking, 56 when reaching | 0 to 15, or 40 to 60 with one arm out | good |
| `elbow` | 15 to 45 | 18 to 33, cemetery ghoul 43 to 73, nightgown 80 | 15 to 65 | weak |
| `sway_side` | 4 to 10 | 2, 3, 3, 4, 6, 7, 8 | 2 to 8 | fair; stretches were too short to remove the 2 s mean |
| `sway_fore` | 3 to 8 | 4, 7, 11 | 4 to 11 | weak |
| `side_lean` | 0 to 6 | 1 to 5, one of 10 | keep | |
| `cadence` | 60 to 95 | 75, 83 | keep | |
| `cadence`, fast aggressor | 115 to 140 | 126, 140 | keep | |
| `step_time_asymmetry` | 0.08 to 0.25 | 0.21 | keep | |
| `swing_knee`, `stance_knee` | 42 to 62, 8 to 22 | peaks 54 to 72, stance 15 to 25 | keep | one person |
| `rise_time` | 4 to 9 s | about 5.5 s | keep | one rise |
| `rise_all_fours` | 0.8 to 3.5 s | 1.4 s | keep | one rise |

Two new measures are worth adding, because nothing scores a loose neck yet:

| New target | Proposed | Based on |
| --- | --- | --- |
| `head_wobble_fore`: half the 5th to 95th percentile range of head pitch against the trunk | 2 to 16, with 8 to 16 for loose-necked zombies | 2, 9, 10, 12, 16 |
| `head_wobble_side`: the same, sideways | 3 to 10 | 1 to 5 seen, raised for the known under-reading; partly judgement |

## Gaps

- 28 Days Later, World War Z, Thriller's steps, Tarman's feet and the clicker's steps could not be measured.
- Constant side lean, foot lift, toe drag and most left-right differences are judgement.
- Only one full slow rise and one shove were timed.
- The settings have not been run in the simulator.
