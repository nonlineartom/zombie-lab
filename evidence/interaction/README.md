# Close contact experiment

The horde's optional interaction mode uses the eleven fitted bodies and their existing controllers. An additional 81 coefficients shared across the cast modify shoulder, elbow, neck, trunk and hip requests and the desired speed. The observation uses range, closing velocity, hand proximity, grip state, direction, individual temperament and fitted arm strength. It gets no attack timeline, target pose, route or clock.

## What learned

`web/training/interaction-search.mjs` ran 32 generations of 18 candidates with 11 paired trials per generation, 6,336 simulated encounters. Cross-entropy search rewards physical impact, getting the face near the player, pulling closer under load, a fast approach and staying upright. It penalises falls and excessive power. The deployed coefficients in `web/src/interaction.ts` are the final population centre in `v1/latest.json`. The run's settings, generation winners, random starts and rates are in `v1/`. The contact accounting and player defensive mechanics were refined after this training. A new search uses the revised mechanics.

A separate held-out comparison in `plain-v1.jsonl` and `learned-v1.jsonl` uses 24 matched initial conditions per rig, 264 pairs. The player is mobile and undefended. Mean peak radial approach speed within 1.45 metres rose from 0.94 to 1.06 m/s. Trials with a damaging impact and a rise over 0.35 m/s to above 1.1 m/s went from 45 to 89. This is a speed-based proxy for lunges. Hand impacts went from 386 to 451, lower-face impacts from 19 to 32. 167 trained trials had a confirmed grip. The comparison disables the residual and with it grip intent in the control, so grip count is a capability check. The mean of peak mechanical power went from 14.62 to 14.93 W/kg. One trained trial ended down.

The same pattern held over 154 matched approaches starting farther away in `far-base.jsonl` and `far-learned.jsonl`. Their peak approach speeds were 0.91 and 1.06 m/s, respectively. All of these are short simulated tests with deliberately varied starts.

## What the game supplies

- Hands latch only after a solver contact, a positive learned grip request and sufficient pressure. A compliant, strength-limited, equal and opposite grip force resists slip. The HUD counts a grip only after 60 ms of sustained contact transferring more than 0.24 N·s. Contact loss, excessive load, motion over 5.8 cm, timeout, a knockout or defense release it. No finger model or welded joints.
- A damaging hit needs a new physical contact, closing velocity over 0.28 m/s and at least 0.055 N·s of normal impulse. The mouth is a frontal lower patch on the fitted head sphere. A resting palm, torso or back of the skull cannot deal repeated damage. A zero health counter leaves the lab running.
- Q parries for 220 ms. E shoves for 240 ms. Each press can defend against one attacker. A shove must begin with real solver contact. A compliant pad then approximates the player's two palms pressing on that attacker's chest capsule, with 72 cm maximum reach, 650 N cap, and equal and opposite recoil. It can miss the chest of a prone target. A giant barely moves.
- `push-3.jsonl` contains 73 measured contacts from 77 paired attempts. E increased separation along the attack axis by 20.5 cm on average 0.35 seconds after contact, including recoil. `push-1` and `push-2` were weaker experimental variants.
- `yard-1.jsonl` and `yard-hands.jsonl` cover all eleven at once for eight 16-second seeds. A reactive test driver sending Q/E on proximity and contact reduced cumulative damage from 184 to 97. It made 14 parries and 11 shoves. This driver is only for testing. The lab accepts the user's own commands.

## Run again

From `web/` on Node 26. The optional `--no-wasm-tier-up` avoids an intermittent local V8 WASM crash during multi-worker trials.

```sh
node --no-wasm-tier-up tests/interaction.mjs
JOBS=2 node --no-wasm-tier-up training/interaction-test.mjs 24 -
JOBS=2 node --no-wasm-tier-up training/interaction-test.mjs 24
node training/interaction-shove.mjs
node training/interaction-yard.mjs 7,8,27,81,6,1,12,50 16
node training/interaction-yard.mjs 7,8,27,81,6,1,12,50 16 '' both
node training/interaction-summary.mjs ../evidence/interaction/{plain-v1,learned-v1,yard-1,yard-hands}.jsonl
JOBS=4 node --no-wasm-tier-up training/interaction-search.mjs new-experiment
```

The `yard` runs include solver warning, finite state and force leakage checks. Chaos at contact makes long-run trajectories sensitive to engine and rig changes. Figures here describe the archived measurements.
