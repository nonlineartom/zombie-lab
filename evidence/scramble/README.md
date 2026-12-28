# A 60 cm physical ascent

The deployed grip60.json trial puts one live stalker on level ground behind three other articulated zombies. The other three settle under gravity for 1.6 seconds and stay movable, with motors disabled. Two passive hands brush by 2.31 mm during staging. The live walker starts clear. Its first two footholds carry load through the third body.

The standard locomotion policy and Footing run first. A learned, mirrored 24-input, 5-output correction sees local capsule heights, load and its own pose, velocity and current actions. Its extra learned input threshold selects already elevated support. It corrects hip, knee, ankle and spine commands before the normal actuator limits. There are no time, waypoint, pose or seed inputs to the residual. The parameter search used one particular approach. The seed controls the trial, not the residual.

## Reproduction

From web, use liveScene(cfg) from training/scramble-live.mjs with the parsed ../evidence/scramble/grip60.json for the camera. step60.json is the previous head-contact trial. The live browser uses public/scramble.json with the same 121 grip60 coefficients.

Run `node training/scramble-audit.mjs` from web to rebuild verified.json. The 200 Hz audit checks the actual vertical foot loads, full upright posture and hips within the deck footprint. The 9 second run yielded 4.795 s loaded upright on top, including 2.67 s with both feet supported. The right hand hit the target at 5.88 s with 145.4 N. Two bodies sustained foot loads above 10% body weight for 0.86 and 0.96 s. The posture test dipped briefly at 2.88 s as the local ground rose. The head never went low. There were no applied external forces, powered passive motors, torque-cap violations or warnings. The identical approach without the extra controller and the identical controller without the bodies both yielded zero seconds upright on the deck. Both controls still made glancing player contact.

## Transfer limits

These are specialist results. See transfer.json and training/scramble-transfer.mjs for the paired trials, each 7.5 s. The baseline labelled raw here keeps Footing enabled. Every perturbation simultaneously varies starting X and Y, yaw, speed multiplier, player Y and seed. Success requires support on at least two bodies, at least 25 upright loaded deck samples at 50 Hz, a player hit and upright finish.

| Start and player Y variation | Yaw variation | Speed multiplier variation | Footing | step60 | grip60 |
|---|---|---|---|---|---|
| ±0.2 mm | ±0.01° | ±0.0002 | 0/32 | 1/32 | 1/32 |
| ±2 mm | ±0.1° | ±0.002 | 0/32 | 0/32 | 0/32 |
| ±2 cm | ±1° | ±0.02 | 0/32 | 0/32 | 0/32 |
| ±5 cm | ±2.5° | ±0.05 | 0/32 | 0/32 | 0/32 |

The gate depends on first achieving a relatively high foothold. Most new starts never get that far. A separate earlier experiment, bank1-check.json, evaluated 80 new approaches to a frozen 18-body pile. With base/best.json, 22 reached at least two bodies, versus 1 without a residual. None completed that pile. Those 120 parameters are separate from the live 121-parameter specialists.
