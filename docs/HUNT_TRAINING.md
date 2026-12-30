# Training a pack

Everything runs locally. This series used the M6 Mac mini, Python 3.12, PyTorch on MPS for PPO, CPU PyTorch for the small predictors, Node 26 and MuJoCo 4.2.0. The player, contacts and guard in the physical experiments are the ones used by the browser. All training and evaluation routes are synthetic.

## Run a second experiment

Start at the repository root on the training host. Use a fresh checkout or worktree for exports. The exporters update TypeScript, parity fixtures and evidence files in that checkout. The commands below reuse the checked-in body models. No external model download is required.

```sh
npm --prefix web ci
npm --prefix web run sync
(cd train && uv sync --frozen && zsh zfast/build.sh && .venv/bin/python -m hunt.check_rush --exports)
mkdir -p scratch web/results
npm --prefix web run hunt:seeds -- results/initial
```

The [pursuit check](../train/hunt/check_rush.py) re-exports both saved checkpoints in a temporary directory. On the Mini it reproduced the two browser policies, including the weights, input scaling and every value in 44 simulated movement examples. Only the export date and source path are excluded from the comparison. The flat-ground checkpoint contains 48,013,440 training steps and the terrain one contains 40,016,640. Exact rollout values can depend on the physics library and processor.

The last command writes the game’s starting weights, including the district rhythm, the optional full-cast timing network, selected styles and special lunges. The accompanying `profiles.json` records the full-cast traffic settings, the ambush role mask and the body lists and gains for each style. It rejects a changed vector under an existing name. To continue an existing skill, choose an unused run directory and start from those weights. For example, these commands train the mixed hands for another 24 generations and start a fresh social optimiser.

```sh
(cd web && JOBS=4 GENS=24 SEED=793173 node training/attack-learn.mjs results/second results/initial/attack.json)
(cd web && JOBS=4 GENS=24 REPS=4 VALID=24 node training/pulse-focus.mjs results/second-pulse results/initial/pulse.json)
train/.venv/bin/python train/hunt/train.py scratch/second --init web/results/initial/steering.json --updates 400
```

For the other PyTorch models, pass `--init web/results/initial/approach.json`, `trail.json`, `search.json`, `traffic.json` or `strike.json` to the corresponding trainer with its normal dataset and a new output folder. The JavaScript searches accept an initial JSON file as their last positional argument. For a lunge it follows the body name. Use `resume` instead to restore the saved evolutionary optimiser, generation and settings after interruption. Retain the same `STYLE` for a style run. The social trainer uses `--resume`.

A PPO run takes an actor, the critic and their normalisation statistics. To start another course with the saved flat-floor actor, run the following in `train/`. The script starts a new schedule with fresh optimiser state. Use the matching family of bodies.

```sh
RUN=second_rush INIT=runs/keep/hunt_rush_48M.pt THREADS=4 zsh hunt/rush.zsh
```

For an interrupted PPO run, use the original `zfast.ppo` command with its original run name, parameters, device and `--resume`. Keep the old directory for this case. A model trained on a different GPU backend or with different native library versions can follow a different path. Validate the exported policy on the paired tasks before adopting it.

## How the models fit together

| Decision | Source | Frequency and limits |
| --- | --- | --- |
| Ambush roles | [Formation network](../web/src/formationNet.ts) | Optional at spawn. Predict outcomes of all 24 assignments and sample one, with a fixed probability floor and ceiling. |
| Effort, turn and call | [Shared recurrent graph](../web/src/huntNet.ts) | 5 Hz in the physical pool. Local neighbour messages and a private state for each zombie. |
| District surges | [Local rhythm](../web/src/packPulse.ts) | Optional for distant walkers. Nearby walkers exchange timing signals within three metres. |
| Full-cast Surges | [Strength](../web/src/surgeGate.ts), [pace selector](../web/src/windowNet.ts) and [timing](../web/src/rushWindow.ts) | Optional. Consider a pace for two seconds at a time. Recheck visibility, distance, balance and contact every 200 ms. |
| Response to a call at distance | [Rally](../web/src/rally.ts) | Updates following the reduced crowd's observations. Compare the same seeds with reception muted. |
| Risk and short lead | [Approach](../web/src/approach.ts) | Observed pose, motion, clearance and nearby occupancy. Separate risk and displacement heads. |
| Longer interception | [Trail](../web/src/trail.ts) and [branch predictor](../web/src/escapeNet.ts) | Clever pursuers remember visible motion. Breaking line of sight clears history. |
| Pace and clearance | [Stride](../web/src/stride.ts) and [group turns](../web/src/pincer.ts) | Individual speed limits, route clearance and fall recovery stay active. Group turns need nearby activity. |
| Searching behind cover | [Sightings and map](../web/src/search.ts) | Optional. Each pursuer estimates the next location after losing sight. Direct sightings reset the estimate. |
| Crossing traffic | [Traffic](../web/src/packTraffic.ts) | Only in the 26-body yard. Four neighbouring poses inform the next 0.8 seconds of movement. |
| Gait | [Rush](../web/src/rush.ts) | At 50 Hz, blend only on matching fast bodies with a clear approach. The normal policy takes over near contact. |
| Attack choice | [Strike forecast](../web/src/strike.ts) | Once per approach inside 1.86 m. A role-specific utility scores four possible controllers. |
| Hands and posture | [Mirrored hand network](../web/src/attackNet.ts) and [lunge](../web/src/lunge.ts) | 50 Hz. Residuals act through the rig's joints. Grabs, bites, parries, cooldowns and damage come from [Interaction](../web/src/interaction.ts). |

All mixed runs use a separate hash stream for the personality draw. Roles and the physics seed can vary independently. The balanced draw deals one of each role in every full set of four. Wild packs use four widely separated starting points in the yard and the existing birth patches for the distant district walkers. These are initial assignments. The policies still decide movement and attacks using observations at runtime.

## Training from the original lab

The commands in this section start at the repository root. Commands in parentheses run in a subshell. Set `JOBS` to limit the Node pool independently of the PPO physics threads. The outputs under `scratch/`, `web/results/` and `train/runs/` are machine-local. Choose fresh paths before repeating a search. For **evaluation only**, skip to the end and use the checked-in models.

### Steering, risk and calls

The social policy learns in a differentiable arena with ten agents. The next stage records 480 actual 16-second, eleven-body chases. The split by chase is 320 for fitting, 80 for validation and 80 for testing. Reflection happens inside a partition. The risk label looks one second ahead. The position heads predict residuals at 0.6 and 1.6 seconds.

```sh
train/.venv/bin/python train/hunt/train.py scratch/hunt1 --updates 2600 --batch 64 --steps 32
train/.venv/bin/python train/hunt/export.py scratch/hunt1/best.json
(cd web && node training/approach-sample.mjs results/approach1 480)
train/.venv/bin/python train/hunt/approach.py web/results/approach1 scratch/forecast1
cp scratch/forecast1/approachWeights.ts web/src/
cp scratch/forecast1/approach.json web/tests/fixtures/
cp scratch/forecast1/forecast.json evidence/hunt/
(cd web && PAIRED=0 node training/rally-learn.mjs results/rally1)
(cd web && GENS=108 node training/rally-learn.mjs results/rally2)
(cd web && node training/rally-export.mjs results/rally1 results/rally2)
```

The two rally searches separate pursuit alone from the response to hearing other zombies. The second compares enabled and silenced reception on the same district trajectories. See [the paired response report](../evidence/hunt/rally.json).

### Three hand policies and the original reflex

Each search uses matched perturbations on the same bouts. The validation bank chooses a checkpoint. Each working hand has its own recurrent state. The bite specialist starts from generation 108 of the mixed controller.

```sh
(
  cd web
  node training/attack-learn.mjs results/attack1
  OBJECTIVE=grip GENS=144 SEED=72019 node training/attack-learn.mjs results/grip1
  OBJECTIVE=bite GENS=132 SEED=76279 PAIRS=16 REPS=22 RATE=.045 SIGMA=.193 \
    node training/attack-learn.mjs results/bite1 results/attack1/step-108.json
  node training/attack-export.mjs results/attack1 mixed results/grip1 hold results/bite1 bite
  node training/strike-sample.mjs results/strikes1 results/attack1/best.json results/grip1/best.json results/bite1/best.json 31200
)
train/.venv/bin/python train/hunt/strike.py web/results/strikes1 scratch/strike1
cp scratch/strike1/strikeWeights.ts web/src/
cp scratch/strike1/strike.json web/tests/fixtures/
cp scratch/strike1/counterfactual.json evidence/hunt/
```

The router sees the first eligible pose and the motion at that instant. Every sample includes all four physical continuations. Of 31,200 proposed approaches, 30,230 reached the decision with at least 1.2 seconds left. Their four outcomes always stay together. The later duel report includes misses and escapes, even if the router never gets a decision.

### Individual bodies

[Screening](../evidence/hunt/screen.json) identified five bodies below 45% hits with the mixed hands. The armless run began before the router was ready. Its lack of hands makes the hand selection immaterial. The final paired test uses the same trained selector on both sides for all five.

```sh
(
  cd web
  node training/lunge-screen.mjs results/screen.json
  node training/lunge-learn.mjs results/jaw1 armless
  export STRIKE=../scratch/strike1/router.json
  GENS=140 node training/lunge-learn.mjs results/half1 half_crawler
  node training/lunge-learn.mjs results/ball1 ball
  node training/lunge-learn.mjs results/legless1 legless
  node training/lunge-learn.mjs results/drag1 one_leg
  node training/lunge-export.mjs ../evidence/hunt/lunges.json results/jaw1 results/half1 results/ball1 results/legless1 results/drag1
)
```

### Pursuit, stance and memory

The six-body PPO run starts from `final2_40M.pt`. The five-body course starts from the original terrain actor and keeps all 51 height channels. Both use the same 26 actuators per body. The terrain and flat actors accept 168 and 117 inputs, respectively. Each standalone export includes test observations, reference actions and rig fingerprints.

```sh
(
  cd train
  zsh hunt/rush.zsh
  .venv/bin/python -m zfast.export runs/hunt_rush/latest.pt --id hunt_rush --label 'Pack pursuit · 48M' --speed 1.82 --out ../scratch/release48
  zsh hunt/dash.zsh
)
cp scratch/release48/policy.json web/public/hunt-rush.json
```

Export the terrain candidates with a common speed request. The same 80 approaches evaluate each one. The [selection report](../evidence/hunt/dash-validation.json) records the full comparison against the normal gait. The chosen 40M actor is also a warm start for `RUN=second_dash INIT=runs/keep/hunt_dash_40M.pt zsh hunt/dash.zsh` inside `train/`.

