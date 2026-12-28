# Specialist handoffs

[Open the 1,000-body lab](http://localhost:4173/horde.html?crowd=1000&near=11&view=eyes&handoff&forward&travel&fight&attention&footing&defend&specialists&seed=7). The optional third argument in [Promotion](../../../web/src/promotion.ts), `new Promotion(horde, bank, true)`, allows four additional rigs to exchange off-screen identities in the flat district. Standard behavior leaves the five specialist bodies in their initial physics slots.

- The one-armed walker, mutant, giant and crawler use the same-rig restriction as the original six. Each exchange preserves both individual IDs. A fresh physics entrant gets the original neural controller for at least 20 decisions (0.4 s). Whether a given rig also has a compact network after this period is independent of handoff eligibility.
- A candidate must face the player within about 31° and move at 67–130% of its own measured stride speed. The current and previous camera frusta must clear both participants by at least 1.8 m. Subject lock, combat, support, recovery, nearby disks and the separate MuJoCo placement check can all veto an exchange. The goal is a gain of at least 2.1 m towards the player. A missing opportunity simply leaves the physical walker in place.
- Crawler posture uses the belly orientation test, since its pelvis points down even while moving normally. Its outgoing heading uses the horizontal projection of its local Z axis to avoid an unstable yaw near 90° pitch. The larger disk radii for the giant and crawler also apply when checking space around a departing physical body.
- The stalker keeps its original slot. Its sampled gait included 3 of 29 phases that started outside its posture threshold, and some other phases lost balance within a second. The original live stalker can still pursue and climb.

## Restart audit

The [stride sweep](strides.json) used every saved phase of every specialist at three speeds and three heading offsets, then ran each original controller and full physics for 1.2 s. These are deliberately controlled starts on open ground. A pass requires the normal posture for every observation and net progress towards the player.

| Rig | Stable trials | Largest first 20 ms displacement |
| --- | ---: | ---: |
| Crawler | 135 / 135 | 0.68 cm |
| One arm | 81 / 81 | 3.08 cm |
| Mutant | 81 / 81 | 2.23 cm |
| Giant | 108 / 108 | 1.64 cm |
| Stalker, excluded | 171 / 261 | 5.20 cm |

In a separate 22-body bench, [49 controls](guards.json) exercised acceptance and rejection. Each enabled rig could make an ideal exchange and stay balanced through a further 50 live decisions. Disabling specialist handoffs, occupying either end, following a subject, a combat lock, excessive or inadequate speed, bad heading, loss of posture, suspension or deep floor overlap all blocked the commit. Rejections preserved positions, velocities and IDs.

## Pilot trials

[Paired gameplay runs](summary.json) used 20 s from each standard spawn. Every run had learned steering, contact, auto defense, head control, footing, scheduled touch readouts and a moving 16:9 forward eye camera. The camera packet is two simulation ticks old and updated every three ticks. The test separately checks the current frustum for visibility. All motion uses the existing autopilot, with no chase or collision actions supplied by the test.

The two columns in each comparison hold the same compact networks while toggling only which rigs can exchange identities. The first three rows use compact copies for the six shared rigs plus the mutant, giant and crawler. The remaining rows use just the original six compact copies. This isolates the effect of changing slot eligibility from changing motor decisions. The lab's `specialists` option normally enables both changes together.

| 1,000 bodies | Matched starts | Total exchanges, before → after | New specialist exchanges | Mean physical specialists within 6 m, before → after |
| --- | ---: | ---: | ---: | ---: |
| 11 slots, nine compact rigs | 8 | 7 → 9 | 3 | 4.40 → 4.59 |
| 17 slots, nine compact rigs | 4 | 8 → 9 | 1 | 4.34 → 4.37 |
| 23 slots, nine compact rigs | 4 | 13 → 15 | 2 | 3.76 → 3.85 |
| 11 slots, six compact rigs | 8 | 5 → 6 | 1 | 4.41 → 4.50 |
| 17 slots, six compact rigs | 4 | 7 → 11 | 3 | 4.36 → 4.56 |
| 23 slots, six compact rigs | 4 | 12 → 17 | 5 | 3.55 → 3.82 |

All 15 new specialist entrants stayed balanced for the following 50 decisions. This included giants, mutants and crawlers. The one-armed walker passed the restart and exchange controls but had no opportunity in the paired games. The largest first-step horizontal movement of a specialist entrant was 1.46 cm. The player and all other slots retained bit-exact position and velocity values across the commit. Every exchange was off screen in these trials. Neither solver produced a warning.

At 6,000 bodies, the 16 paired starts produced no specialist exchanges. The 11-slot runs kept all original individuals, with an average 10.32–10.82 of them already inside 6 m. The 23-slot runs transferred a total of 13 standard walkers per condition. A crowded approach often has no safe off-camera space. Proxies without a slot stay lightweight, with no attacks or physical contact.

Greater specialist presence does not guarantee more physical bodies within 6 m overall. A new pursuer changes autopilot choices. With 23 slots and nine compact rigs, the mean count in that radius fell from 18.44 to 18.30. The fixed budget, camera orientation, disk clearance and active-contact guards limit coverage. These short tests support keeping the feature optional.

At [seed 7 with 11 slots and nine compact rigs](game-11-1000-20-7-on-compact.json), giant #406 was 2.78 m away when it took the slot from giant #10 at 7.81 m. The first physical step moved 6.6 mm. At [seed 42 with six compact rigs](game-11-1000-20-42-on.json), giant #989 took a slot at 5.00 s and subsequently encountered the player's two shoves and a parry. Frame cadence and camera aspect affect eligibility, so a live browser may select different exchanges.

## Reproduction

From `web/` run the commands below. Each paired game uses one process for the disabled and enabled cases. The last command aggregates the saved 20 s runs, for a total of 48 pairs and 145 exchanges. Timing fields include disk steering, camera checks and instrumentation and exclude rendering. Use the main browser benchmark for frame rate.

```sh
node --no-wasm-tier-up tests/promotion-specialists.mjs strides
node --no-wasm-tier-up tests/promotion-specialists.mjs guards
for models in family compact
do
  node --no-wasm-tier-up tests/promotion-specialists.mjs game 11 1000 20 7,27,1,10,9,35,42,48 all "$models"
  node --no-wasm-tier-up tests/promotion-specialists.mjs game 17 1000 20 7,27,1,10 all "$models"
  node --no-wasm-tier-up tests/promotion-specialists.mjs game 23 1000 20 7,27,1,10 all "$models"
  node --no-wasm-tier-up tests/promotion-specialists.mjs game 11 6000 20 7,27,1,10 all "$models"
  node --no-wasm-tier-up tests/promotion-specialists.mjs game 23 6000 20 7,27,1,10 all "$models"
done
node --no-wasm-tier-up tests/promotion-specialists.mjs report
```

An additional 500-body smoke run used seven seeds and 17 slots with the six compact rigs. It has no paired control and is excluded from the table and aggregate report.

```sh
node --no-wasm-tier-up tests/promotion-specialists.mjs game 17 500 28 2,3,4,5,6,8,9 on
```
