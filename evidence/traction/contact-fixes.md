# Crowd contact checks

The patched grip9 snapshot passed all three live runs below. No resting body moved between settled ticks. The audit found zero illegal overlaps over 1 mm with other proxies, physical actors, the player or walls, and zero single-tick moves over 400 mm.

| Seed | Actors | Time | Mode | Largest move | Moves over 170 mm |
| --- | ---: | ---: | --- | ---: | ---: |
| 7 | 1,000 | 75 s | Two actor handoffs | 199.1 mm | 4 |
| 8 | 500 | 205 s | Packs, handoffs disabled | 333.9 mm | 15 |
| 81 | 6,000 | 75 s | Packs, handoffs disabled | 302.2 mm | 5 |

These checks measure the reduced collision shapes at 30 Hz. A few large corrections remain. The audit allows supported stacks and valid steps over bodies, and does not measure mesh intersections or rendered foot slip. See the [raw results](patch-live.json).

## Reproductions

- **Stack clearance.** In grip7 the upper body sometimes crossed a step-height threshold after the solver had allowed a walker through. The [stack fix](patch-stack-v1.diff) measures the landing before projection, holds loaded poses at the threshold, and lets a recovering actor step off a tall support before standing. Illegal pairs fell from two to zero for seed 7 at 62 s and three to zero for seed 81 at 75 s. The stack fix alone left large jumps.
- **Order of contact resolution.** In grip9 a falling body briefly occupied a neighbor's previous position, then returned to its support too late for that neighbor to recover. The [second fix](patch-owner-v1.diff) retries unresolved moves over 340 mm against the updated positions. The previous 835 mm jump on seed 7 and 756 mm jump on seed 8 disappeared. The seed 8 baseline ended at 150 s, after the jump at 104.94 s.
- **Crate edge.** In grip7 a full escape path ended clear, but a partial step landed 63 mm inside the crate. The second fix checks the actual step and preserves motion along the face. It also allows 0.02 mm of rounding within the 9 mm dismount margin.

## Run from the project root

The [focused test](../../web/tests/crowd-contact-relief.mjs) checks eight mirrored crate contacts, both actor orders, the landing height, loaded and unloaded poses, and a dismount. The two orders produced the same 67.0 mm correction. The stack held at 472.2 mm and resumed at 490.1 mm after unloading. The dismount took 33 ticks with a maximum move of 25.3 mm.

```sh
node web/tests/crowd-contact-relief.mjs
cd web
node --no-wasm-tier-up tests/crowd-live-contacts.mjs 7 75 1000 23 strict
node --no-wasm-tier-up tests/crowd-live-contacts.mjs 8 205 500 23 packs fixed strict
node --no-wasm-tier-up tests/crowd-live-contacts.mjs 81 75 6000 23 packs fixed strict
```
