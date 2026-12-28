# Phase 1 acceptance protocol

[Return to the engineering handover](../HANDOVER.md)

**Pass condition.** In a live first-person browser session, the player can bump the pursuing zombie backwards, see it respond physically, move somewhere else and be pursued again. The zombie can survive repeated impacts and recover from an actual fall. A person playing with ordinary controls must be able to reproduce this.

## 1. Play it before reading the scores

Serve the production bundle with the trainer stopped. Start from a clean browser session. Record the browser, device, build and policy identifiers. Turn off debug overlays and use normal first-person controls.

1. Enter with a click. Wait for the approach. Sidestep, reverse and run around the zombie. It should keep trying to reach the player rather than the old position.
2. Stop and let it make contact. Back away. Check for a solid encounter followed by continued pursuit.
3. Back up a few metres and run into its chest. Release the movement key at contact, step clear and watch the whole recovery. Compare a gentle walk-in with a committed run.
4. Repeat from the side and then at a grazing angle. Vary the timing. Look for load transfer, foot placement and rotation that make sense for that hit.
5. Use a sufficiently firm ordinary run-in to cause a real fall. While the zombie is down, move around it. Give it room. Watch it rise and pursue the new position. Bump it again during another recovery.
6. Continue for several encounters in one session without reset. Pause and resume using Escape, tab away and return. Verify clear input state, no sudden launch and continued pursuit.

Save an uncut first-person recording including a visible knockback, a saved stumble, a fall, a rise and renewed pursuit. A debug camera provides additional evidence. It cannot replace the playable view.

## 2. Exercise controlled conditions

Drive the player through the **same movement input and bounded forces** as normal play. A test harness may set the starting scene and replay input. Once a trial begins it may not move a body by writing transforms or inject a collision response. Keep separate labels for diagnostic perturbations and genuine player encounters.

| ID | Scenario | Observe |
| --- | --- | --- |
| P1 | Stationary player at multiple distances, facing and behind the zombie | Turns and approaches from rest without drifting away or orbiting indefinitely. |
| P2 | Cross its path, circle, reverse, stop and move behind it | Reorients toward the live player. A faster player can escape. Approach resumes when reachable. |
| C1 | Stationary block and light walking contact | Pair contacts are real. No overlap through the body, launching or obligatory fall. |
| C2 | A committed frontal check while it approaches | Visible backward displacement of the zombie, measurable reaction on the player, then recovery. |
| C3 | Same initial speed, offsets to left and right, different loaded feet | Off-centre rotation and corrective responses vary with the contact. Include near misses. |
| C4 | Brief pressure against a boundary, then release | No explosive ejection or wall penetration. Once clear it can re-engage. |
| R1 | Stumble without a full fall | Regains support and advances. No cancellation of the measured impact velocity. |
| R2 | Impact-generated face-down, face-up and side falls | Rises using valid contacts, takes controlled steps and approaches again. Record rare outcomes separately. |
| R3 | Change bearing while down, bump again during a rise | Continues from the new state with the current player as target. No invulnerable transition. |
| W1 | Repeat the chase at different render rates and after a brief frame stall | Fixed physics and policy timing, no sustained slow motion, input lockup, hidden respawn or frame-dependent impulse. |

For development, save exact states from real impacts to drill recovery in isolation. Include velocities, previous actions, controller memory and relevant contact history. A trial started directly on the ground is useful for diagnosis. Count only live collision-to-pursuit sequences as end-to-end successes.

## 3. Measure what happened

**Pursuit.** Log current target, distance and desired direction at every decision. Use horizontal separation minus reachable body radii for closing distance. Also measure the zombie's own forward progress projected toward the target. A player walking towards it can otherwise create a false success.

**Knockback.** Use the horizontal direction from player to zombie at first contact, fixed for the event. Compare the zombie's pre-impact and post-impact centre-of-mass velocity and displacement along this direction. For a committed frontal check, look for a real reversal and perceptible travel away after contact. Quantify the effect against a matched control with the player-zombie pair disabled or narrowly missing. A difference from the control alone is insufficient if the zombie never visibly moves back.

Measure pair impulses by integrating the solver's contact forces over physics steps, resolving the correct contact frame and sign for each body. See [MuJoCo's function reference](https://mujoco.readthedocs.io/en/stable/APIreference/APIfunctions.html) under `mj_contactForce`. If a binding lacks the force query, add a suitable sensor or instrumented build and document what can be measured. Log ground forces and motor or player drive separately. Grounded bodies exchange momentum with the floor, so the two bodies' combined horizontal momentum need not be conserved.

**Recovery.** Record impact onset, end of pressure, first stable support and renewed approach. Start the recovery timer when external pressure ends and the zombie has space. Separate blocked cases from genuine failures. Calibrate a supported posture using the actual learned gait, pelvis height, orientation, foot load and angular speed. Require sustained control and subsequent purposeful movement toward the now reachable player. A momentary upright frame or pointing the head at the player is insufficient.

**Integrity checks.** Run a motors-disabled passive collision and a near miss. The passive body should still receive the impact but cannot actively stand back up. Log every reset, non-motor force, target, policy change, motor saturation and root write. Investigate any solver auto-reset or discontinuity. Review for hovering, tunnelling, skating, implausible acceleration, identical timed recoveries, stretched skin and abrupt pose changes. Hidden assistance or scripted motion invalidates a pass.

## 4. Choose repeatable engineering targets

The numbers below are starting targets for calibration, not measured results or commitments from Tom. Adjust to observed body scale, speed and target hardware. Record the reasons, freeze the chosen criteria before evaluating held-out cases, and retain failures.

- Try at least 20 held-out trials per main condition, varying initial bearing, speed, left/right footing, offset and surface friction. Include both training seeds and separate evaluation seeds in the run manifest. Report raw counts and outcomes by condition.
- An example pursuit target is 18 of 20 unobstructed approaches from 6 m reaching contact within 12 seconds against a stationary player. Check that this is consistent with the chosen shamble speed.
- An example recovery target is 18 of 20 moderate checks followed by controlled pursuit within 4 seconds of release. For genuine falls, try 16 of 20 within 12 seconds. With the player clear and stationary, count renewed approach when the zombie advances 1 m under its own power or reaches contact sooner. Report falls, saves, failed rises and timeouts separately.
- Profile at 30 and 60 rendered frames per second and a higher refresh rate where available. Measure simulated seconds per wall second excluding pauses, frame-time percentiles, inference cost, solver cost, missed steps and memory over repeated encounters. Start with desktop play at real-time speed. Record the hardware and any compromise.

## Evidence to deliver

- Launch instructions tested from a clean checkout, browser controls, actual served build, dependency locks, asset provenance and the control bundle including its version manifest.
- Reproducible training, evaluation, export and replay commands. State whether the visual model is Tom's or a stand-in.
- Uncut first-person capture and a matching time-synchronised trace for at least one saved stumble, full fall and repeated collision. Include a failed example and diagnosis if failures remain.
- A compact results table with conditions, attempts, successful recoveries, median and 95th percentile recovery times, timeouts, frame cost and known limitations. Explain the denominator for recovery timing. Never silently drop failures.
- A clear verdict for pursuit, physical knockback, recovery, zombie character and browser playability. If any core behaviour fails, identify the next experiment and continue the lab work.
