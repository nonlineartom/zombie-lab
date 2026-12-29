# Second cast: overnight log (28 to 29 December 2026)

Tom's ask: 5 new normal people and 10 wild cards with a wide range of sizes, shapes and limb types; built and tested, with working eyes; then trained until at least 10:00 on 29 December, split between this MacBook and ogma. Continue after any 5-hour usage limit.

Work happens in the worktree `.claude/worktrees/meshi-api-zombies-446db6`, branch `claude/meshi-api-zombies-446db6`. The main checkout and the page on port 4173 are not touched. `train/.venv` and `web/node_modules` are links to the main checkout: never commit them.

People: riot_officer, bride, chef, old_woman, runner. Wild: knuckle_brute, tiny_husk, stilt_legs, ball, armless, one_leg, half_crawler, scythe_arm, big_head, two_heads.

- Concepts: tools/meshy_cast2.py (Meshy pictures) and tools/codex_concept.sh (brute, bride, big head, two heads). 3D and auto-rig: meshy_cast2.py model / rig. Key: tools/newkey.sh.
- Rig repairs: tools/fit_cast2_rigs.py. Bodies: tools/build_cast2.sh NAMES. Skeleton pictures: train/rig_xray.py.
- Eyes: measure with tools/face_grid.py + face_axes.py, enter in web/src/gaze.ts.

## Training, round 1 (started 22:3x on 28 Dec)
- MacBook (this worktree, train/): c1_people5, c1_knuckle_brute, c1_stilt_legs, c1_two_heads, c1_scythe_arm, c1_armless.
- ogma (~/zombie-lab-cast2/train): c1_tiny_husk, c1_ball, c1_big_head, c1_one_leg, c1_half_crawler.
- Seeds: train/seed_cast2.py. Start: train/start_cast2.sh. Resume a dead run: `zsh start.sh NAME ...same args... --resume`.
- Brute rebuilt at 1.9 m (690 kg at 2.3 m was beyond the muscle rules), now 395 kg. Big head's skull capped at 30% of the rest of him.
- If one_leg cannot learn to stand: rename her leg motors so the trainer treats her as a crawler that also pushes with a leg.

22:2x Strength margins measured (train/margins.py). Ball, big head, one-leg and half-crawler could not physically unfold; husk was over twice too strong. Corrected in bodygen.py PROPORTION; ogma runs restarted as c2_* (start_cast2b.sh). All 15 have working eyes: `node web/tests/eyes_cast2.mjs` passes.

22:2x Brute restarted as c2 from the hands-first standard controller (c1 stalled on hands and knees). Half crawler c3 with the pulling aid on (level 1).
Half crawler c4: zenv.c fined every landing of a one-armed crawler (needed the other hand last); fixed, trainer only.

22:31 (goal from Tom: train on very uneven, climbable, changing ground.) Terrain added: zenv.c t_*, env.py terrain_xml, ppo.py --terrain. 36 pieces, 35 felt heights appended to the inputs, difficulty tlev per world. Check: terrain_check.py. Runs t1_* started from c1_* with start_terrain.sh. Next: twins in core.py and sim.ts, page terrain; move ball, big head, brute, husk over once they get up; one_leg and half_crawler still stuck on flat.
22:36 Terrain twins done: Lab.feel (core.py), Sim.feel + terrain.ts (page: ?ground=mixed&hard=0.6&seed=3). Parity: web/tests/terrain_parity.mjs + train/terrain_parity.py (OK to 1e-5 for 60 decisions). one_leg is a crawler that pushes with her leg (bodygen DRAGS); works. Brute on terrain (t1). ball, big_head rise only with help so far.

## Baseline on the test course (terrain_eval.py), flat-trained controllers, 22:39. "came" at difficulty .25/.5/.75/1, then share of time up
armless 62/28/16/12, up 73/48/35/29 | stilt 62/32/15/13, up 67/48/36/31 | riot officer 55/35/15/10, up 69/46/33/29 | runner 57/37/19/9, up 76/54/38/31 | brute 62/31/19/11, up 71/56/45/39 | two heads 68/40/19/16, up 72/53/35/30

