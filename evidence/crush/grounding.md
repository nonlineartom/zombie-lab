# Grounding the crowd on fallen bodies

The 1,000-actor test uses 23 articulated physics slots and 977 moving proxies. The near actors run their policies and exchange contact forces in MuJoCo. The distant actors steer individually and use shared examples of joint motion. A distant crossing shows where a foot was placed visually. Only a solver contact measurement establishes a physical load.

## From contact to pose

* `sample-walks.mjs` records 100 frames at 10 Hz from each deployed controller. `promotionWalk.ts` aligns the selected stride with travel and registers it to the collision disk. The renderer, foot sampling and handoff to physics use the same registration.
* `sample-knocks.mjs` pushes each walking rig in the chest in offline simulations. It retains four successful falls and recoveries per biped, with 41 poses each. The crawler already lies prone. Live contact pressure and closing speed determine whether and where a proxy falls. `knockdowns.ts` can delay recovery while another actor occupies the body. The four sampled directions limit variation.
* `SkinTread` interpolates nine height maps per direction measured from the rendered body. The 360 maps use 36 mm cells and 5 mm height increments, expanding to 3,317,760 bytes. Moving collision samples supplement the first moments of impact. For physical bodies the walker queries current geometry.
* `StepOver` checks the heel, midfoot and toe against nearby surfaces now and up to 143 ms ahead. A landing proxy can trigger toe clearance up to 133 ms before impact. The foot can plant only on eligible support. When a limb is too high, the walker checks up to 36 nearby footholds. Stance holds the shoe near its world position until toe-off or loss of reach. Correction stays within 152 mm horizontally and clears with lift.
* `stepIK.ts` solves the hip, knee and ankle using the measured leg lengths and foot orientation. `massRenderer.ts` uses shared vertex samples for ordinary walking, shared bone transforms for falls and individual bone updates for visible stepping actors. The renderer uses the same poses for shadows.

## Rendered step-overs at 60 Hz

When a shove or turn pulls a shoe off its anchor, `StepOver` now raises that shoe if the other one is within 45 mm of its estimated support. World slip from 0.12 to 0.57 m/s increases clearance up to 55 mm. A narrower sole check reduces the lift if support looks uncertain. The controller limits the speed of the lift and leaves horizontal anchors, recovery checks and requested hip height unchanged.

The [paired audit](grounding-60.json) used 30 seconds each of seeds 7, 19 and 81 with travel, auto-defence, specialist policies and physical treads. It collected 24,267 pair frames, including 200 ms before each crossing and 300 ms after. A shadow controller switched off the extra lift on the same trajectory. The test ran 30 Hz crowd packets through the production `CrowdBlend` sampler at 60 Hz. It excluded 78 held samples. WebGL measured the most detailed shoe and body meshes after the simulation, isolating each pair.

| Horizontal shoe drift at interpolated frames | Previous mean / p95 | With transfer mean / p95 |
| --- | ---: | ---: |
| All eligible observations | 4.42 / 16.45 mm | 3.00 / 15.15 mm |
| Both observations marked planted | 1.95 / 6.68 mm | 1.78 / 5.40 mm |
| Crowd compression over 5 mm | 7.39 / 18.26 mm | 5.17 / 17.06 mm |
| Leaving the body | 6.47 / 17.04 mm | 3.12 / 15.35 mm |

Drift measures consecutive 60 Hz shoe centres in nominal stance within 50 mm of the surface, with under 5 mm change in sole height. Eligibility changed from 3,616 to 2,964 measurements. Actual interpolated shoe positions differed from the straight line between rendered endpoints by 0.82 / 1.99 mm horizontally and 0.34 / 1.00 mm vertically (mean / p95).

For a second test, each shoe had to stay within 40 mm of the same visible body for at least 100 ms, regardless of the controller's planted flag. The greatest distance between any two shoe positions in that interval exceeded 100 mm in **64 episodes, down from 131**. Slides exceeding 200 mm fell from 69 to 23. The longest remaining slide spanned 497 mm. Widening the contact band to 60 mm gave 164 versus 221 episodes over 100 mm.

Some improvement comes from lifting a sliding shoe. Mean stance gap rose from 25.7 to 32.9 mm. Both shoes cleared the measured support and ground by over 75 mm in 975 of 19,306 active samples (5.05%, previously 4.85%). Nearby supports are omitted. During active crossings, projected overlap over 25 mm fell from 32 to 29 feet at interpolated frames. Five arm overlaps over 25 mm remained on approach. Projected intervals can overstate penetration through layered limbs.

Three separate 36-second strict runs found no progressive horizontal drift of grounded bodies or upright clearance failures over 1 mm in 3,240 crowd ticks. See the [contact model](contact-model.md) for occupancy rules.

## Earlier anchoring comparison at 30 Hz

On 28 December 2026, seed 7 ran for 30 simulated seconds with travel, auto-defence, specialist policies, handoff, physical treads and the 0.645 m giant radius. The run yielded 2,195 proxy pair observations at 30 Hz. Many describe successive frames of one crossing. Separate copies of `StepOver` ran on the same crowd positions and phases. A duplicate of the production controller matched its left and right lift requests in every observation.