```sh
(
  cd train
  for n in 4 12 20 28 36 40
  do
    file=$(printf 'ckpt_%05dM' "$n")
    if [ "$n" = 40 ]; then file=latest; fi
    .venv/bin/python -m zfast.export "runs/hunt_dash/$file.pt" --id hunt_dash \
      --label "Terrain pursuit · ${n}M" --speed 1.82 --out "../scratch/dash$n"
  done
)
(
  cd web
  node training/dash-bench.mjs results/dash-12.json 16 22500401 ../scratch/dash{4,12}/policy.json
  for n in 20 28 36 40
  do
    node training/dash-bench.mjs "results/dash-$n.json" 16 22500401 "../scratch/dash$n/policy.json"
  done
  node training/dash-export.mjs results/dash-{12,20,28,36,40}.json
  node training/dash-bench.mjs results/dash-test.json 64 22659931 public/hunt-dash.json
  EXTRA=1 SEED=918891 node training/rush-bench.mjs results/dash-flat.json 32 public/hunt-dash.json
)
```

The [320 new starts](../evidence/hunt/dash-test.json) use the actual yard navigator with and without gait blending, split evenly between the ramp and flat paths. The [flat-ground control](../evidence/hunt/dash-flat.json) compares direct actor outputs at several commands including a deliberately high request to the old policy. The two tests use different conditions and cutoffs.

Stride search happened while PPO was still running. The [20M gait](../evidence/hunt/stride-gait.json) is preserved for that exact reason. Replaying it uses the earlier speed request of 1.91. The release calibration uses the 48M actor with the 1.82 limit and the trained approach, escape, hand and body models. Trial seeds for calibration are separate from the final yard tests.

```sh
(cd web && RUSH=../evidence/hunt/stride-gait.json node training/stride-learn.mjs results/stride2)
(cd web && node training/trail-sample.mjs results/trail1 results/stride2/step-8.json 1536)
train/.venv/bin/python train/hunt/trail.py web/results/trail1 scratch/trail1
train/.venv/bin/python train/hunt/trail.py web/results/trail1 scratch/trailCold --no-history
cp scratch/trail1/trailWeights.ts web/src/
cp scratch/trail1/trail.json web/tests/fixtures/
cp scratch/trail1/outcomes.json evidence/hunt/trail.json
cp scratch/trailCold/outcomes.json evidence/hunt/trail-instant.json
(
  cd web
  RELEASE=1 node training/stride-select.mjs results/stride2/best.json results/strideFinal.json 80 550001
  node training/stride-export.mjs results/stride2 results/strideFinal.json
  COLD=../scratch/trailCold/trailWeights.ts node training/hunt-intercept.mjs results/intercept.json 80 16150003
)
```

The trajectory predictor has three branches. Each estimates travel at 0.8, 1.6 and 2.4 seconds. A crossing, stop or turn can change which branch is most useful. The no-history control is a separate fit. The short control uses the original approach head. The synthetic recordings include 1,152 training chases, 192 validation chases and 192 test chases.

### Pack coordination

The first search uses two four-body teams. The player follows four movement patterns with defence either active or inactive. A third formation, with a giant and mutant, joins the test only. The shared objective combines first contact, multiple attackers, pressure from different sides and balance. Reflecting the observations reverses the turn and preserves the pace. A solo attacker gets a zero residual.

The larger search keeps the original yard solver, samples grouped and dispersed starts, and includes precomputed movement commands during training. It starts with 64 policies. Whole heads and individual weights can pass from two parents into a new candidate. The neutral policy competes in every round. The five finalists get 144 fresh starts each. Selection requires at least the neutral flanking fraction with bounded changes to first hits, damage, balance and attacker count. If the neutral policy wins, leave the optional module disabled.

```sh
(
  cd web
  export STRIDE=../evidence/hunt/stride-pilot.json
  VALID=60 GENS=112 REPS=8 node training/pincer-learn.mjs results/pincer1
  node training/pincer-test.mjs results/pincer1 results/pincer.json 480 18370051
  unset STRIDE
  node training/pincer-scale.mjs results/scale1 results/pincer1/best.json
  node training/pincer-export.mjs results/pincer1 results/scale1 results/transfer.json
)
```

The [first yard transfer check](../evidence/hunt/pincer-pilot.json) explains the second search. The unconstrained four-body winner made contact more often, but did less damage once the player was in reach. It failed to improve the time spent attacking from different sides in that larger group.

The second yard search and the separate four-body transfer use the following commands. In the ambush, the final selection tested which roles should widen their approach. All sixteen combinations competed. The winner used the existing individual approaches. The unused network remains available for comparison with `flankAll`.

```sh
(
  cd web
  node training/pincer-mix.mjs results/pincer1/best.json results/scale1 results/recombined.json
  node training/pincer-release.mjs
  ARENA=ambush node training/pincer-scale.mjs results/flank4 results/pincer1/best.json
  node training/pincer-export.mjs results/pincer1 results/flank4 ../evidence/hunt/ambush-transfer.json
  ARENA=ambush node training/ambush-brake.mjs results/pincer1/best.json results/flank4 results/brake4.json
  node training/ambush-release.mjs
  ARENA=ambush node training/ambush-roles.mjs
  node training/ambush-pick.mjs
)
```

### Contact styles

The posture trainers use all 21 bodies outside the five specialist cases. The router decides the hands throughout the trial. Calibrate on four groups of related bodies using separate starts. A group must benefit on the target behaviour and the total reward, with small losses allowed on hit rate and balance. A style that fails those checks keeps its original attack.

```sh
(
  cd web
  STYLE=aggressive PAIRS=14 REPS=24 VALID=504 GENS=144 node training/style-learn.mjs results/rend1
  export PAIRS=12 REPS=21 VALID=504
  STYLE=boisterous SIGMA=.21 RATE=.17 SEED=351703 OFFSET=140000 GENS=96 node training/style-learn.mjs results/hook2
  STYLE=clever SIGMA=.245 RATE=.205 SEED=347101 OFFSET=280000 GENS=88 node training/style-learn.mjs results/dodge1
  STYLE=fast SIGMA=.21 RATE=.16 SEED=345212 OFFSET=420000 GENS=80 node training/style-learn.mjs results/quick1
  for model in rend1 hook2 dodge1 quick1
  do
    node training/style-check.mjs results/$model results/$model/calibration.json
  done
  node training/style-tune.mjs results/rend1
  TUNE=aggressive node training/style-export.mjs ../evidence/hunt/styles.json results/rend1 results/hook2 results/dodge1 results/quick1
)
```

Only the rejected aggressive groups get a further check on new starts, at strengths 0, 0.16, 0.31, 0.48, 0.65 and 0.83. The earlier boisterous pilot used 120 generations at the default search scale. The second pass above produced the released weights.

### Finding the player after a sighting

Use observations gathered when the player disappears. A local grid of solid and open space constrains a distribution of plausible locations. The control learns again from the same records with map features masked. [Search accuracy](../evidence/hunt/search.json) measures error on the same targets. In [complete chases](../evidence/hunt/sight.json), pursuit changes the paths of both sides and the opportunities to see the player again.

```sh
(cd web && node training/search-sample.mjs results/search1 720 41170201)
train/.venv/bin/python train/hunt/search.py web/results/search1 scratch/search1 --threads 3
train/.venv/bin/python train/hunt/search.py web/results/search1 scratch/searchCold --threads 3 --no-map
cp scratch/search1/searchWeights.ts web/src/
cp scratch/search1/search.json web/tests/fixtures/
cp scratch/search1/outcomes.json evidence/hunt/search.json
cp scratch/searchCold/outcomes.json evidence/hunt/search-no-map.json
(cd web && node tests/search.mjs)
```

### Moving through the full cast

The [first 26-body run](../evidence/hunt/cast-pilot.json) showed more falls as well as more hits. To diagnose this, randomise the instruction for each moving body during a long chase. Hold each choice for 0.8 seconds and score it over 1.2 seconds. Keep the following 0.4 seconds in the record so a stumble after a turn still counts. Whole chases belong to one split.

[The traffic predictor](../web/src/trafficNet.ts) uses a shared encoder on up to four visible neighbours, including fallen bodies. Sum and maximum pooling remove ordering dependence. A head estimates five outcomes for each of seven actions. The [control](../evidence/hunt/traffic-no-peers.json) is fitted separately with no neighbour messages. The [policy search](../evidence/hunt/traffic-selection.json) tests the whole population on common starts, reducing 21 profiles to nine and then four. Candidate zero applies no change even if the network proposes a different direction. The final evaluation uses new starts.

```sh
(cd web && JOBS=5 node training/traffic-sample.mjs results/traffic1 1200 51503321)
train/.venv/bin/python train/hunt/traffic.py web/results/traffic1 scratch/traffic1 --threads 4
train/.venv/bin/python train/hunt/traffic.py web/results/traffic1 scratch/solo1 --threads 4 --no-peers
(
  cd web
  node tests/traffic.mjs ../scratch/traffic1
  JOBS=7 node training/traffic-select.mjs ../scratch/traffic1 results/traffic-select.json
  node training/traffic-release.mjs
  node tests/traffic.mjs
)
```

### Reaching alongside another zombie

The paired arena uses six movement patterns with defence on and off. Of 26 bodies, 22 have both an upright gait and at least one hand. The others can lead an approach. Body pairs are disjoint across training, validation and test, even if the order is reversed. Both models observe actual physical movement. Neither reads the player's buttons.

For the timing study, repeat the approach from an identical world with delays of 0, 140, 320 and 540 ms. Keep all four outcomes together. Only the trailing attacker may delay a fresh reach. Contact, a grip or distance below 0.9 m cancels the delay. The learned timing head uses separate embeddings of the pursuer and its companion and their elementwise product. The objective includes changes between matched outcomes. A validation cost of `null` disables the model. The separate whole-encounter check still measures the zero-cost research candidate in that case and labels it exploratory.

```sh
(cd web && JOBS=4 node training/tandem-sample.mjs results/tandem1 336 91603391)
train/.venv/bin/python train/hunt/tandem.py web/results/tandem1 scratch/tandem1 --threads 3
train/.venv/bin/python train/hunt/tandem.py web/results/tandem1 scratch/tandemSolo --threads 3 --no-peers
(
  cd web
  node tests/tandem-net.mjs ../scratch/tandem1
  node training/tandem-check.mjs
  node training/tandem-release.mjs
)
```

The continuous reach experiment gives each working hand a small recurrent network. The observations include other nearby arms, a held grip and the position of the nearest wrist. Each controller modifies the same nine signals as the original reflex. All joint limits and contact tests remain active. Compare the fitted model against the original hands, the same weights with the detailed observations masked, and a new fit that only knows a companion is present.

```sh
(
  cd web
  export PAIRS=14 REPS=24 VALID=528 EVERY=10 GENS=160 JOBS=6
  node training/reach-learn.mjs results/reach1
  NO_PEERS=1 node training/reach-learn.mjs results/reach2
  node training/reach-check.mjs
  node training/reach-release.mjs
)
```

The first comparison suggested that the independently trained proximity-only policy warranted a new test. Keep the detailed controller’s rejection fixed. Use generation 130 of the proximity model without tuning on the new starts. The [confirmation test](../web/training/presence-check.mjs) holds out 44 further pairings and alternates the starting order, defence and six player routes. Its interval resamples body pairs. The original training objective is preserved. The separate overlap measure uses a strict 800 ms window and stops at 100 HP.

