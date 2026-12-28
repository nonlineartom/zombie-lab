# Foot clearance in the late chase

[StepOver](../../web/src/stepOver.ts) skips a height lookup only when a foot cannot reach the corresponding surface. Three checks reduce work.

* Mark the 2.5 m cells near a fallen body. Outside that area a walker with no pending step can skip the contact search. A walker already releasing its plant still finishes the movement.
* Bound each fallen skin using the occupied pixels in both adjacent pose samples. Include the full possible walk displacement, every tested alternative foothold and the current ankle offset when checking reach.
* Check the shoe again at each proposed foothold. The maximum offset of a patch centre plus its corner radius comes from the measured heel, middle and toe patches through the gait. A 2 mm allowance covers float conversion. The margin for landing or prediction is added separately.

Active landing sweeps and articulated bodies retain the full geometry query. The underlying height samples, balance conditions and contact solver are unchanged.

## Paired live trials

Two independent simulations ran side by side using the same initial conditions and autopilot. The comparison alternated which world ran first. All 3,780 crowd updates at 30 Hz matched byte for byte on the assigned support IDs, heights, loads, left and right foot offsets, hip lift, world plant coordinates, slip, knockdown timing, support occupancy, gait phase, position and velocity. The player followed the same route.

The timings below are local Node measurements of foot placement alone. Each whole-trial figure excludes the first two seconds of timing. The comparisons of simulation state include those two seconds.

| Sample | Updates | Mean before | Mean after | 95th percentile before | 95th percentile after |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6,000 seed 7, 2–78 s | 2,280 | 0.971 ms | 0.553 ms | 1.853 ms | 1.089 ms |
| 6,000 seed 7, 75–78 s | 90 | 1.684 ms | 0.964 ms | 2.204 ms | 1.331 ms |
| 1,000 seed 19, 2–24 s | 660 | 0.164 ms | 0.118 ms | 0.424 ms | 0.310 ms |
| 1,000 seed 81, 2–24 s | 660 | 0.115 ms | 0.090 ms | 0.254 ms | 0.206 ms |

Seed 7 recorded 164 falls. The simulation assigned a reduced support 103,379 times, an articulated support 1,056 times and a layered base 5,623 times over the full 78 seconds. These count occupied slots on successive ticks. A crossing can span many ticks.

## Repeatable geometry checks

From `web`, run `node --no-wasm-tier-up tests/stepover-culling.mjs` and `node --no-wasm-tier-up tests/crowd-stepover.mjs`. The first check forces every possible mesh query in a reference solver. It sweeps the ten walking rigs across every sampled fall direction with varied offsets, phases and heights. The bounded solver issued 615,039 of the 795,641 queries, matching all 50,183 active lift samples. The second covers real step contacts, multi-body support, landing, recovery and physical geometry.