## How to carry on (after a limit or a restart)
`zsh train/watch_cast2.sh 0` prints every run on both machines. Score with terrain_eval.py. Ship to the private page with ship_cast2.sh and tools/private_page.sh. Raise difficulty only through success (tlev). Bodies must not change under a running controller.
22:40 big head on terrain (t1). Ball: strength_probe.py says skill, not strength (x1.8 changes nothing): c6_ball with many all-fours and crouch starts.
22:42 both crawlers on terrain (t1). All but the ball are now on uneven ground.
22:43 check-in: all 15 bodies training on both Macs, none died. Difficulty T: armless .26, stilt .25, scythe .24, two heads .22, husk .19, brute .18, people .15-.17, big head .11. Laptop 9.2 GB free.
22:52 MacBook was draining 1.45 A (17 W) while plugged in (120 W charger): six runs were too many. train/power_governor.sh now pauses/resumes whole runs by the real battery current and rotates them; log runs/power.log. About 3 of 6 run at once. To kill a paused run: kill PID; kill -CONT PID. If the governor is not running, start it: nohup zsh power_governor.sh 3 >> runs/power.log 2>&1 &
23:00 Test course now (.25/.5/.75/1 came): armless 72/61/44/25, stilt 67/45/40/22, riot 72/41/33/18, runner 76/52/36/23, old woman 61/41/22/10. Power: +0.9 to 1.6 A with 3 of 6 going, runs rotate. Ball rises 38% with help 0.2 (was 1%), alone still 1%: keep going.
      Crawlers were too weak to out-pull their drag (0.92 half crawler, 0.55 per arm one_leg; legless 1.4): arms x1.55 / x1.6 (bodygen PULL), restarted as t2_half_crawler, t2_one_leg on ogma.