```sh
(cd web && JOBS=5 node training/presence-check.mjs results/presence ../evidence/hunt/presence-check.json)
```

Then check the frozen controller against normal play in all three yards. Each uses 96 fresh starts played with both defence settings. In a quarter of the starts the player follows recorded-style commands. In the eleven- and 26-body yards, half the starts use Wild groups and the rest use Mixed. Each trial compares the same cast and draw before and after enabling the candidate. The [whole-chase criteria](../web/training/contact-check.mjs) also require a pass on the independently reserved partner bank. The four-body comparison lasts ten seconds and the two larger ones last sixteen.

```sh
(cd web && JOBS=5 node training/contact-check.mjs presence results/contact-presence ../evidence/hunt/contact-presence.json)
```

### Learning a local rush

The [rhythm network](../web/src/packPulse.ts) gives each distant walker its own phase and natural pace. Neighbours within three metres exchange phase through the flock's existing visibility check. The sender's call affects the weight. Three small learned heads change the clock rate, the strength and sign of coupling and the size of the pace change. They never move bodies directly. The travel controller, collisions, physical promotions and close-range lunge take precedence.

Train two versions with identical districts and target routes. One allows phase exchange. The other keeps ordinary calls and suppresses phase inputs. Each generation tests 24 perturbed policies on four routes with shared starts. The objective uses **observed ground motion**. A surge requires a speed gain over 0.20 m/s in 0.8 seconds, speed above 0.48 m/s and advance towards the target above 0.27 m/s. A lull requires a speed drop over 0.20 m/s and speed below 0.54 m/s. A cycle is a lull followed by a surge within 2.4 seconds.

```sh
(
  cd web
  export JOBS=2 PAIRS=12 REPS=4 VALID=24 EVERY=10 GENS=120
  node training/pulse-learn.mjs results/pulse1
  NO_PEERS=1 node training/pulse-learn.mjs results/pulse2
  JOBS=3 node training/pulse-check.mjs
  node training/pulse-release.mjs
  node training/pulse-record.mjs results/pulse1 results/pulse-record.json results/pulse-check/report.json
  npm run hunt:surges -- results/pulse-record.json results/Pulse_original.html
  npm run test:hunt:surges -- results/Pulse_original.html
)
```

The independent check uses 96 fourteen-second layouts at 977 and 5,977 walkers with Mixed and Wild assignments. The other 23 places are reserved for articulated bodies and omitted from this test. The reverse and loop routes are new. Compare the trained network with the previous crowd controller, uncoupled playback of the same network, the independently fitted control, scrambled phase messages and the untrained oscillator. Scrambling preserves the local edge and call intensity but uses a phase from elsewhere.

Every 0.2 seconds, pair each walker with the nearest visible neighbour from its last scan. Count the pairs where both surge. The chance rate is the product of the source and receiver surge fractions in that same frame. Subtract it before comparing policies so that a single rush across the whole map cannot earn local coordination credit. Resample complete layouts for intervals.

The first fit selected generation 100 with messages and 120 without. The [held-out results](../evidence/hunt/pulse.json) show changes in joint surges above chance of +0.817 and +0.284 percentage points against the existing controller, at the smaller and larger scales respectively. Against scrambled senders the gains were +0.223 and +0.024 points. The 95% interval at the larger scale against scrambled senders was [+0.017, +0.031] points. The gain in complete cycles per walker at that scale was 0.068 [0.066, 0.071], below the 0.08 release criterion. The [coupled](../evidence/hunt/pulse-coupled.json) and [independent](../evidence/hunt/pulse-solo.json) weights are archived.

Each version's interactive comparison records four conditions on each of two held-out loops, entries 29 and 77. The [published replay](../evidence/hunt/Pack_rush.html) uses the second fit. The recorder checks the measurements against the original trials. Before writing the page it reconstructs the centimetre positions from compressed deltas, checks the starts and recounts the marked surges. The browser test checks both crowd sizes and switching from large to small at desktop and phone widths.

### Giving close neighbours more influence

The [second experiment](../web/training/pulse-focus.mjs) learns two additional gates. The first blends the original phase signal with one that falls off faster with distance. The second controls how strongly a walker changes pace when it lacks a clear sighting. Searching walkers still have to find the target. Local pressure still damps the speed request. There are 100 parameters in all.

Train both networks from scratch for 100 generations on crowds of 178 to 1,030. Give extra reward for measured cycles and local motion. Keep all previous test thresholds, require an increase in cycles against the first model and reserve 96 fresh layouts. The eight methods include the first fit and a control in which only the new short-range input is turned off.

```sh
(
  cd web
  export JOBS=2 PAIRS=10 REPS=4 VALID=24 EVERY=10 GENS=100
  node training/pulse-focus.mjs results/focus1
  NO_PEERS=1 node training/pulse-focus.mjs results/focus2
  JOBS=4 node training/pulse-check.mjs results/focus1 results/focus2 results/focus-check
  node training/pulse-release.mjs results/focus1 results/focus2 results/focus-check
  node training/pulse-record.mjs results/focus1 results/focus-record.json results/focus-check/report.json
  npm run hunt:surges
  npm run test:hunt:surges
)
```

The [second comparison](../evidence/hunt/focus.json) selected generation 90 for shared timing and 50 for the separately trained control. All original thresholds and the additional cycle test passed at both scales. When using real neighbours instead of scrambling, the change in joint surges above chance was +0.525 percentage points [0.488, 0.564] at 977 and +0.184 [0.173, 0.195] at 5,977. Disabling the near channel alone gave similar results. The interactive percentage conditions on the first walker surging, so its denominator differs from the joint rate used in the release test.

Run `node training/pulse-district.mjs ../evidence/hunt/focus-district.json` in `web/` to check the installed version. To test in the full worker with another set of weights, supply the selected checkpoint, for example `cd web` then `node training/pulse-district.mjs results/focus-streets.json 1000,6000 12 results/focus1/step-90.json`. The [district check](../web/training/pulse-district.mjs) also runs the same start with no rhythm, once with the camera fixed and once with a moving player, a Wild draw and transfers. It reconstructs the acceleration marks directly from six positions per walker. The first and last 0.2-second segments give speeds 0.8 seconds apart. A mark requires a gain over 0.2 m/s, a current speed above 0.48 m/s and an approach speed over 0.27 m/s. Falling or changing identities invalidates a walker's previous measurements.

### Leading with either hand

This [mirrored controller](../web/src/leadHand.ts) has six recurrent units per hand. It observes both wrists, contact recency, the role, a previous deflection and which hand is favoured. Its four outputs bias the shoulder and elbow requests, with the same joint limits as before. A hand already holding a grip keeps its ordinary motor commands. It has no direct control of speed, grip strength or hit scoring. Crawlers and bodies missing either hand are excluded.

On each start, run the same body and personality twice, first favouring the left and then the right. Record the **first hand that causes damage** in each fight. A bite is scored separately. If both trials open with the same hand, the direction advantage is zero. Left then right earns +1, the reverse earns −1, one hand hit earns ±0.5 and two misses earn zero. The score also rewards the role's own attack style, balance and damage. A second fit trains a fixed four-number bias using the same trials.

```sh
(
  cd web
  export JOBS=3 PAIRS=10 REPS=16 VALID=420 EVERY=10 GENS=140
  node training/lead-learn.mjs results/lead1
  FIXED=1 node training/lead-learn.mjs results/lead2
  JOBS=5 node training/lead-check.mjs
  node training/lead-release.mjs
)
```

Validation selects each checkpoint. A [separate comparison](../web/training/lead-check.mjs) of four motor gains on 1,008 starts picks the candidate before the test. The final 6,720 starts each run the original policy and both hand choices for both models. Every body and personality combination gets 80 test starts. Keep the direction measure separate from the simple frequency of a switch. A random disturbance can switch hands without honouring the chosen side.

The [neural candidate](../evidence/hunt/lead-neural.json) selected generation 130 at half strength. The [fixed control](../evidence/hunt/lead-fixed.json) selected generation 50 at three-quarter strength. At full strength the neural model lost 6.2 percentage points of grip probability on calibration. The [unseen individual tests](../evidence/hunt/lead.json) put the neural model's advantage in preferred versus opposite first hand 3.27 percentage points above the fixed model [1.98, 4.56]. The difference in the fraction of starts changing hand was smaller and inconclusive.

For a successful individual model, run `(cd web && JOBS=5 node training/lead-yard.mjs results/lead-yard ../evidence/hunt/lead-yard.json)`. Each of 120 layouts per arena runs with and without defence, first with the original hands, then with the assigned side, then with every preferred side reversed. Compare the mean of both choices against the original on the same layout. For the direction measure count the first damaging hand hit for each eligible body, including all the non-hitters in the denominator. Disregard attacks after health runs out. The whole-group test checks that the variation survives the transition to a moving crowd without a large cost in attack effectiveness or balance.

The [whole-pack test](../evidence/hunt/lead-yard.json) failed. The comparison worker imports the individual model directly for experiments with the 21 eligible bodies. The hunt worker does not load these weights. With each held-out layout counted once across both defence settings, the first damaging hand favoured the assigned side by 3.93 percentage points [2.88, 5.12], counting all eligible bodies. Across arenas, the share of chases with a quick second attacker fell 1.67 points and first damage came 0.108 seconds later on average. The intervals for both include zero. These changes also exceeded the permitted costs for the optional controller.

### Trying a different attack on the same approach

The [follow-up experiment](../web/src/follow.ts) offers a single change of hand technique. The trigger is a resolved parry, shove, damaging hit, released grip or an extended attempt without a result. A miss requires at least 1.26 seconds in reach, or 2.02 seconds if the zombie is still more than 1.1 m away. A working grip takes priority. The original joint smoothing, guard, cooldowns and damage tests remain in force. Crawlers and bodies without hands keep their normal actions.

For each qualifying approach from 59,136 starts, replay the exact same first attempt with all four continuations. The first contact does not count towards the following 2.04 seconds of rewards. A shared encoder reads the opening pose and the current pose. The other inputs describe recent contact, the current technique and the nearest visible packmate. The network estimates both the common outcome and how the four possible actions change it. Separate fits remove the packmate or the history. The latter can still see which technique is active.

The 154 body pairs split into 110 for fitting, 22 for selection and 22 for testing. Fit each model's margin for switching on validation only. Select one candidate there and compare it with keeping the first action, asking the original strike selector again, and the other two fits. The final test has 44 new body pairs. Both agents can now react throughout each 4.8-second fight. In the full-fight comparison a candidate with no selected margin runs at zero margin for diagnostics and cannot qualify for release.