| Foot placement | Overlapping feet | Stance gap median / p95 | Drift samples | Drift median / p95 per tick | Projected penetration over 25 / 50 mm |
| --- | ---: | ---: | ---: | ---: | ---: |
| Vertical correction only | 1,791 | 19 / 84 mm | 736 | 8.13 / 38.37 mm | 8 / 3 |
| Foothold search without anchoring | 1,787 | 19 / 84 mm | 736 | 8.13 / 38.37 mm | 6 / 3 |
| Search with anchoring | 1,723 | 19 / 75 mm | 698 | 1.85 / 31.47 mm | 2 / 2 |

Anchoring reduced median drift by 77%. The largest remaining one-tick drift was 81 mm. The two deepest projected overlaps were 75 mm at 24.90 s and 90 mm at 27.00 s. In 3,636 leg solves the test found no detached joints or knees more than 3 mm behind the hip–ankle line. Peak knee flexion was 146.9°. The rendered sole tracked its requested height to within −4 to +13 mm for the central 90% of 4,390 samples.

The WebGL test reads the most detailed weighted meshes from above and below. Each half of the depth target covers 2.2 m in 192 pixels. Stance gap is the minimum sole height minus the corresponding upper body surface during a nominal stance below 23 mm. Penetration uses both ends of the projected depth intervals, which can overestimate solid overlap through multiple layers. Only footprints overlapping more than 12 pixels with a body surface above 60 mm qualify. Horizontal drift uses the weighted lower shoe centre across adjacent observations less than 50 ms apart, with stance gap within 50 mm and sole height change below 10 mm. Foot movement changes which samples qualify. These results exclude the walker's upper body and physical contacts. See [planar clearance](pair-clearance.md) for the separate disk tests.

## Rebuilding the samples

From `web/` with dependencies installed, Node 26 and local Chrome with WebGL 2, run the following in order. The browser tests use a temporary profile. Set `CHROME` to override the macOS executable path.

```sh
npm run sync
node scripts/sample-walks.mjs
node scripts/sample-soles.mjs
node tests/promotion-bank.mjs public/promotion.bin
node scripts/sample-knocks.mjs bake
node scripts/sample-ground.mjs
node tests/crowd-skin.mjs bake
node tests/crowd-skin.mjs shoes
```

The walk bank (445,216 bytes), knockdown bank (679,676 bytes) and `knockShapes.ts` reproduced byte for byte. If a new policy fails a selected recovery, `node scripts/sample-knocks.mjs sweep 0 64 /tmp/office-knocks` tests 64 perturbations per direction for rig 0. Inspect `attempt` and `aligned` in the resulting JSON and update the selected indices in forward, left, right, backward order.

**Rerun the shoes command after any walk registration change.** The three patches per sole are stored relative to the movement disk. Using the previous registration with the new offsets gave 163 projected overlaps over 25 mm in 1,896 samples. Refresh both WebGL tables after changing mesh geometry, weights, pose sampling or the detailed mesh budget.

## Checking a build

```sh
./node_modules/.bin/tsc --noEmit
node tests/crowd-stepover.mjs
node --no-wasm-tier-up tests/crowd-crossings.mjs 7 30 1000 23
SKIN_REPORT=/tmp/feet.json node --no-wasm-tier-up tests/crowd-skin.mjs 7 30
```

The first movement test uses controlled obstacles. The two live tests use ordinary autopilot runs. The last command measures the production row and saves per-foot observations. To repeat the paired comparison, update shadow controllers after each new flow tick in `tests/crowd-skin-traces.mjs`. For both controls replace the two `FootPlant.move` calls with zeroing the respective XY offsets. For vertical correction only, also skip the `now > bound` search. Preserve the live simulation and copy only the seven step fields into each shadow walker's trace. Pass each saved `{templates, frames}` file through `SKIN_TRACE` to the WebGL test. Exact counts depend on the solver and cast revision.

To repeat the 60 Hz audit with the current build, run both controllers and the contact test for each seed. The third argument enables display interpolation. Each report includes the per-seed measurements under `display`.

```sh
for seed in 7 19 81; do
  SKIN_CONTROL=1 node --no-wasm-tier-up tests/crowd-skin.mjs "$seed" 30 60
  SKIN_CAPTURE="/tmp/pairs-$seed.json.gz" node --no-wasm-tier-up tests/crowd-skin.mjs "$seed" 30 60
  node --no-wasm-tier-up tests/crowd-live-contacts.mjs "$seed" 36 1000 23 strict
done
```

Two diagnostic sheets show the same seed 7 crossings with neighbouring actors hidden after simulation. Each shot specifies the walker, supporting actor, start time, frame interval, view angle in degrees, foot (0 left or 1 right), distance and camera height in metres.

```sh
SKIN_SHOTS='[[925,510,26.18,0.211,-27,1,1.98,0.38],[311,359,25.6,0.233,230,0,1.83,0.44]]' \
SKIN_TRACE=/tmp/pairs-7.json.gz SKIN_SHEET=/tmp/shoe node --no-wasm-tier-up tests/crowd-skin.mjs
```