23:30 All 15 running, battery 67% and rising (3-4 of 6 at once). Course (.25/.5/.75/1 came): scythe 78/68/55/31, brute 67/51/31/21, two heads 74/56/36/30, husk 80/64/59/41, big head 82/79/64/45, one_leg 61/47/33/30 (was 14/8 before stronger arms). Half crawler 1.27 m in 12 s, real reach-plant-pull (clip). Ball first rises alone: 0.36 as himself in the training log. Move ball to terrain once own > 0.7.
23:30 Ball rises alone (0.75 as himself): moved to terrain as t1_ball. All 15 now on uneven ground. MacBook dipped to -0.7 A during my scoring; governor corrects.
00:00 All 15 running; battery 71% (+17 since 22:58). T now: people .42-.50, armless .66, scythe .69, stilt .60, two heads .57, brute .51, husk .74, big head .78, ball .31, one_leg .53, half crawler .10. Page test on rubble (web/tests/live/ground_watch.mjs, 32 s, autopilot charges): all six walkers got up again; most 3-9 s, two heads 23 s once.
00:14 Peak rise power, W/kg (limit about 20): brute 27, runner 24, ball 22, armless/stilt/scythe 20, riot/bride/husk/big head 19, two heads 17, chef 14, old woman 12 (old cast: office worker 18, teen 22). Tightened live with control.json: c_super up, super_wkg down; ball vig_muscle 0 -> 0.2 (goal 0.4), stun 0.3 -> 0.6. Hands do only 4-6% of the push for most (big head, husk, ball 17-24%). score.py now accepts terrain controllers. RE-MEASURE with power.py in about an hour.
00:29 T: big head .89, husk .86, one_leg .77, scythe .74, armless .70, two heads .66, stilt .64, people .49-.58, brute .53, ball .48, half crawler .14. Power: ball 22->20, runner 24, brute 26 (few MacBook runs had the new rule yet). feeble (borrowed leg/back strength near the floor, inherited -0.5) being weaned: -0.35 (brute -0.25); next steps toward 0 if they still rise. Governor may now spend battery above 72%.
00:59 Power now: runner 22, brute 26, armless/ball/scythe 18, riot/big head 17, two heads/husk 16. Course .5/1: runner 62/32, old woman 57/28, armless 58/29, two heads 60/36, stilt 53/28, ball 67/42, big head 84/62, one_leg 68/50, brute 36/12 (fell from 51/21: c_super 1.6 too harsh, eased; feeble 0, vig_muscle .5 instead). feeble step 2: -0.2 for the rest (ball -0.35). one_leg T .93, half crawler T .19. Battery 81%, 5 of 6 going.
01:29 All 15 running, battery 77%. Power: brute 21 (was 26), runner 20, scythe/armless 17, bride/big head/husk/ball 16, two heads 15. Brute course .5/1 back to 54/21. Half crawler .25/.5: 36/25 (was 14/9). feeble now 0 for all but the ball (-0.15); super_walk 4.7 -> 6.5 (7 stilt) because it fined climbing; stilt's T had slipped .64 -> .57. Next: check rising without borrowed strength, then hands (5% of push for people, scythe, two heads).
02:00 feeble 0 for all but ball: everyone still rises; power brute 21, stilt 20, runner 19, rest 10-16. Course .5/1: riot 53/32, runner 59/26, old woman 53/27, armless 59/28, scythe 72/38, stilt 45/27, two heads 62/41, brute 55/22, husk 74/52, big head 83/71, ball 66/41. Plateau on hard ground -> new reward w_clamber (zenv.c: pays progress and height won at an obstacle over ~0.2-0.4 leg, any posture). TRIAL: t3_people5 from runs/keep2/people5_0205_before_clamber.pt. Compare people on the course in an hour; if better (runner/riot/old woman at 1.0 above 26/32/27) give it to the others, else go back to the kept file.
02:10 Governor: the people5 run always goes, the other five rotate (t3_people5 had waited 8 min paused).
02:29 All 15 running, battery 72% steady at 3-4 jobs. Clamber trial at ~20M steps, n=160, before vs now at .5/1: runner 56/27 vs 55/32, riot 52/30 vs 57/31, old woman 54/28 vs 53/29: no harm, no clear gain yet. Judge at ~60M+ steps (about 03:15); standard error about 4 points per cell.
03:01 Course by kind at .8 (terrain_eval --set t_kind): blocks 26-38%, walls 30-52, rubble 38-56, broken 51-71; freezing all movement changes little, so collapses are handled and height is the problem. Clamber reward: walls up (riot 33->41, chef 46->52, runner same), blocks same: kept. NEW: separate difficulty per kind (tl[]), t_tough .55 = blocks and walls over half. All walkers restarted as t4_* (restart_tough.sh); previous versions in runs/keep2. Crawlers unchanged (t2_*). Baseline to beat, n=192 at .8: blocks runner 23, riot 23, chef 29; walls 34, 41, 52.
03:29 All running; battery 72%, 3 jobs. t4 steady: people T .53 (blocks .40, walls .47). Half crawler tested at set speeds: ~70% of the pace asked at any speed/grip on the flat, 98% on belly; only bumps stop him. cr_flat .18 paid him only while level: t5_half_crawler with cr_flat .42, w_clamber 4, chr_p .6 (before: course numbers above this line in the shell; keep2/t2_half_crawler.pt on ogma).
03:37 t4 vs before (n=192, and reach.py): level within chance; extra block/wall practice alone did not help. The old course also counted a player who walks away as a miss: use reach.py (standing player, 15/30 s). reach at .8, 30 s, blocks/walls BEFORE t6: runner 52/76, riot 34/54, old woman 26/48, armless 67/74, scythe 45/67, stilt 42/66, two heads 47/75 (se ~5). Felt points were 20 cm apart: added 2x4 fine heights per foot (hand for crawlers), inputs 35 -> 51, all three twins, parity OK. All walkers restarted as t6_*; one_leg still t2, half crawler t5 (35 heights).
04:05 t6 after 15-27M steps: big head, husk level; people5 worse on reach (riot 29/39, old woman 19/32, runner 45/65), so foot sense not proven. CAUSE FOUND (step_height.py): one leg could push up only 4-8 cm; same controllers with strength x1.5 reach more (old woman blocks 28->41, stilt 50->58, walls 56->66). Bodies of 10 walkers changed: hip_y and knee force x1.4, max speed x.75 (bodygen CLIMBS), peak power about the same. Restarted t7_* (people5 from keep2/t4_people5.pt). Controllers before 04:0x are for the OLD legs. Brute, ball, big head, crawlers unchanged. TODO in an hour: reach.py blocks/walls, power.py.
04:28 All 15 running, battery 74% (5 jobs). Power on the new legs: brute 22 (old legs, vig .5), runner 20, stilt 20, armless/scythe/husk 15, riot/two heads 14, old woman 10: no springing. reach.py at .8 after ~20 min of t7 (blocks/walls, 30 s): runner 49/55, riot 32/44, old woman 33/36, armless 74/80, scythe 51/58, stilt 47/59, two heads 49/62: blocks level or up, walls down. DO NOT restart before ~05:15; then rerun reach.py and fall back to keep2/t4_*, t6_* (old legs: undo CLIMBS) if walls have not recovered to: runner 76, riot 54, old woman 48, scythe 67, stilt 66, two heads 75.
04:58 All 15 running, undisturbed t7. battery 73% 1098 mA, plugged in Yes: 3 of 6 runs going. Next: reach.py from 05:15.
05:29 NEW LEGS KEPT. reach.py .8, 30 s, n=256 (blocks/walls; before -> now): runner 52/76 -> 66/75, riot 34/54 -> 46/51, old woman 26/48 -> 35/47, armless 67/74 -> 77/76, scythe 45/67 -> 62/70, stilt 42/66 -> 51/64, two heads 47/75 -> 61/68; husk 72/66 -> 74/70, big head 71/68 -> 75/75. Copies in runs/keep2/t7_*_0525.pt. Leave them to train; no more restarts unless something breaks. Before 10:00: freeze picks by reach.py + power.py, film, report.
05:29 All 15 running; battery 74% -858 mA, plugged in Yes: 5 of 6 runs going. Brute vig_muscle .5 -> .6 live (22 W/kg, limit 20).
06:01 All 15 running, battery 72% gaining. Half crawler course .15/.3/.5: 49/42/34 (was 39/28/18). reach 30 s at .4/.8: brute broken 69/47 blocks 56/21 walls 58/19; ball 69/51, 65/19, 59/22 (weak on tall ground: bulky, short legs). one_leg 46/37, 51/32, 48/33, but at 0.1 m/s 30 s is only 3 m: use a longer time for her.
06:32 All 15 running, battery 74%. Brute power 18: ALL now within 20 W/kg. reach.py now counts arm's reach (matters for the brute, arms 1.3 m); ball stops at walls, reaching over. Numbers in the chat.
      reach.py with arm's reach, 30 s: runner       blocks 0.8: 59%/67% 11s | walls 0.8: 70%/80% 8s;riot_officer blocks 0.8: 37%/53% 25s | walls 0.8: 47%/61% 16s;ball         broken 0.4: 52%/71% 15s | broken 0.8: 31%/55% 23s | blocks 0.4: 42%/55% 20s | blocks 0.8: 17%/26% nans | walls 0.4: 37%/58% 19s | walls 0.8: 8%/23% nans;knuckle_brutebroken 0.4: 76%/81% 9s | broken 0.8: 56%/61% 12s | blocks 0.4: 62%/68% 11s | blocks 0.8: 25%/37% nans | walls 0.4: 59%/68% 12s | walls 0.8: 18%/23% nans;old_woman    blocks 0.8: 24%/43% nans | walls 0.8: 33%/53% 24s;