```sh
(cd web && JOBS=5 node training/follow-sample.mjs results/follow1 384 162700191)
train/.venv/bin/python train/hunt/follow.py web/results/follow1 scratch/follow1 --threads 3
train/.venv/bin/python train/hunt/follow.py web/results/follow1 scratch/follow2 --threads 3 --no-peers
train/.venv/bin/python train/hunt/follow.py web/results/follow1 scratch/follow3 --threads 3 --no-memory
(
  cd web
  node tests/follow-net.mjs ../scratch/follow1 ../scratch/follow2 ../scratch/follow3
  JOBS=6 node training/follow-check.mjs
  node training/follow-release.mjs
)
```

Of 59,136 initial approaches, 53,268 produced a decision. This gave 38,030 fitting examples, 7,645 validation examples and 7,593 test examples. The scorer without peer input won on validation at epoch 42 with a 0.05 switching margin. The [full model](../evidence/hunt/follow-both.json), [solo scorer](../evidence/hunt/follow-solo.json) and [current-pose control](../evidence/hunt/follow-present.json) all had test intervals for individual score changes that included zero. The [frozen weights](../evidence/hunt/follow-weights.json) are available for research. Use `--no-peers --init evidence/hunt/follow-weights.json` for another fit of the selected architecture. An improvement in [complete paired fights](../evidence/hunt/follow-check.json) cannot by itself enable deployment. Run `JOBS=4 node training/contact-check.mjs follow results/contact-follow` from `web/` for the whole-pack measurement.

### Switching after a clean hit

The first follow-up study suggested a narrower question. The same model might help after damage while making a worse choice after a parry or grip. The earlier splits informed this hypothesis. Use [new body pairings](../web/training/reply-check.mjs) to test it. Freeze the solo model, its 0.05 switching margin and all weights before this experiment.

Allow one decision after a damaging hand strike or bite, only when the first response on this approach was free of parries, shoves and grip events. Keep the original technique on every other trigger. On 8,448 starts with 22 new pairings, measure outcomes for 2.04 seconds after that decision, excluding the triggering hit. Resample entire pairings, weighting each observed opportunity equally. On 10,560 starts with another 44 pairings, compare keeping the current technique, repeating the original selector after clean hits and using the frozen network on the same trigger. Both zombies may respond in this stage. Use all starts including misses. Verify the entire event prefix and exact first-hit time. Apply the same release criteria as the broader policy, then require the same group transfer test before use.

```sh
cd web
JOBS=4 node training/reply-check.mjs
READ_ONLY=1 node training/reply-check.mjs ../evidence/hunt/follow-weights.json results/reply-check results/checked-reply.json
```

The [narrower trial](../evidence/hunt/reply.json) passed the individual score check with a change of +0.136 [0.044, 0.240]. It missed the complete-fight damage criterion by 0.009 HP. The weights and the two-person comparison thresholds stay fixed. Run `JOBS=4 node training/contact-check.mjs reply results/contact-reply` from `web/` to measure the same reaction in full chases. This research check requires exact agreement through the first damaging contact. Neither follow-up trial is eligible for release.

For these whole-pack checks, `READ_ONLY=1` on `contact-check.mjs` or `lead-yard.mjs` verifies an existing setup and all completed batches. Give it a new report path. It refuses missing batches and never exports game weights. Use `RESUME=1` to continue an interrupted run with unchanged models.

### Assigning four personalities

For each of 3,600 starts, run all 24 ways of giving the four bodies one personality each. This produces 86,400 eight-second chases. Keep the complete set of choices together for training (2,400 starts), validation (400), testing (400) and transfer to the team with the giant (400). Guard is on for half of each group. The player in 60% of these trials uses the usual autopilot. The rest use the same movement and defence commands on each of the 24 runs.

At spawn the model sees anatomy, individual traits, heading, the formation around the player and the four private draws for each pursuer. It gets no player commands, defence setting or future positions. A shared encoder scores each body for each role. A second network reads the four embeddings in role order, together with the six pairwise products. Its 16 outputs predict outcomes including a bite, a grip and two different attackers hitting within 800 ms. Two separate fits remove either the joint network or the spatial observations. The independent fit still gets local crowding as part of each body's observation.

The loss includes the error in ranking assignments **within the same start**. Use validation to choose the checkpoint, sampling strength and network. The draw keeps at least one chance in 120 for every arrangement and at most 16% for the favourite. Score the resulting distribution against the 24 actual outcomes per test start. Finally sample one arrangement per method on 900 fresh layouts and play each with and without defence for ten seconds. The [release criteria](../web/training/formation-check.mjs) apply once to the validation winner. A failed candidate stays in the research results.

```sh
(cd web && JOBS=6 node training/formation-sample.mjs results/formation1 120571003)
train/.venv/bin/python train/hunt/formation_spread.py web/results/formation1 evidence/hunt/formation-spread.json
train/.venv/bin/python train/hunt/formation.py web/results/formation1 scratch/formation1 --threads 3
train/.venv/bin/python train/hunt/formation.py web/results/formation1 scratch/formation2 --threads 3 --independent
train/.venv/bin/python train/hunt/formation.py web/results/formation1 scratch/formation3 --threads 3 --no-geometry
(
  cd web
  node tests/formation.mjs ../scratch/formation1 ../scratch/formation2 ../scratch/formation3
  JOBS=7 node training/formation-check.mjs
  node training/formation-release.mjs
)
```

The [independent scorer](../evidence/hunt/formation-independent.json) won on validation at epoch 41 and strength 1.4. Each body contributes 16 scores for each possible role. Add the four relevant contributions before predicting the outcomes of an assignment. The browser uses 2,544 parameters. The [archived model](../evidence/hunt/formation-weights.json) also retains the unused joint head for training. To continue with the same architecture, pass `--independent --init web/results/initial/formation.json` and use a fresh output folder. The [joint network](../evidence/hunt/formation-joint.json) had slightly lower validation utility. The [model without geometry](../evidence/hunt/formation-anatomy.json) selected a uniform draw.

For the two [exhaustive test groups](../evidence/hunt/formation-independent.json), weighting all 24 outcomes by their predicted draw probabilities changed the expected composite score by +0.103 [0.074, 0.132] and +0.036 [0.009, 0.062] respectively. Effective variety is the exponential of the entropy of the draw. It averaged 17.92 assignments for the familiar teams and 18.47 for the giant team. In the [independent simulation](../evidence/hunt/formation-check.json), sampling one assignment changed that score by +0.085 [−0.029, +0.196]. The score weights damage, multiple attackers, approach timing, pressure, stability and other outcomes. A gain on that score is not a count of extra hits. The release check uses a minimum point estimate on the new runs alongside a positive lower bound on the exhaustive test with familiar teams.

The spread report uses only the two test groups. Each start has 276 distinct unordered pairs of assignments, including 72 single swaps and 108 changes of all four roles. Convert the roles that landed hits back to body IDs before comparing sets. The report includes the change in damage capped at 35 HP, the absolute shift in first-hit time among pairs where both hit and the chance that an individual whose role stayed fixed went from hitting to missing or vice versa. The intervals use 2,500 resamples of entire starts. The six assignments per body and role also give a marginal hit rate. Changing that role also changes at least one teammate.

For each fixed start, body and role, check whether changing just the other three roles can alter that body's hit result. The `fixedRole` section reports how often the six possibilities contain both hits and misses. It also partitions the variance of a body's hit indicator under a uniform draw into the variation between its four role averages and the remaining variation within each role. The ratio sums these variances over all bodies and layouts before division. It includes ordinary collisions and the player's response to other pursuers. It cannot isolate communication.

Use `RESUME=1` for interrupted sampling or evaluation with unchanged inputs. The release script checks the PyTorch and TypeScript outputs, then rebuilds the report from the individual trials before publishing any weights.

### Changing one personality in a crowd

In [the single-edit test](../web/training/hunt-edit.mjs), take a complete 26-body yard. Choose one pursuer and run the same start with each of its four possible jobs. This includes its original role. Use the same role override as a shared game link. Assert that all starting poses and body traits match, that the other 25 roles stay fixed and that the individual draw stays at zero. On the first start replay the original with an explicit role order and check every event and the final pose.

Each of the 26 bodies takes a turn in all 16 combinations of Mixed or Wild, clustered or scattered placement, guard on or off, and autopilot or fixed commands. Each combination has its own seed. This gives 416 independent starts and 1,664 sixteen-second chases. The fixed commands still allow pushes and collisions to move the player.

```sh
cd web
JOBS=6 node training/hunt-edit.mjs results/one-edit
READ_ONLY=1 node training/hunt-edit.mjs results/one-edit results/reviewed-edit.json
```

During the first four seconds, measure the selected body's ground speed and the component of its displacement towards the player's position at the previous tick. Record the mean absolute steering output in radians and the fraction of time with the call indicator lit. All 200 ticks count, even falls. Over the full chase, measure time near the player while upright or crawling and count falls. Score combat until the first 100 HP have been lost. The bit mask in each row identifies teammates who dealt damage and excludes the edited body.

For a single start there are six pairs of roles. Summarise how often two draws differ across these six comparisons. Also count the starts on which at least one change was possible. Compare each role to the average of the other three on that start. For the intervals, resample 416 whole starts with replacement 2,000 times, keeping each quartet together. Repeat for each player type separately. A change elsewhere in the crowd can follow from different collisions, a different player response, hearing a call or reaching the damage cap sooner.

To illustrate the effect, select one guard-on start for each edited body from the completed results. Among the six pairs of roles on each eligible start, prefer a change between that body hitting and missing. Break ties by the number of teammates whose hit outcome changed, the difference in the subject's damage, the difference in total damage and then the lower seed. These choices deliberately favour contrast.

From `web/`, run `JOBS=4 node training/hunt-edit-record.mjs results/one-edit/report.json`. It replays the chosen starts with and without defence for all four roles, checking the original poses, unchanged traits, role assignments and each guard-on damage result. It writes `results/one-edit-record.json` with 208 recordings, positions in centimetres at 5 Hz and events in milliseconds at the solver's 5 ms resolution.

#### Choosing when to close the gap

In the single-role comparison above, Clever made the largest turns but landed hits in just 21 of 208 runs against the evasive player. The next experiment asks whether a Clever pursuer can keep cutting across the player's path and still get close enough to attack.

In the full yard, [the sampler](../web/training/closing-sample.mjs) offers a choice to each upright, sighted Clever walker with an escape forecast, room to approach and no current contact. The four possibilities are the existing pursuit, a quicker stride with the same aim, a quicker stride with a shorter lead, or a quicker stride with a wider turn. [The intervention](../web/src/closingStep.ts) lasts at most a second. Check sight, posture, traffic and range five times a second. Fade to zero by 1.86 m. Leave the route planner, trained pace limits, motors, defence and strike logic alone.

```sh
cd web
node tests/closing-step.mjs
JOBS=8 node training/closing-sample.mjs results/closing 2400
```

For a quick test, set `SMOKE=1`, use a separate folder and request 12 trials. To restart a stopped collection, use the original arguments and `RESUME=1`. Each file contains a sequence of little-endian Float32 rows with 64 observations, a body index, a random choice and nine outcomes. Body indices identify the source in audits and stay outside the inputs. Most observations describe pose and visible space. The last sixteen include projected player motion, the existing speed request and nearby obstructions along the direct and predicted paths.

