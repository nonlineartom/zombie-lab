# Teenager hand contact on the raised stone

The climbing view now uses the upright stone boxes and the hand contact marks already supplied by the incline solver. The wrist, middle of the hand and fingertips sense the approaching top and edges. The forearm takes 68% of the extra turn towards the stone. The original mesh has no finger bones, so each hand gains a single knuckle hinge in the view. A split of its existing skin weights lets the fingers yield against the box. Contact marks allow a loaded hand to close a small gap. The hand never moves the solver, camera, player or stone.

## Measured result

The [paired report](stone.json) compares the original floor-only skin with the stone-aware skin on the same nine-second simulations. Each observation is one supported hand at one time. The two rows at 50 Hz contain 73 such observations of the left hand. The remaining rates replay those same trajectories.

| Fixture | Sampling | Marked hands | Mean depth before | Mean depth after | Peak after | Upward-facing palm before → after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| steady | 50 Hz | 45 | 39.15 mm | 4.90 mm | 8.75 mm | 44 → 0 |
| catch | 50 Hz | 28 | 14.39 mm | 3.09 mm | 8.21 mm | 28 → 0 |
| steady | 60 Hz | 47 | 39.80 mm | 5.05 mm | 8.57 mm | 47 → 0 |
| catch | 60 Hz | 31 | 14.32 mm | 2.86 mm | 6.02 mm | 31 → 0 |

The test loads the deployed GLB in Node and applies the actual skin weights. It tracks triangles whose three vertices each had more than half their original weight on the hand bone. It shrinks the solver box against those triangles to find the deepest intersection within 0.05 mm. The report also retains independent vertex-only estimates. For interpolated observations, both adjacent packets must carry a contact mark. The test uses the downward palm direction in the outstretched bind pose, projected across the wrist-to-hand axis, to estimate which side faces the stone.

The simulated wrists can pass their soft stops. In these views the corrected wrist hinge stays within 70°, relative twist peaks at 31.32° and elbow bend stays between 0° and 127.43°. The added knuckle permits up to 35° of extension across the fingers together. The test also passes at 24, 30 and 120 Hz.

## Limits

These are angled fingertip braces. The palm normal still averages 61° from straight down on steady and 41° on catch. At 50 Hz the nearest surface to the force marker averages 17.8 mm away on steady, up from 15.8 mm, and 10.3 mm on catch, down from 17.8 mm. Hands without a measured brace can still cross the side of the stone by about 35 mm. At 50 Hz catch had 57 unmarked intersections after the change, up from 41, with lower mean and peak depth. The test measures geometry only. It gives no evidence of a stronger policy or greater physical load.

## Reproduce

From `web/` run

```sh
node --no-wasm-tier-up tests/skin-stone.mjs > ../evidence/gaze/stone.json
node --no-wasm-tier-up tests/skin.mjs hoodie_teen
```