07:00 All 15 running. Project tests: parity_v2, eyes, feel, autopilot pass; characters and skin fixed for the new cast: torn hem measures itself (skin.ts dressStump), skull tolerance scales, bride / riot officer / old woman / two heads given more distinct traits in characters.json (runs keep the values they started with; within the trained range). Still to run before the end: page.mjs, sound.mjs, pack/horde tests.
07:29 All 15 running, battery 75%. page, sound, pursuit, pack tests pass (pack needs scripts/sync-assets.mjs first). Half crawler flat across ckpt 50M-300M (53/42/31 at .02/.25/.5): his limit; pick any, ckpt_00100M or 150M.
07:30 The crowd page refused more than 11 bodies: roster.ts crowdCast keeps horde/yard/platform on the original eleven; new cast plays on the solo page. pack, page pass; horde test needs its full 17 s. Adding the new cast to the crowd is separate work (places, gait samples, spacing, climbing data).
08:01 All 15 running, battery 73%. recover.py (thrown down, up within 20 s, flat/.6): armless 100/99, stilt 100/94, one_leg 91/87, half crawler 70/71 (stuck on their backs). p_fallen raised live: one_leg .15 -> .45, half crawler .05 -> .5. Before that: keep2/one_leg_0800.pt, keep2/half_crawler_150M.pt. Recheck recover.py AND crawling (terrain_eval) at 09:00; keep whichever is better overall.
08:30 All 15 running, battery 74%. Crawlers after 25 min of p_fallen: no change in righting (one_leg 87->89, half crawler 75->73 at 20 s), crawling unchanged (one_leg .25/.75: 79/72 -> 76/69; half 55/42/31). Noise had shrunk to .08: std_min raised live to .17 / .20. Judge at 09:30; else use keep2/one_leg_0800.pt, keep2/half_crawler_150M.pt.
08:59 All 15 running, battery 75%. Crawler righting: no gain with more noise either; FINAL PICKS keep2/one_leg_0800.pt, keep2/half_crawler_150M.pt. Filming: web/tests/live/ground_clip.mjs.
09:35 05:25 copies vs latest at ~09:30 (reach .8, 30 s, blocks | walls | mixed):
armless       keep2/t7_armless_0525.pt       n~120 | blocks 0.8: 68%/80% 10s | walls 0.8: 72%/78% 9s | mixed 0.8: 68%/78% 9s
armless       t7_armless/latest.pt           n~120 | blocks 0.8: 77%/83% 10s | walls 0.8: 71%/77% 9s | mixed 0.8: 68%/76% 9s
old_woman     keep2/t7_people5_0525.pt       n~120 | blocks 0.8: 23%/34% nans | walls 0.8: 22%/43% nans | mixed 0.8: 22%/40% nans
old_woman     t7_people5/latest.pt           n~120 | blocks 0.8: 27%/45% nans | walls 0.8: 26%/48% nans | mixed 0.8: 21%/43% nans
runner        keep2/t7_people5_0525.pt       n~120 | blocks 0.8: 55%/64% 12s | walls 0.8: 68%/73% 9s | mixed 0.8: 55%/67% 13s
runner        t7_people5/latest.pt           n~120 | blocks 0.8: 68%/77% 10s | walls 0.8: 75%/79% 7s | mixed 0.8: 65%/74% 9s
scythe_arm    keep2/t7_scythe_arm_0525.pt    n~120 | blocks 0.8: 49%/57% 16s | walls 0.8: 57%/68% 12s | mixed 0.8: 55%/68% 13s
scythe_arm    t7_scythe_arm/latest.pt        n~120 | blocks 0.8: 54%/70% 13s | walls 0.8: 51%/64% 14s | mixed 0.8: 54%/69% 12s
stilt_legs    keep2/t7_stilt_legs_0525.pt    n~120 | blocks 0.8: 39%/50% nans | walls 0.8: 52%/62% 14s | mixed 0.8: 41%/52% 21s
stilt_legs    t7_stilt_legs/latest.pt        n~120 | blocks 0.8: 55%/67% 13s | walls 0.8: 57%/66% 12s | mixed 0.8: 56%/68% 12s
two_heads     keep2/t7_two_heads_0525.pt     n~120 | blocks 0.8: 57%/62% 11s | walls 0.8: 61%/68% 11s | mixed 0.8: 50%/62% 16s
two_heads     t7_two_heads/latest.pt         n~120 | blocks 0.8: 62%/68% 11s | walls 0.8: 69%/76% 9s | mixed 0.8: 57%/68% 11s