Each trial lasts 16 seconds. Mixed, Wild, mostly Clever and all Clever groups supply examples. Guard is active in four runs out of five, and every seventh run has fixed player commands. Score the choice at one and two seconds against the player's actual location at each deadline. A player running towards a stationary zombie earns it no progress. Also count time close, an upright approach within 1.42 m, loss of balance in each horizon, damage by this zombie and damage by others during a window that includes a close approach. Stop crediting damage when health runs out. A new choice can occur during the second half of a scoring window. Keep all windows from one chase in the same split.

Train the 8,364-parameter predictor from the repository root. The development option `--count 240` uses only a prefix of chases and excludes the evaluation split. An earlier `model.json` or `best.pt` can initialise a new run with `--init`.

```sh
train/.venv/bin/python train/hunt/closing.py web/results/closing scratch/closing
(cd web && node tests/closing-net.mjs ../scratch/closing)
train/.venv/bin/python train/hunt/closing.py web/results/closing evidence/hunt/closing --verify
```

Split 2,400 chases into 1,800 for fitting, 300 for checkpoint selection and 300 for checking the forecasts. [The network](../train/hunt/closing.py) shares two hidden layers across four options. The last layer estimates the usual result and three changes to it. Smaller commands have smaller effects on the estimates. The nine outputs include progress in metres, time near the target, fall and hit probabilities and expected damage capped at 20 HP per window. The [browser implementation](../web/src/closingNet.ts) scores all four options from the same observations. The next step is to compare policies over entire 16-second chases, since a good forecast can still give poor advice about changing course.

The [trained weights](../evidence/hunt/closing/model.json) came from epoch 16. Of 177,279 complete windows, 130,108 supplied gradients, 23,643 helped choose the checkpoint and 23,528 tested the forecast. On 24 [parity cases](../evidence/hunt/closing/parity.json), the largest difference between PyTorch and the browser decoder across all four options and nine outputs was 0.00000036.

| Outcome within two seconds | Occurred | Mean forecast | Rank AUC |
| --- | --- | --- | --- |
| Reached 1.42 m in balance | 10.03% | 9.46% | 0.924 |
| Lost balance | 6.38% | 6.61% | 0.864 |
| Dealt damage | 2.09% | 1.91% | 0.921 |
| Closed in and a teammate hit | 6.23% | 5.70% | 0.909 |

The [test figures](../evidence/hunt/closing/report.json) use the option actually tried at each randomised decision. AUC measures how often the model ranks a positive instance above a negative one, splitting ties equally. Opportunities vary greatly with distance. A high ranking score can coexist with poor advice about the best turn from one particular position. Some windows overlap, so they are not independent trials.

How much of this can you predict from distance alone? On the same test windows, ranking opportunities by distance to the player gave a hit AUC of 0.829. Projecting constant relative velocity up to two seconds ahead and using the smallest separation gave 0.872. Both rules use the same clipped range and velocity readings as the trained model. For loss of balance, the existing approach risk alone gave 0.718. These extra checks compare forecasts across situations. They cannot tell us which action would have worked best. Repeating the fit on the Mini produced identical exported weights. The optional `--verify` command above loads the published weights and checks all three splits against the saved report. It expects the same training data and floating-point environment.

Use the [full-yard comparison](../web/training/closing-match.mjs) after training. Always give the final test the fitted model and its corresponding tuning report. `RESUME=1` checks the model and schedule before reusing a saved batch. `READ_ONLY=1` reconstructs a report with no new simulation.

```sh
cd web
node tests/closing-control.mjs
JOBS=8 node training/closing-match.mjs ../scratch/closing/model.json results/closing-tune
JOBS=8 node training/closing-match.mjs ../scratch/closing/model.json results/closing-test results/closing-tune/report.json
node tests/closing-match.mjs results/closing-tune results/closing-test
node training/closing-release.mjs results/closing ../scratch/closing results/closing-tune results/closing-test
node training/closing-release.mjs --verify
```

The [control check](../web/tests/closing-control.mjs) first runs an intervention, then resets the same world and follows the usual approach. It compares every position and velocity with a separate unmodified yard every 20 ms. On eight calibration starts, all 6,400 steps matched exactly, including 212 decisions and 184 combat events. These cases include both pack mixtures, both spawn styles, both defence settings and both kinds of player control.

On 160 calibration starts, compare the usual approach, each of the three fixed interventions and four ways of weighing the forecasts. A pursuer still needs a sighting, room and a usable stance for any intervention. Calculate the percentage of Clever bodies dealing damage, add 2.5 points per second within 2.25 m while upright or crawling and subtract 25 per fall. Use the mean across Clever bodies on each layout. Include assigned crawlers even though the intervention only affects walkers. For choosing a setting, add 0.2 points per HP lost and subtract 0.45 per fall across the whole pack. Penalise additional Clever falls above 0.07 per pursuer and steering below 85% of its original magnitude. The code gives the exact penalties. Freeze the best learned rule, its four choice frequencies and the strongest fixed intervention.

The [160 calibration layouts](../evidence/hunt/closing/tune.json) selected `wait` and the fixed shorter lead. The chosen profile left 4,064 of 5,568 openings alone, accelerated on the same line 474 times, shortened the lead 786 times and widened the turn 244 times. Those counts determine the random control's sampling probabilities. Recompute from the counts to retain full precision.

The shorter lead gave the highest raw Clever score in calibration, 9.43 against 8.37 for `wait`. It also cost the pack 1.46 falls per chase over the usual approach and cut steering by 22.5%. Including the balance and steering penalties made `wait` the calibration winner. The final test still requires it to beat the fixed intervention on the raw Clever score.

The final 800 starts are separate from training and calibration. Each compares four policies on the same spawn, traits and roles. The fourth policy samples the frozen frequencies independently at each opportunity. This checks the value of matching the choice to the situation. The actual number and mix of decisions can differ after the trajectories separate.

The release criteria are set before the full test. Among 640 evasive-player starts, require a gain of at least two percentage points in Clever hit rate over the usual approach, with a positive lower bound in a paired 95% bootstrap interval. Across all 800 starts, including 160 with fixed commands, require more close pressure, no drop in mean pack damage, at most 0.07 extra falls per Clever pursuer and at most 0.55 extra falls in the whole group. Keep at least 85% of the original mean absolute steering in the first four seconds. The Clever score must beat both the fixed and random choices on average. Only the primary hit-rate comparison requires its interval to exclude zero. Report the individual outcomes and uncertainty even if the rule misses a release criterion.

The selected rule passed six of seven criteria. The primary change was +1.885 percentage points [0.71, 3.07] on the 640 evasive layouts, below the pre-set two points. On the [complete test](../evidence/hunt/closing/test.json) the score rose 1.13 points [0.01, 2.25] over the usual approach. The changes against shorter lead (+0.42 [−0.94, 1.71]) and random timing (+1.17 [−0.11, 2.51]) were uncertain. Steering retained 96.4% of the baseline. The ordinary controller stays in use. The replay shows the experimental policy, with the [selected model](../evidence/hunt/closing/model.json) and [selection report](../evidence/hunt/closing/tune.json) preserved for another run.

#### Choosing pace and lead separately

The earlier predictor only shortened a lead by accelerating, even when extra speed would put the body off balance. Keep every distance limit, interruption and posture check. This time [cross three choices of aim with three speeds](../web/src/cutMoves.ts). The extra speed uses 0%, 42.5% or 85% of the gap between the current request and that body's existing limit, before the same fades for range and risk.

```sh
(cd web && node tests/cut-moves.mjs && SPLIT=1 JOBS=8 node training/closing-sample.mjs results/cut 3600)
train/.venv/bin/python train/hunt/cut.py web/results/cut scratch/cut
train/.venv/bin/python train/hunt/cut.py web/results/cut scratch/cut --verify
```

[The new network](../train/hunt/cut.py) starts with the earlier encoder and four learned contrasts. Three new terms let the effect of a turn depend on speed and allow an intermediate stride to differ from the midpoint of the two extremes. Before training, check that the original four options give the same forecasts and that each middle stride interpolates the corresponding logits. Train on new randomised approaches only. During the second half of an outcome window the zombie could make another choice, and the mix of those choices has changed. The older weights supply a starting point. The older outcomes stay out of the new comparisons.

For a short pipeline check, use `SPLIT=1 SMOKE=1` with 32 chases and a separate folder. `RESUME=1` checks the exact action map and setup before reusing any completed files. `--init` accepts a nine-action checkpoint or export, while `--start` can replace the original four-action model.

The [9,471-value export](../evidence/hunt/cut/model.json) includes 128 normalisation constants. The sampler recorded 274,062 completed decisions. Of 3,600 chases, 2,700 contributed to the fit, 450 to checkpoint selection and 450 to testing. Seven had no complete openings. Validation loss was lowest at epoch four of 36. Using all later epochs would have lowered training loss while making the forecasts worse on new starts.

On the [35,017 test decisions](../evidence/hunt/cut/report.json), damage occurred 1.83% of the time and the mean forecast was 1.80%. Hit ranking gave 0.933 AUC, against 0.841 for distance and 0.875 for straight-line motion. For loss of balance the model gave 0.879 and the existing risk estimate gave 0.726. The largest prediction difference between Python and TypeScript on [24 shared inputs](../evidence/hunt/cut/parity.json) was 0.00000036. These figures assess forecasts at randomised openings. The full-chase comparison below tests the effect of acting on them.

Each new approach can use a normal stride, a medium burst or a full burst with the current, shorter or wider lead. The [decoder](../web/src/cutNet.ts) uses the same two-second score as the four-choice predictor. Each of five profiles sets a price for accelerating and for changing the lead. Only the acceleration price depends on the predicted risk of falling during a burst. Keeping the ordinary pace can still have a fall cost in the underlying score. Farther from the player, changing the lead costs more. This leaves room to aim ahead on long interceptions.

```sh
cd web
node tests/cut-net.mjs ../scratch/cut
SPLIT=1 JOBS=8 node training/closing-match.mjs ../scratch/cut/model.json results/cut-tune
SPLIT=1 JOBS=8 node training/closing-match.mjs ../scratch/cut/model.json results/cut-test results/cut-tune/report.json
SPLIT=1 node tests/closing-match.mjs results/cut-tune results/cut-test
SPLIT=1 node training/closing-release.mjs results/cut ../scratch/cut results/cut-tune results/cut-test
SPLIT=1 node training/closing-release.mjs --verify
```

The [matched comparison](../web/training/closing-match.mjs) uses 240 calibration layouts. Compare all nine fixed actions and five forecast profiles using the earlier selection formula. Freeze the best profile, the strongest of the eight fixed changes and the observed choice frequencies. On 1,600 new starts, play the ordinary chase, the new selection, the fixed change, independent choices at the calibration frequencies and the earlier four-option `wait` rule. The last comparison shows how much the added options matter against an already trained alternative. The five runs on a layout use the same draw, poses, roles and initial player settings.

