# Training a pack

Everything runs locally. This series used the M6 Mac mini, Python 3.12, PyTorch on MPS for PPO, CPU PyTorch for the small predictors, Node 26 and MuJoCo 4.2.0. The player, contacts and guard in the physical experiments are the ones used by the browser. All training and evaluation routes are synthetic.

## Run a second experiment

Start at the repository root on the training host. Use a fresh checkout or worktree for exports. The exporters update TypeScript, parity fixtures and evidence files in that checkout. The commands below reuse the checked-in body models. No external model download is required.

```sh
npm --prefix web ci
npm --prefix web run sync
(cd train && uv sync --frozen && zsh zfast/build.sh && .venv/bin/python -m hunt.check_rush)
mkdir -p scratch web/results
npm --prefix web run hunt:seeds -- results/initial
```

The last command writes the exact live parameters, including any selected styles and special lunges. It rejects a changed vector under an existing name. To continue an existing skill, choose an unused run directory and start from those weights. For example, these commands train the mixed hands for another 24 generations and start a fresh social optimiser.

```sh
(cd web && JOBS=4 GENS=24 SEED=793173 node training/attack-learn.mjs results/second results/initial/attack.json)
train/.venv/bin/python train/hunt/train.py scratch/second --init web/results/initial/steering.json --updates 400
```

For the other PyTorch models, pass `--init web/results/initial/approach.json`, `trail.json` or `strike.json` to the corresponding trainer with its normal dataset and a new output folder. The JavaScript searches accept an initial JSON file as their last positional argument. For a lunge it follows the body name. Use `resume` instead to restore the saved evolutionary optimiser, generation and settings after interruption. Retain the same `STYLE` for a style run. The social trainer uses `--resume`.

A PPO run takes an actor, the critic and their normalisation statistics. To start another course with the saved flat-floor actor, run the following in `train/`. The script starts a new schedule with fresh optimiser state. Use the matching family of bodies.

```sh
RUN=second_rush INIT=runs/keep/hunt_rush_48M.pt THREADS=4 zsh hunt/rush.zsh
```

For an interrupted PPO run, use the original `zfast.ppo` command with its original run name, parameters, device and `--resume`. Keep the old directory for this case. A model trained on a different GPU backend or with different native library versions can follow a different path. Validate the exported policy on the paired tasks before adopting it.

## How the models fit together

| Decision | Source | Frequency and limits |
| --- | --- | --- |
| Effort, turn and call | [Shared recurrent graph](../web/src/huntNet.ts) | 5 Hz in the physical pool. Local neighbour messages and a private state for each zombie. |
| Response to a call at distance | [Rally](../web/src/rally.ts) | Updates following the reduced crowd's observations. Compare the same seeds with reception muted. |
| Risk and short lead | [Approach](../web/src/approach.ts) | Observed pose, motion, clearance and nearby occupancy. Separate risk and displacement heads. |
| Longer interception | [Trail](../web/src/trail.ts) and [branch predictor](../web/src/escapeNet.ts) | Clever pursuers remember visible motion. Breaking line of sight clears history. |
| Pace and clearance | [Stride](../web/src/stride.ts) and [group turns](../web/src/pincer.ts) | Individual speed limits, route clearance and fall recovery stay active. Group turns need nearby activity. |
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

### Contact styles

The posture trainers use all 21 bodies outside the five specialist cases. The router decides the hands throughout the trial. Calibrate on four groups of related bodies using separate starts. A group must benefit on the target behaviour and the total reward, with small losses allowed on hit rate and balance. A style that fails those checks keeps its original attack.

```sh
(
  cd web
  STYLE=aggressive PAIRS=14 REPS=24 VALID=504 GENS=144 node training/style-learn.mjs results/rend1
  STYLE=boisterous PAIRS=12 REPS=21 VALID=504 GENS=120 node training/style-learn.mjs results/hook1
  node training/style-check.mjs results/rend1 results/rend1/calibration.json
  node training/style-check.mjs results/hook1 results/hook1/calibration.json
  node training/style-export.mjs results/styles.json results/rend1 results/hook1
)
```

### Recheck a release

Use Node 26 in `web/`, after synchronising assets. The examples keep reports in `web/results/`. Each movement test averages guard-on and guard-off variants of the same start before resampling, if both are present. The paired reports use 2,000 resamples of complete trials. The intervals describe synthetic scenarios. They do not predict the odds against a particular human player.

```sh
cd web
npm run test:hunt
node training/hunt-duel.mjs results/duels.json
node training/hunt-contact.mjs results/contact.json
node training/hunt-lane.mjs results/roles.json 24 6916031
GUARD=both REPLAY=2 MODES=baseline,hunt node training/hunt-yard.mjs results/yard.jsonl 128 7600001
node training/hunt-report.mjs results/yard.jsonl results/yard.json
CAST=all GUARD=both REPLAY=1 MODES=baseline,hunt node training/hunt-yard.mjs results/cast.jsonl 64 7800001
node training/hunt-report.mjs results/cast.jsonl results/cast.json
node training/hunt-district.mjs results/district.json 1000,6000 12
```

Use `TRACE=1` for trajectories, `INPUT=1` for fixed movement commands and `REPLAY=1` for a reset and exact pose comparison on the first layout. Modes include `quiet` for silenced reception, `shuffle` for a new personality draw, `short` for the short forecast, `walk` for the original gait, `raw` for no stride gates, `independent` for no group turn policy, `fixed` for mixed hands without selection or lunges and `oldhands` for the old reflexes. See [the test runner](../web/training/hunt-yard.mjs) for the exact combinations. For new model choices, rotate the validation seeds and reserve a new test set.

The browser check uses a temporary, separate headless Chrome profile. Run `npm run build`, start `npm run preview` and, in a second terminal in the same directory, run `HUNT_SCALE=1 npm run test:hunt:live`. Set `CHROME` to a local Chromium executable if needed. This checks role counts, hidden tags, full-screen replay, sound, silencing, phone and desktop layouts, all three master links, and the 6,000-zombie setting.