## Final picks, frozen 09:54 on 29 December
train/runs/keep/cast2_*.pt, exported as bundles/cast2_* (PICK=1 zsh train/ship_cast2.sh). Training went on after this; compare any later version with reach.py and power.py before swapping.
reach.py, any ground, standing player, 30 s, at .4/.8/1: 
big_head      n~106 | any 0.4: 85%/90% 10s | any 0.8: 78%/89% 10s | any 1: 71%/81% 11s
old_woman     n~106 | any 0.4: 45%/71% 16s | any 0.8: 28%/58% 22s | any 1: 23%/44% nans
knuckle_brute n~106 | any 0.4: 75%/79% 10s | any 0.8: 49%/64% 16s | any 1: 32%/42% nans
scythe_arm    n~106 | any 0.4: 86%/91% 8s | any 0.8: 66%/81% 10s | any 1: 56%/73% 13s
riot_officer  n~106 | any 0.4: 84%/92% 8s | any 0.8: 68%/84% 11s | any 1: 50%/69% 15s
tiny_husk     n~106 | any 0.4: 89%/93% 7s | any 0.8: 80%/88% 8s | any 1: 75%/85% 10s
runner        n~106 | any 0.4: 92%/94% 6s | any 0.8: 79%/88% 8s | any 1: 69%/82% 9s
ball          n~106 | any 0.4: 64%/78% 12s | any 0.8: 32%/49% nans | any 1: 28%/43% nans
bride         n~106 | any 0.4: 87%/93% 7s | any 0.8: 73%/86% 10s | any 1: 61%/73% 12s
two_heads     n~106 | any 0.4: 87%/92% 8s | any 0.8: 68%/82% 10s | any 1: 57%/71% 13s
armless       n~106 | any 0.4: 90%/91% 8s | any 0.8: 75%/83% 9s | any 1: 64%/75% 11s
chef          n~106 | any 0.4: 70%/87% 11s | any 0.8: 52%/75% 15s | any 1: 43%/60% 20s
stilt_legs    n~106 | any 0.4: 87%/92% 8s | any 0.8: 76%/80% 9s | any 1: 58%/70% 11s
Flat-floor versions on the same test (.8/1): armless 32/18, runner 57/46, two heads 34/24, riot officer 33/27 (on today's stronger legs).
Power W/kg: stilt 20, runner 19, brute 18, husk 16, big head, armless, riot, scythe, bride 15, ball 14, two heads 13, chef 12, old woman 10. Hands do 4-9% of the push (husk 23, big head 18, ball 15): unsolved.
Up within 20 s on rubble: runner, brute 99%, big head 100%, ball 92%, one_leg 87%, half crawler about 75% (gentler ground).
Private page: zsh tools/private_page.sh DIR, http://localhost:4190/?zombie=runner&ground=mixed&hard=0.6&seed=3 (ground: broken, blocks, rubble, walls, mixed; &still stops collapses; &watch: autopilot).
Film: evidence/cast2/New_zombies_on_rubble.mp4. Not in the crowd page. Not committed, not merged into the main checkout.
09:54 After the freeze, live: feeble +0.18 (legs/back weaker near the floor, step 1 of 2 toward 0.3) for people5, scythe, two heads, stilt, husk, to bring the hands in; brute and ball w_clamber 6, t_tough .75. Compare with keep/cast2_* by power.py (hands share), recover.py, reach.py before swapping any pick.
10:01 Final round done, overnight check-ins switched off. Training left running on both Macs as Tom asked (non-stop). caffeinate on the MacBook ends about 14:30. To stop: kill the zfast.ppo pids (kill -CONT too on the MacBook), then the governor.
10:03 Brute and ball at tall ground: strength x1.6 and full muscle speed change nothing; foot_reach.py: they CAN place a foot 0.65 / 0.47 m up (an earlier check with a fixed knee was wrong). So skill: exploration raised live (std_min .2), w_clamber 7, w_climb 4, c_lift .4, t_tough .8. Compare with keep/cast2_* by reach.py after ~40M steps.