Keep the seven release criteria from the first test. The two-point hit-rate improvement and positive lower confidence bound apply to 1,280 evasive-player starts. The other checks include 320 layouts with fixed player commands. The test and calibration seeds are separate from each other, both training sets, the previous comparisons and a 96-layout development run. The final check recomputes selection, choice frequencies, paired intervals and release criteria from the archived rows.

The [calibration report](../evidence/hunt/cut/tune.json) selected `burst` from the five profiles and `arc` (a wider turn without speeding up) as the fixed control. Across 8,312 eligible choices, `burst` used the existing pace 4,777 times, the intermediate stride 1,777 times and full acceleration 1,758 times. It kept the existing lead on 80.2% of decisions. The control with the highest hit rate in calibration, always shortening the lead and taking a full burst, lost 23% of the steering angle and averaged 1.95 more falls per pack. The selected neural rule also produced 0.93 additional pack falls in calibration. It has to meet the same limit of 0.55 extra falls on the separate final test.

The [final test](../evidence/hunt/cut/test.json) ran 8,000 chases. Against the evasive player, the share of Clever zombies dealing damage rose 2.25 percentage points [1.28, 3.17] above ordinary pursuit. Across all layouts, the new model beat its own randomised action frequencies by 1.24 points [0.43, 2.02] and the first predictor by 0.88 [0.02, 1.67]. It retained 97.6% of the ordinary steering angle. Mean time close to the player rose from 1.43 to 1.69 seconds per Clever zombie. The two failed checks were pack damage (−0.025 HP [−1.45, 1.36]) and falls (+0.584 per pack [0.357, 0.808], above the 0.55 limit). The live game keeps its existing intercept.

To see who accounted for the change, run `node training/closing-credit.mjs --verify` from `web/`. Omit `--verify` to regenerate the [damage and fall breakdown](../evidence/hunt/cut/credit.json). The [script](../web/training/closing-credit.mjs) multiplies each mean by the number of Clever bodies, checks that it recovers whole HP and falls within rounding error, then subtracts each result from the pack total. It checks the paired differences against the published pack changes for all layouts and for each player type separately.

| Change per layout with split timing | Clever zombies | All other roles combined |
| --- | --- | --- |
| HP dealt | +1.65 [0.82, 2.47] | −1.67 [−2.97, −0.33] |
| Falls | +0.44 [0.34, 0.54] | +0.15 [−0.05, 0.33] |

This follow-up analysis did not influence selection. It counts damage until the player loses 100 HP and falls throughout the 16 seconds. Earlier hits can leave less health for other attackers. Different player reactions and collisions can also change their chances. The totals alone cannot distinguish those effects.

### Timing a rush with the full cast

The district oscillator receives signals from walkers within three metres, with walls blocking the exchange. To try it on the full yard, keep the oscillator fixed and learn [two amplitude gates](../web/src/surgeGate.ts). One sets how strongly a zombie accelerates, the other how much it slows down. Their 18 inputs include its current role, motion, stance, predicted risk, nearby pressure, phase and previous response. Only one gate acts on a given step. Neither changes the player's path, the target position or the attack controller.

Every 200 ms, run the usual traffic forecast first. Allow a change on a visible approach beyond 1.95 m and reduce it as a fall or a blocked path becomes likely. A rush can spend only the speed left under the traffic limit. The gate clears on lost sight, a fall or physical contact. Crawlers keep their existing movement. Turning off reception disables responses to calls as well as phase exchange. In the experiments, the independent timing controls keep calls enabled and remove only phase exchange.

Measure the displacement of the body's root joint over two successive 0.8 s intervals. [A rush](../web/src/surgeTrace.ts) needs an increase in speed above 0.22 m/s, a speed above 0.62 m/s and more than 0.42 m/s towards the player. All nine samples have to be upright, out of contact and more than 1.86 m from the player. Measurements start at 3 s to skip the first acceleration from rest. Only the zombie's own displacement counts towards its speed.

For each eligible zombie, find the closest other eligible body with a clear line within three metres. These links have a direction. The nearest neighbour of A might be B while B is nearest to C. Count the share of rushing observations with a link where the other end is also rushing. Average those shares over layouts, assigning zero if there are no linked rushing observations. The reports also give the pooled share. To estimate how many pairs would occur at the same overall activity, multiply the two endpoint counts of rushing bodies on that frame and divide by the number of links. This is the expected count after randomly permuting one list of endpoints. Subtract it from the actual number of simultaneous rises. Divide by all links to get `excess`, or by rushing source observations for `nearGain`.

```sh
cd web
node tests/surge-gate.mjs
node tests/surge-cast.mjs
JOBS=8 node training/surge-learn.mjs results/surge-fit
JOBS=8 node training/surge-match.mjs results/surge-fit tune
JOBS=8 node training/surge-match.mjs results/surge-fit test
node training/surge-release.mjs results/surge-fit
JOBS=8 node training/surge-attacks.mjs results/surge-audit
node training/surge-attacks.mjs --verify
```

The [learner](../web/training/surge-learn.mjs) tests eight opposite perturbation pairs on six new 12 s layouts per generation. Both training runs use the same starts. The fall penalties are 0.15 and 0.42 per fall. The other rewards cover coordinated speed changes, movement towards the player, surrounding the player, time in range, HP lost, first hit, different attackers and quick follow-ups. Each run gets 72 updates. The two runs together cost 13,824 physics chases on 432 distinct layouts. Use `RESUME=1` to continue the fit. The optimiser state and the next perturbation stream are preserved. The [comparison](../web/training/surge-match.mjs) automatically reuses complete rows under the same setup. Its `controls` stage can run on the fixed alternatives during training.

Keep a checkpoint every twelve updates. Compare all twelve checkpoints with seven controls on 200 calibration layouts. The [selection rule](../web/training/surge-metrics.mjs) freezes the highest scoring learned model, the highest scoring fixed amplitudes and which has priority. The 1,000 new test layouts include 800 with an evasive player and 200 with fixed commands. Run each with ordinary pursuit, learned gates with and without shared timing, calibrated fixed amplitudes with and without shared timing and the original district amplitudes. All six use the same initial roles, traits and poses.

A candidate needs a gain of at least four percentage points in simultaneous rushing over its independent control. The lower bounds must exceed zero for that gain, the change in excess pairs and the change in covariance of speed changes. Against ordinary pursuit it must increase the frequency of rushing by at least a point and produce more slowdown and rush cycles. Retain at least 97% of forward speed and 93% of nearby pressure. Allow up to 0.30 s extra time to the first hit, two points fewer chases with damage, 0.20 fewer distinct attackers, four points fewer rapid follow-ups, 1.5 HP less damage and 0.65 extra falls per pack. The lower bound for damage must be at least −3.5 HP. Check the two candidates in the order chosen on calibration. Only a passing candidate can be written with `node training/surge-release.mjs --export`. Use `node training/surge-release.mjs --verify` to recompute the decision.

To resume from the [saved training state](../evidence/hunt/surges/fit.json), use a fresh folder. The checkpoint carries the two sets of weights, their optimiser moments and the recorded scores. The loop alternates the two models and stops at 72 updates each. If both are complete, continue with `surge-match.mjs` to reproduce selection.

```sh
cd web
mkdir results/surge-resumed
cp ../evidence/hunt/surges/fit.json results/surge-resumed/state.json
RESUME=1 JOBS=8 node training/surge-learn.mjs results/surge-resumed
```

The [attack audit](../web/training/surge-attacks.mjs) reruns all six trials on every test layout and checks the movement and attack scores before tracing damage. For each simultaneous rush from 3 through 12 s, ask whether one or both members deal damage in the next four seconds. The player must still have health at the observation. Exclude the observation instant itself. Both partners must hit within the same window, and each strike can contribute HP only once even when windows overlap. Cap damage at 100 HP in solver order. These are associations with earlier motion. To measure the effect of enabling the controller, compare the whole matched chases, including those without a paired rush.

The [calibration results](../evidence/hunt/surges/tune.json) put the 36th update from the balance run first. The best fixed alternative was the original district amplitude, so the fixed shared run and the district run in the [test](../evidence/hunt/surges/test.json) are identical. The two candidates passed the movement, timing, pressure, attack participation and damage checks. Both exceeded the fall limit. Keep these controllers out of the live yard.

The [recorder](../web/training/surge-record.mjs) takes a gain and a loss in damage for shared versus independent timing in each combination of Mixed or Wild and grouped or scattered. It ranks layouts with the most simultaneous rushes and looks for a moment when that particular pair was absent in the solo run. It favours a rush followed by a damaging hit and requires at least four seconds remaining. It rechecks all five distinct routes on every chosen layout against the corresponding test row. Use the full results for frequencies.

### Choosing whether to join a rush

The first rhythm experiment increased falls. The [follow-up](../web/src/rushWindow.ts) keeps the district timing and the two gates from balance update 36. It gives the body one second to settle. When a visible approach opens beyond 1.95 m, the zombie commits for two seconds to ordinary pursuit, a softer slowdown or the original rhythm. The soft option keeps the full acceleration and 56% of the slowdown. Local traffic and fall protection still apply every 200 ms. A fall, contact, a lost sighting or entering the attack zone cancels the choice. The zombie waits out the remaining time before deciding again.

The [sampler](../web/training/window-sample.mjs) assigns each response independently with probability one third at each opening. It records the next two seconds, discarding incomplete windows at the end of a chase. The input includes 58 readings and the identity of the physical rig. Nearby bodies contribute their distance and movement. The selector gets no additional timing messages. The underlying oscillator handles communication.

```sh
cd web
JOBS=4 node training/window-sample.mjs results/rush-windows
cd ..
train/.venv/bin/python train/hunt/window.py web/results/rush-windows web/results/window-net
cd web
node tests/window-net.mjs results/window-net
```

The [PyTorch model](../train/hunt/window.py) uses the first 1,920 of 2,400 chases for fitting, 240 for checkpoint selection and the last 240 to check prediction errors. Its 64- and 40-unit layers share information across the three alternatives. The seven outputs estimate a fall, the fraction of time down, a rush, a rush alongside another zombie, an upright approach within 2.25 m, contact and displacement along the opening bearing. Rush labels use the second half of the window. Only the observed action contributes to the loss. [Browser inference](../web/src/windowNet.ts) is checked against all 21 outputs on each of 32 examples.

The Mini recorded **207,782 complete decisions**. The [selected model](../evidence/hunt/windows/model.json) used 166,146 for fitting, 20,772 for checkpoint selection and 20,864 for testing. The validation score was best at epoch 31 of 32. The browser matched all 672 [reference outputs](../evidence/hunt/windows/reference.json) to within 0.00000036.

The [test scores](../evidence/hunt/windows/scores.json) compare the network to the training average for the chosen pace. The two error columns are mean squared errors in proportions or metres. The test observes one response per opportunity. The other choices in a replay are estimates.

