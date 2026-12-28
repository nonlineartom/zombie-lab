# Contact defense in a moving crowd

The existing learned player defense gave the lowest damage on the nearby seeds. Keep the physical response and timing as they stand. The original seed-16 failure measured the outcome of one short exchange against several attackers. It did not isolate whether a parry had made contact.

## What happened

On the 16:38 UTC snapshot, actor 841 hit the player for 6 at 5.430 s. The reactive controller pressed Q at 5.480 s after forearm contact. The guard intercepted a strike at 5.525 s and pushed against the head at 5.565 s. A new mouth impact landed for 11 at 5.725 s, 25 ms after the guard expired. Subsequent hits from two actors brought damage to 42, versus 41 without defense.

In the 16:52 UTC snapshot with updated crowd contacts, the same seed produced 25 damage unguarded, 19 with reactive Q and 27 with reactive E. No mouth impact landed in any of those three trials. The interaction code and the defense weights matched across both snapshots.

## Release checks

After the changes to crowd contact, [the 16 current runs](combat-release.log) produced 158 damage with passive input, 120 with reactive parries and 109 with shoves on the same four paired starts. Both controls physically intercepted transferred attackers. The unguarded runs included damaging hand and mouth strikes and sustained grips.

The forward camera with seed 42 still transfers a walker after 6.4 s, but that walker's old grip no longer occurs. The test keeps that start and its camera-free control. It also checks a separate unattended chase with travel enabled, seed 29. Actor 746 transferred at 6.6 s, struck for five damage at 11.65 s, established a grip at 11.72 s and struck again at 12.605 s. This case was selected from a sweep for repeatable contact. The controls compare the complete history before the first transfer. [Structured trial output](../promotion/combat.json) includes both unattended pairs.

## Earlier paired regression

Run `cd web && node --no-wasm-tier-up tests/promotion-combat.mjs`. The 14 trials use 1,000 bodies, 11 articulated slots, a camera delay of two ticks and batches of three. Twelve runs use the same 8 s player motion. Q or E is issued only after a transfer, on real contact and when ready.

| Seed | No defense | Q | E |
| --- | ---: | ---: | ---: |
| 8 | 36 | 36 | 26 |
| 16 | 25 | 19 | 27 |
| 24 | 43 | 23 | 13 |
| 32 | 50 | 55 | 43 |
| Total | 154 | 133 | 109 |

Both keys must individually lower aggregate damage. Every paired trial must have an actual transfer. The test compares the first handoff and full recorded impact history before defense. A promoted actor must deliver each kind of damaging hand and mouth impact somewhere in the passive runs. Q and E must each physically intercept a promoted actor.

The separate autonomous control uses seed 42 with the forward camera for 24 s. The six-second camera-free control matches the initial hits exactly. Actor 493 entered the physical simulation at 6.4 s, hit for 8 at 18.730 s and established a grip at 18.810 s. Neither trial reported solver warnings. Seed 42 was selected to cover a real handoff and grip after seed 32 ceased to produce the latter. This is a regression fixture, so it gives no estimate of how often these contacts occur.

## Nearby seeds and candidate response

A separate sweep repeated the same 8 s walking trials for seeds 8 through 23 with four controls. For the learned control, the existing DefensePolicy could choose Q or E once a transfer had occurred. Its input still required cooldown readiness. Every run used identical player movement commands. Damage counts include all actors. Results are paired by seed, and ties include trials without an intervention.

| Control | Total damage | Less than unguarded | Equal | More |
| --- | ---: | ---: | ---: | ---: |
| Unguarded | 236 | 0 | 16 | 0 |
| Reactive Q | 200 | 3 | 13 | 0 |
| Reactive E | 204 | 3 | 12 | 1 |
| Existing learned defense | 158 | 5 | 10 | 1 |

An experimental yielding guard limited Q force to the lesser of its existing cap and 15 times the contacting limb mass times positive closing speed. The player still received the opposite force. Hit detection, damage, cooldowns, guard duration, E and policy weights were unchanged.

In an independent solo evaluation, the same 220 starts ran both force variants for each controller. The defense laboratory used 3.6 s per trial, seed 891377 + k and opponent k modulo 11, for k from 0 to 219. Reactive Q pressed on actual contact whenever ready. Its damage fell from 2,518 to 2,239 and mouth impacts from 27 to 18. Learned damage fell from 850 to 740 and mouth impacts from 13 to 8. The candidate passed the interaction, defense and defense-horde checks in isolation.

In the moving crowd, Q damage rose from 200 to 210. The entire difference came from seed 16, where the changed recoil allowed a fresh bite. Learned damage remained 158, identical on every seed. These results give insufficient evidence to change the shared physics.

The machine-readable results include source hashes, per-seed measures and contact histories in [combat-results.json](combat-results.json). The [paired panel](combat-paired-panel.patch) records the integrated test change. The [yielding guard](combat-damped-parry.patch) is an unapplied experiment.