| Outcome | Observed | Predicted | Error with pace alone | Error with network |
| --- | ---: | ---: | ---: | ---: |
| Fall | 7.4% | 7.2% | 0.0689 | 0.0487 |
| Fraction of time down | 3.4% | 3.3% | 0.0211 | 0.0119 |
| Rush | 21.8% | 21.6% | 0.1664 | 0.1173 |
| Paired rush | 4.2% | 4.5% | 0.0398 | 0.0363 |
| Reach | 24.5% | 24.2% | 0.1852 | 0.0666 |
| Contact | 3.0% | 2.9% | 0.0296 | 0.0247 |
| Forward distance | 0.874 m | 0.896 m | 0.2868 | 0.1237 |

In this randomised test, the player came within reach of an upright zombie on 23.8% of ordinary decisions, 25.2% of softened responses and 24.5% of full responses. The corresponding contact rates were 3.0%, 3.1% and 3.0%. A faster approach can finish just outside touching distance.

For another round on fresh layouts, run the following from the repository root. The last sampler argument is a round number. Omitting it or using zero reproduces the original layouts. Each positive number reserves its own block of 2,400 seeds. Repeating a number in the same folder resumes that sample. Use the same count and the same code when resuming.

```sh
npm --prefix web run hunt:seeds -- results/initial
(cd train && .venv/bin/python -m hunt.check_window ../web/results/initial/rush-window.json)
(cd web && JOBS=4 node training/window-sample.mjs results/round-1 2400 1)
train/.venv/bin/python train/hunt/window.py web/results/round-1 web/results/round-1-net --init web/results/initial/rush-window.json
(cd web && node tests/window-net.mjs results/round-1-net)
```

The export preserves the predictor, input scaling, rig order and gates in `rush-window.json`. The [warm start check](../train/hunt/check_window.py) compares the restored parameters, scaling and 672 predictions with the release. The sampler uses the published gates. The trainer checks that they match before fitting. `surge-gate.json` contains the strength weights separately. `rush-policy.json` gives the rule the game applies to the forecasts. The optimiser starts fresh. The published [model](../evidence/hunt/windows/model.json) is another valid starting point for this version.

For a quick test, replace 2400 with 80, choose a separate round number and pass `--limit 80 --epochs 2` to Python. Use a fresh output folder for each fit. These runs leave the game untouched. The study and export commands below reproduce the original study and check its exact split. Reserve fresh calibration and test layouts before selecting a new model.

The Mini checked this round trip with round 27. The first 80 layouts gave 6,965 decisions. Loading the game’s weights reproduced all 672 reference outputs exactly in PyTorch before training. After two updates through the data, browser inference matched the new forecasts to within 0.00000024. That short run tested continuation only. The game still uses the 2,400-layout fit.

The [choice study](../web/training/window-study.mjs) tests seven combinations of the expected benefit, the cost of falling and the minimum gain that justifies changing pace. Some require an upright neighbour within three metres. Five fixed rules cover full or softened swings, the same pair of choices with a nearby runner required and a cautious version that also checks the existing fall forecasts. All twelve keep the learned phase and strength models. The two reference runs use ordinary pursuit and the earlier continuous response.

Compare all 14 versions on 480 layouts. The score caps the benefit of extra synchrony and penalises excess falls above 0.28 per pack to leave a margin for variation on new ground. The strongest learned rule and strongest fixed rule each get a matched independent timing control. The two reference versions bring the test to six runs on each of 1,600 fresh layouts. Both candidates face the same six release checks as the original study, including the limit of 0.65 additional falls. Test layouts are separate from every calibration and training layout in both rhythm studies.

```sh
cd web
node training/window-study.mjs network results/window-net
JOBS=8 node training/window-study.mjs tune
JOBS=8 node training/window-study.mjs test
JOBS=8 node training/window-audit.mjs results/window-audit
node training/window-audit.mjs --verify
```

The [6,720 calibration chases](../evidence/hunt/windows/tune.json) selected `guard` for the neural policy and `always` for the rule. The neural selector weighs the forecasted gains against a change in fall risk and a separate cost for an unstable stance. It can choose any of the three paces. The rule always opts in at full strength until interrupted. Both retain the same two learned strength gates and local traffic limits.

The rule ranked first with 1.125 points and the neural selector scored 1.108. The rule produced more paired rushes. The neural policy took 54.09 HP per chase against 53.20 for the rule. Both caused about 12.4 falls per chase against 11.65 at usual pace. The order and weights were fixed before testing. Use the fresh test for the release decision.

The [fresh tests](../evidence/hunt/windows/test.json) put the neural selector through all six checks. The first-ranked rule missed the damage allowance. For neural timing, the change in the paired rate above the frame-specific random pairing estimate was +0.00373 [0.00343, 0.00403] per eligible edge against solo timing. The change in local speed covariance was +0.0202 [0.0190, 0.0214]. The [game weights](../web/src/surgeWeights.ts) contain the selected guard profile, the exact network and the two earlier strength gates. `export` refuses to write a model from a limited run or one that failed the checks. `verify` compares the generated source with the file used by the browser.

```sh
cd web
node training/window-study.mjs export
node training/window-study.mjs verify
```

The [audit](../web/training/window-audit.mjs) repeats every chase and checks starting poses, role assignments, movements and contacts. It records the choices per body and the same four-second follow-up measures as before. A choice to join a rush can still lead to a slowdown, a fall or no visible speed change. Only actual displacement counts as a rush.

The [guard analysis](../web/training/guard-openings.mjs) checks for attacks by a second zombie while the player recovers. The player can defend against one zombie at a time. Record the first contact of each successful parry or shove and the time the defence will be ready again. Both come from the solver on the same 5 ms step. A late catch leaves less time for another attacker than an early catch.

Use all layouts with defence enabled, including those where the player never connected with a block. Keep contacts up to the player's first 100 HP and count only complete recovery periods. A teammate must strike strictly after the catch and strictly before the control becomes available. For each defence, count the first teammate to get through and sum damage by all other zombies in that interval. A prior pair requires the defender's target and that first teammate to have rushed together in the preceding four seconds. Each interval has its own clock. This measurement describes what happens in the chase and plays no part in choosing a controller.

### Which walkers should join?

The [participation experiment](../web/training/crew-screen.mjs) reuses the first 160 calibration starts from the pace study. It asks whether a smaller group can carry the wave while the rest keep their ordinary pursuit. We tried eight rules based on the local call, the zombie's role, its distance from the player or its previous choice. Seven use a full response when selected. One asks the learned `guard` selector to choose a pace when the call is strong enough. All use the learned oscillator and strength gates.

The top three by the same calibration score continue to 480 starts. **Space** allows a runner to join when it starts a decision more than 4.36 m from the player. **Split** allows Aggressive and Clever walkers to join. **Lead** lets Boisterous walkers lead when they have a neighbour. Any walker can answer a sufficiently loud call. The second round includes the first 160 starts, so the ranking is exploratory.

The two rounds used 2,240 additional chases. Across 480 starts, [Space](../evidence/hunt/windows/crews.json) produced the most paired rushing of these three, at 19.65%. Damage rose by 0.78 HP per pack and falls by 0.64 against ordinary pursuit. Split kept a 14.2% paired rate, with 0.96 HP more damage and 0.36 more falls. On these layouts roughly half the opportunities belonged to an Aggressive or Clever zombie. Lead dealt 1.86 fewer HP of damage per chase and added 0.61 falls. The score ranks them Space, Split, Lead.

The main neural selector passed the pace test. The contingency comparison on new ground was therefore unnecessary. The smaller groups remain calibration experiments.

```sh
cd web
JOBS=3 node training/crew-screen.mjs results/crews.json
node training/crew-screen.mjs --verify
```

### Repeating the same 26 roles

The [draw test](../web/training/pack-variety.mjs) reserves 80 starts for the complete cast. Each one runs for 16 seconds with defence. Balance Mixed and Wild, grouped and scattered, and the evasive player and fixed commands. Each of the five command sequences occurs twice in every combination of pack and placement.

```sh
cd web
JOBS=4 node training/pack-variety.mjs results/pack-variety
node training/pack-variety.mjs --verify results/pack-variety/summary.json
node training/draw-view.mjs results/pack-variety/summary.json results/Eight_draws.html
node tests/live/draw-view.mjs results/Eight_draws.html results/draw-
```

The last command checks the phone and desktop versions in Chromium. The optional final argument is a screenshot prefix. The featured layout is saved in `results/draw-wild.jpg`.

Use the same folder to resume an interrupted run with the same code and models. Completed layouts are saved individually. For a new experiment, use a new folder and new seeds. On a clean checkout, run `node training/draw-view.mjs --verify` to compare the published HTML against [the results](../evidence/hunt/variety.json).

For each pace setting start with draw zero. Use draws 1–7 with all roles locked to the initial order, then the same numbers with new assignments. The game uses each number for initial stamina, boldness, side preference and the sequence of impulses. With Surges on it also varies the phase and natural rhythm of each zombie. The test checks identical starting poses, body traits and the same four private inputs across corresponding draws. Eight starts repeat draw zero at each pace after the other draws. Both the event trace and final pose must match. Those 16 repeat checks do not contribute to the 2,400 measured chases.

The [analysis](../web/training/variety-report.mjs) counts first hitters by body. All 28 pairwise comparisons for a given layout, pace and role setting share the same eight draws. The change in the number of distinct first attackers uses 2,000 bootstrap resamples of whole matched layouts. Hit times follow solver order. A change of at least half a second counts as a timing change. Damage stops at 100 HP and falls cover the full 16 seconds.

With the preview server running, `npm run test:hunt:draw-play` follows the first live link in the offline view. It replays eight Wild draws with the 26 roles pinned and checks every damaging hit, the reset and the switch to usual pursuit. Add `-- ../evidence/hunt/Eight_draws.html 44` for the scattered Wild example.

## Recheck a release

After `npm run sync` in `web/`, run `npm run verify:hunt` with Node 26. The [read-only check](../web/scripts/check-hunt.mjs) recomputes averages and paired intervals from all 4,160 Ambush, Yard and Full Cast scores. It then loads the current controllers and replays three complete starts per arena, 54 chases in total, including each defence setting and control policy. It checks every recorded field to the precision of the published rows. Use `FULL_HUNT_AUDIT=1 JOBS=4 npm run verify:hunt` to run all 4,160 physics replays. These comparisons use the original Node and MuJoCo setup. Other JS engines can diverge after contact.

To compare live play with the saved replay, start the preview server and run `npm run test:hunt:match` in a second terminal. The [browser test](../web/tests/live/hunt-edit.mjs) follows the office worker for four sixteen-second runs of seed 327219535 using the actual role buttons. It checks every impact from the worker against the saved capture, including non-damaging contacts, in solver order and to the recorded millisecond and centimetre. The M6 run matched all 66 contacts and all four lineups.

Small differences in a spawn angle can change the initial foot contacts. Even a difference in the last bit of an escape velocity can spread through the solver. The [angle helpers](../web/src/spawnTrig.ts) reproduce the trainer's bearings, half angles and forty escape vectors. The escape controller uses the original exponential blend evaluated at the 20 and 100 ms decision intervals. Controllers, movement limits and strike rules are unchanged. Run `node tests/hunt-angles.mjs wide` to compare five million values against native math. The M6 run had no differences. This is a check on one training host and one Chromium build, and other runtimes can still differ.

Use Node 26 in `web/`, after synchronising assets. The examples keep reports in `web/results/`. Each movement test averages guard-on and guard-off variants of the same start before resampling, if both are present. The paired reports use 2,000 resamples of complete trials. The intervals describe synthetic scenarios. They do not predict the odds against a particular human player.

```sh
cd web
npm run test:hunt
node training/hunt-duel.mjs results/duels.json
node training/hunt-contact.mjs results/contact.json
node training/hunt-lane.mjs results/roles.json 24 6916031
node training/hunt-recovery.mjs results/recovery.json
node training/hunt-district.mjs results/district.json 1000,6000 12
JOBS=4 node training/hunt-endurance.mjs results/endurance
JOBS=4 node training/hunt-draws.mjs results/draws
JOBS=2 node training/hunt-spread.mjs results/spread.json 12 977,5977 38161287
export TRACE=1 REPLAY=2
GUARD=both MODES=baseline,hunt node training/hunt-yard.mjs results/yardTest.jsonl 128 7600001
CAST=all GUARD=both MODES=baseline,hunt,unadapted node training/hunt-yard.mjs results/finalCast.jsonl 128 61000153
CAST=ambush GUARD=both SECONDS_PER=10 MODES=baseline,hunt,flankAll,shuffle node training/hunt-yard.mjs results/flankFinal.jsonl 360 63123107
GUARD=both MODES=hunt,sight,last node training/hunt-yard.mjs results/sightTest.jsonl 80 43400411
INPUT=1 GUARD=both MODES=baseline,hunt,wild node training/hunt-yard.mjs results/inputTest.jsonl 80 8128001
MODES=hunt,quiet,shuffle,wild,short,walk,raw,oldhands,fixed,neutral node training/hunt-yard.mjs results/ablate.jsonl 80 7950011
for key in yardTest finalCast flankFinal sightTest inputTest ablate
do
  node training/hunt-report.mjs results/$key.jsonl results/$key.json
done
node training/hunt-assists.mjs results results/assists.json
node training/formation-record.mjs results/formation-record.json
JOBS=4 node training/hunt-edit-record.mjs
JOBS=4 node training/closing-record.mjs ../evidence/hunt/closing/model.json ../evidence/hunt/closing/tune.json ../evidence/hunt/closing/test.json
SPLIT=1 JOBS=4 node training/closing-record.mjs ../evidence/hunt/cut/model.json ../evidence/hunt/cut/tune.json ../evidence/hunt/cut/test.json
JOBS=4 node training/surge-record.mjs
JOBS=4 node training/window-record.mjs
node training/window-record.mjs --verify
node training/hunt-replay.mjs results results/Pack_replay.html
node training/check-timing.mjs results/Pack_replay.html
npm run test:hunt:replay -- results/Pack_replay.html
```

The reports are named [yard](../evidence/hunt/yard.json), [cast](../evidence/hunt/cast.json), [ambush](../evidence/hunt/ambush.json), [sight](../evidence/hunt/sight.json), [inputs](../evidence/hunt/inputs.json) and [ablation](../evidence/hunt/ablation.json) in the repository. The assist report counts a hit once when a different zombie struck in the preceding 800 ms. The first 100 HP include the killing blow, capped at the health left. For the random-order comparison, keep the hit times and each attacker's hit count. For each window, compute the exact probability that drawing without replacement includes more than one attacker. Similar timing can arise from proximity alone.

The [rush decision recorder](../web/training/window-record.mjs) picks eight new examples. Shared timing causes more damage than solo timing in four and less in the other four. It uses the selected policy or the first calibration choice if neither passed. The solo version runs first. Four more recordings show ordinary pursuit, the other policy with timing exchange on and off, and continuous pacing. Each recorded choice includes the state of the neighbour and risk checks and all seven outputs for each alternative. The decision uses full precision before rounding for display. The [replay check](../web/training/check-timing.mjs) compares the embedded timings, identities, health and directed pairs against both sets of re-simulated chases. It also checks both rush films’ contact logs, the number of frames each pair spent linked and the pace decisions shown in the Wild clip. Run it with no arguments to check the published HTML.

The [Clever recorder](../web/training/closing-record.mjs) takes a win and a loss from each combination of Mixed or Wild and grouped or scattered, all with automatic defence and the evasive player. It scans by seed for a Clever body that received a new instruction and changed its hit status. Each layout appears once. Record the ordinary line, the selected policy, the selected fixed intervention and the frequency-matched random control. Compare the decision counts, which bodies hit and damage totals against the test. The tables in the replay give the predicted gain rounded to a centimetre and three probabilities rounded to a tenth of a percentage point. Decisions use the full outputs. A different option on a map is a forecast. Only the highlighted move actually ran from that position.

**Pace and lead** uses the same recorder with `SPLIT=1`. The second set compares the four-choice and nine-choice predictors on the later test layouts. In each example the featured body gets a new instruction on the nine-choice map. Its first damaging strike on the successful map must fall within five seconds after that instruction. The other recording must still have health at the equivalent time and show no hit by that body. The other three playbacks show the ordinary approach, a fixed wider turn at ordinary pace and the random control. The tables show the nine-choice predictor's estimates on every map. The earlier predictor still makes its own choices on **Earlier timing**.

The [draw comparison](../web/training/hunt-draws.mjs) crosses the role order with the draw that supplies initial stamina, boldness, a favoured side and the sequence of impulses. On each layout take draws 0 and 1 and then use each draw with the other draw's role order. This uses the same settings as an explicit role order in a game link. Check that all four starts have identical poses and body traits. Repeat for Mixed and Wild with both defence settings. Eighty of the 160 layouts use an evasive player. The other 80 repeat one of five fixed input sequences. Every run lasts 12 seconds.

The [saved rows](../evidence/hunt/draws.json) include the seed, guard, layout, player command pattern, pack, draw, eleven role letters, first damage source, solver time, attack type, bit mask of bodies that damaged the player and HP lost. Body indices start at zero. Draws `original` and `shuffled` use their own roles and individual inputs. The `roles` draw uses the new roles with the original individual inputs, and `private` uses the original roles with new individual inputs. The [regression test](../web/tests/hunt-draws.mjs) rebuilds the hit and HP intervals directly from all 2,560 rows.

The first-attacker comparison requires damage in both runs. Count a change between a hit and a miss separately. Count attackers only up to loss of the last HP and measure separation at 12 seconds even if the player's health has run out. Each one-factor comparison uses both possible settings of the other factor. Resample complete layouts together with their guard variants and paired comparisons. These comparisons show sensitivity to the starting draw, including indirect changes through collisions and the player's reactions.

The minute-long endurance test uses 48 new starts per arena and the automatic defender throughout. It compares the original pursuit, Mixed and Wild (a reshuffle in the four-body ambush). HP loss stops at 100 and the time to lose half or all health is capped at 60 seconds. After health runs out, the same avatars keep moving for stress testing. The ten-second intervals count pressure whenever an upright zombie or crawler is within 2.25 m. A gap in pressure still counts if the nearest body is on the ground and cannot crawl. Each mode repeats the first layout and verifies its complete event list and final pose.

Use `TRACE=1` for trajectories, `INPUT=1` for fixed movement commands and `REPLAY=1` for a reset and exact pose comparison on the first layout. Modes include `quiet` for silenced reception, `shuffle` for a new personality draw, `short` for the short forecast, `walk` for the original gait, `raw` for no stride gates, `independent` for no group turn policy, `fixed` for mixed hands without selection or lunges and `oldhands` for the old reflexes. See [the test runner](../web/training/hunt-yard.mjs) for the exact combinations. For new model choices, rotate the validation seeds and reserve a new test set.

To reproduce the [Wild rush](../evidence/hunt/Join_the_rush.mp4) with Chrome, FFmpeg and ffprobe, run the following from `web/`. The [recorder](../web/scripts/surge-film.mjs) starts its own Vite server. Set `CHROME` to your browser executable if needed.

```sh
WINDOWS=1 node scripts/surge-film.mjs ../scratch/wild-film results/Join_the_rush.mp4 results/window-record.json
```

The recorder runs each side separately and matches the starting poses, personalities, speed readings, pair links, last pace choices, HP and contacts to the replay. Each frame advances the physics by 20 ms. The [log](../evidence/hunt/Join_the_rush.json) lists both sets of contacts. For the earlier continuous timing experiment, leave `WINDOWS` unset and run `node scripts/surge-film.mjs ../scratch/earlier-film results/Yard_surges.mp4 results/surge-record.json`.

To film the two hoodie assignments, use `npm run hunt:swap` from `web/` on a machine with Chrome, FFmpeg and ffprobe. `CHROME` can point to the Chromium headless shell. The recorder draws 200 frames per side at 25 fps, checks the starting positions and role orders, and checks the four damage events at their solver times before combining the streams. [The log](../evidence/hunt/Role_swap.mp4.json) includes each query, the four roles, contact times and final HP.

For the [four-way clip](../evidence/hunt/Four_attacks.mp4), start the preview server and run `npm run hunt:attacks -- results/Four_attacks.mp4` in `web/`. Chrome, FFmpeg and ffprobe are required. [The recorder](../web/scripts/contact-film.mjs) uses the normal viewer, one camera rotation across all four panels, a common starting pose and matching player commands with defence off. It compares every event with a fresh Node run and checks HP on every sampled frame. The [log](../evidence/hunt/Four_attacks.mp4.json) records all four event lists and the movie frames chosen for the pauses. Playback advances 20 ms of simulated time per frame at 25 fps between pauses. For a highlighted contact, the clock gives the 5 ms solver time and the pose is at the end of that control step.

With the preview server running, use `npm run test:hunt:yard-surges` from `web/` to compare the live worker to the saved **Join the rush** replay. This checks the decision times, approach speeds and contacts from two starts, along with the controls for following a pair through its first hit on desktop and phone layouts.

The browser check uses a temporary, separate headless Chrome profile. Run `npm run build`, start `npm run preview` and, in a second terminal in the same directory, run `HUNT_SCALE=1 npm run test:hunt:live`. Set `CHROME` to a local Chromium executable if needed. This checks the four-way attack viewer, event stepping, role counts, hidden tags, full-screen replay, sound, silencing, phone and desktop layouts, all four master links, and the 6,000-zombie setting. To film the simulation, run `npm run hunt:film -- ../scratch/pack-film results/Pack_hunt.mp4` with Chrome, FFmpeg and ffprobe installed. Each caption is checked against the rendered browser run. `TAKE=bite` limits capture to one clip. `REUSE=1` resumes after an interrupted render with the same code and assets. Start a fresh capture after changing any model.
