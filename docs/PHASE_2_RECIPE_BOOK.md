# Zombie Lab · Phase 2 recipe book

**28 December 2026** · [Handover](../HANDOVER_4.md) · [Scene picker](PHASE_2_EXPERIMENTS.md) · [Original PPO recipes](PHASE_1_RECIPE_BOOK.md) · [Film](../evidence/mobile/Zombie-Lab-Aftershock-Phone.mp4)

Use this book to reproduce an observation, test one change, or make a film. The starting point is Git commit `a690a8ef6583`. The guide and the optional `verify:handover` command are in the following commit.

| I want to… | Go to |
| --- | --- |
| Build a fresh copy, check the server or get back to a known state | [1. Start and recover](#1-start-and-recover-the-lab) |
| Try the player, inspect hands and ankles, pick a camera | [2. Controls](#2-drive-the-player-and-inspect-a-body) |
| Make waves and runners, test a crowd model or measure the cost | [3. Swarms](#3-build-and-measure-a-swarm) |
| See the teenager use a pile, a block or moving teammates | [4. Climbing](#4-read-the-climbing-experiments) |
| Rank the 28 crowd settings at the wall | [5. Platform](#5-compare-the-high-platform-packs) |
| Run through a crowd and separate the effects of sprinting | [6. Sprint](#6-run-the-teenager-through-a-pack) |
| Train a new hand, sprint, crowd or walking policy | [7. Training](#7-train-without-overwriting-a-winner) |
| Capture a comparison or rebuild Aftershock | [8. Film](#8-film-and-export-for-a-phone) |
| Check the release, investigate failures or hand off a run | [9. Verification](#9-verify-the-release) |

All shell blocks start at the repository root unless specified. They use zsh on macOS. A leading `(` runs directory changes inside a subshell. A command that saves output under `scratch/` assumes the setup step has created it. The long simulations are optional. The stored results are available immediately.

## 1. Start and recover the lab

### Existing machine

```sh
cd /Users/tom/CLAUDE/zombies
git status -sb
df -h .
mkdir -p scratch
lsof -nP -iTCP:4173 -sTCP:LISTEN
```

If there is already a listener, open [the lab](http://localhost:4173/) or [the horde](http://localhost:4173/horde.html?fight&defend&attention&footing&variety&student&seed=972&view=close). If this is the previously built checkout and no one is serving it, run `npm --prefix web run preview`. Leave that terminal running. The server uses a strict port. Stop only a process you started.

### Fresh checkout

The tested toolchain was macOS on Apple silicon, Node 26.0.0, npm 11.12.1, Vite 8.4.6 and MuJoCo 4.2.0. The training and test scripts import TypeScript directly in Node. An older Node without native type stripping cannot run those commands. A web build needs neither Torch nor native MuJoCo.

```sh
node --version
npm --version
mkdir -p scratch
npm --prefix web ci
npm --prefix web run build
npm --prefix web run verify:handover
npm --prefix web run preview
```

Expect 12 visible controllers, six hidden, default `family_preview`, 11 rigs and 11 characters. The sync step rebuilds `web/public/lab` from the fitted models, spec and exported bundles. Check `web/public/lab/manifest.json` if the roster changes. A fallback to the original GLB means a fitted file is missing. Fix the source before assessing the skin.

- **Production preview** serves `web/dist` on 4173. A fresh build followed by a reload updates it.
- **Development** uses `npm --prefix web run dev` and [port 5173](http://localhost:5173/horde.html?seed=8). The film and measurement tools create their own temporary Vite servers.
- **Separate run** for a change that should leave the open lab alone. Create a new directory and branch with unique names. The commands below put a second working tree beside the first and leave both on disk. Change ports for a second preview.

```sh
git worktree add -b experiment/teen-approach ../zombies-approach HEAD
(
  cd ../zombies-approach || exit 1
  npm --prefix web ci
  npm --prefix web run build
  cd web || exit 1
  ./node_modules/.bin/vite preview --port 4183 --strictPort
)
```

To inspect the frozen scene without changing any current files, use `git worktree add --detach ../zombies-baseline a690a8ef6583` and build there. That first commit predates the verification helper. For a limited recovery, compare `git diff a690a8ef6583 -- web/public/teen-steer.json`, copy a reference into `scratch/` with `git show a690a8ef6583:web/public/teen-steer.json > scratch/steer-reference.json` and inspect it. Restore a complete matching policy, source and report set together when accepting a rollback.

**Space.** Check `du -sh .git web/dist web/public/lab train/runs evidence/mobile evidence/showcase` first. Give scratch runs unique names. The original project also has a large local training library and motion-study folder. Preserve `train/runs/keep`, source models, accepted checkpoints, original sound files, the matching audio continuation files and finished films. Check `git status --short --ignored` before treating anything as disposable. A new checkout contains both Aftershock MP4s, the edit and source audio. Raw shot videos, the night footage and most experiment clips remain on the original disk.

## 2. Drive the player and inspect a body

[Full pursuit](http://localhost:4173/horde.html?fight&defend&attention&footing&variety&student&seed=972&view=close) · [Attack without auto-defence](http://localhost:4173/horde.html?fight&attention&footing&variety&student&seed=972&view=close) · [Footing](http://localhost:4173/horde.html?footing&seed=1019&view=close) · [Solo](http://localhost:4173/)

In the full chase, let the pilot move first. Then hold WASD and Shift to run. Release movement for the pilot to resume. Tap **Q** just before a strike to parry or **E** to shove. Test the same approach with automatic defence removed. Compare damage, impulse and time in contact. A changed player route can change all later encounters.

| Context | Controls |
| --- | --- |
| Horde | Click a physical zombie to follow it. Drag to orbit and scroll to zoom. **1–4** select cameras, **C** cycles, **I** shows information, **H** hides the interface, **Space** pauses. |
| Repeat | **R** repeats this start. **N** samples another. Record the full URL, including the seed, roster, camera, policy and flags. |
| District | **B** shows network tiers. **F** shows local reports, **P** left and right approaches, **V** wave paths and pressure when available. **J** changes the step camera in the crossing scene. |
| Platform | **M** opens the 28-setting card. **V** toggles contacts, **L** repeats and **J** toggles support isolation where available. With continuous effort off, hold **Shift** to sprint. **G** toggles continuous effort. |
| Solo | Click to play. **N** changes character. **F** starts on the ground. **V** starts or stops recording. **M** switches skin and collision shapes. These keys have different functions on the horde page. |

Query switches such as `fight`, `raw` and `bare` are present-or-absent flags. `&fight=false` still enables the switch. Remove the key to disable it. Numerical options such as `gain=0` take a value.

### Diagnose a frozen ankle, floppy hand or missing hit

1. Start with the same rig and camera. Inspect the bone, weighted shoe or palm, then the physical part. The foot and toe can move as one while the ankle still rotates. Use [the office-worker trace](../evidence/gaze/ankles.log) and [the hand-on-stone audit](../evidence/gaze/stone.md).
2. Run the relevant checks below. The display constraints are in [skin.ts](../web/src/skin.ts) and [stepIK.ts](../web/src/stepIK.ts). The worker's joint limits come from the fitted body XML. Preserve the contact solver when adjusting appearance.
3. For a missed bite or shove, inspect the contact part, closing velocity, positive normal impulse, cooldown and parry state. Use the [attack report](../evidence/interaction/README.md) and [defence report](../evidence/defense/README.md) for the paired measurements.

```sh
(
  set -e
  cd web
  node tests/eyes.mjs
  node tests/skin.mjs office_worker hoodie_teen
  node --no-wasm-tier-up tests/anatomy.mjs
  node --no-wasm-tier-up tests/gaze.mjs
  node --no-wasm-tier-up tests/interaction.mjs
  node --no-wasm-tier-up tests/defense-horde.mjs
)
```

## 3. Build and measure a swarm

[1,000 with crossings](http://localhost:4173/horde.html?crowd=1000&near=23&seed=7&view=track&handoff&forward&travel&footing&fight&defend&attention&specialists&watch=pair) · [6,000 Wild draw](http://localhost:4173/horde.html?crowd=6000&near=23&seed=81&swarm&waves&strain=draw&view=track&fight&defend&attention&footing&travel&specialists&pulse) · [6,000 Fever](http://localhost:4173/horde.html?crowd=6000&near=23&seed=81&swarm&waves&strain=fever&view=track&fight&defend&attention&footing&travel&specialists&pulse)

Start at 1,000 and keep the same seed. For a contact issue, watch an isolated crossing and then the complete pressure around it. For a pathfinding issue, choose the wide camera and watch both sides of a container. The route graph follows visible corners and traffic costs. A walker can use its last sighting or a peer's report. Inspect its information before adjusting the steering model.

| Parameter or choice | Effect and useful control |
| --- | --- |
| `crowd=1000&near=11` | Eleven articulated slots and 989 reduced walkers. `near` accepts 11, 17 or 23 if at least eleven additional walkers fit. Invalid values fall back to eleven. |
| `swarm&waves` | Uneven groups and arrivals. At 6,000 packs are the default. At 3,000 or more with waves, the yard expands to 148 m unless `compact` is present. |
| `swarm&uniform` | The earlier even-start comparison. Uniform disables wild strains. Use `direct` alone without `swarm` or `strain` to select the original steering. |
| `strain=cell42` / `cell66` / `cell59` | Bursts, Push and Roam. Compare local stops, acceleration, flanking, collisions and the fraction reaching the player. |
| `echo`, `vortex`, `tangle`, `stampede` | Four specialist values for `strain`. `mix`, `fever` and `draw` combine behaviour in different ways. See [wild crowds](../evidence/swarm/wildcards.md). |
| `gain=0` | Turn down the local influence for a comparison. Preserve the chosen strain and layout. The pilot can diverge after first contact. |
| `student`, `specialists`, `full` | Compact family policy, additional compact specialists, and a full-network control. The district enables compact control by default unless `full` is set. |
| `handoff&forward` | Explore transferring a compatible walker into the nearby articulated pool. First-person views can expose the transition. Wide and tracking cameras can inhibit exchanges. |

### Benchmark the whole application

Use this headless Chrome measurement on a quiet Mac. Stop unrelated training first. The harness measures submitted frames and worker activity. A 25 or 50 fps MP4 says nothing about sustained simulation speed. Keep the browser build, zoom, camera, pixel count, player and seed fixed.

```sh
(
  set -e
  cd web
  node scripts/bench-horde.mjs \
    'crowd=1000&near=11&seed=7&view=wide&travel&fight&defend&attention&footing&specialists&warm=3&seconds=30' \
    'crowd=1000&near=23&seed=7&view=wide&travel&fight&defend&attention&footing&specialists&warm=3&seconds=30' \
    > ../scratch/budget.jsonl
)
```

Then try `crowd=6000&near=23&swarm&waves&strain=draw&view=track&seed=81&travel&fight&defend&attention&footing&specialists&seconds=78`. Check `all.sim / all.wall` near 1, `all.fps`, `all.p95`, `all.stalled` and `all.tick.over`. The tick budget is 20 ms. Compare `tick.net`, `tick.solve` and `tick.flow` before choosing an optimisation. Inspect `final` for the crush and `first` for the opening. [Reference output for the two 30-second runs](../evidence/handover/budget.jsonl).

### Separate steering, contact and shoe sliding

```sh
(
  set -e
  cd web
  node tests/swarm-archive.mjs --summary
  node --no-wasm-tier-up tests/crowd-traction.mjs 8 16 500 packs check
  node --no-wasm-tier-up tests/crowd-live-contacts.mjs 7 14 1000 23 strain=stampede strict
  node --no-wasm-tier-up tests/crowd-crossings.mjs 7 20
  node --no-wasm-tier-up tests/crowd-pose-overlap.mjs 1000 30 5
)
```

If the whole body slides after a shove, inspect the velocity carried from the contact correction in [crowdFlow.ts](../web/src/crowdFlow.ts). If the fallen body drifts, inspect [crowdContacts.ts](../web/src/crowdContacts.ts) and [stepOver.ts](../web/src/stepOver.ts). A floor-level body may become a tread. During a transfer the previous support must stay clear until dismount. If the hip and core behave but the shoe slides, inspect [groundStride.ts](../web/src/groundStride.ts). The [traction report](../evidence/traction/README.md) explains the measured trade-offs.

## 4. Read the climbing experiments

Use continuous normal-speed playback to judge balance, then slow the **same start** to identify a plant. Change one input at a time. Use the side camera for clearance and the cutaway for load transfer. A floating skin or a planted palm can look convincing without carrying force.

| Live fixture | Use it for | Matched control |
| --- | --- | --- |
| [48 cm](http://localhost:4173/horde.html?ramp=hands), [51 cm](http://localhost:4173/horde.html?ramp=three), [55 cm](http://localhost:4173/horde.html?ramp=push) | The teenager traverses a gravity-settled pile. The supporting bodies are unpowered. | Add `&bare` to remove the pile. Original gait uses `ramp=walk`, `ramp=base51` or `ramp=base55` respectively. |
| [2.05 m](http://localhost:4173/horde.html?ramp=boost) | The left hand reaches the player's ankle with the right foot loaded. | [No pile](http://localhost:4173/horde.html?ramp=boost&bare) and [original gait](http://localhost:4173/horde.html?ramp=base205). |
| [Steep bank](http://localhost:4173/horde.html?ramp=bank), [five slopes](http://localhost:4173/horde.html?ramp=five), [high brace](http://localhost:4173/horde.html?ramp=hold) | Examine when the hand takes weight and the feet reach the top. | Use **Disable trained arms** on the same geometry. |
| [Double brace](http://localhost:4173/horde.html?ramp=steady), [backstep](http://localhost:4173/horde.html?ramp=catch) | Compare brief positive rises with how much height the whole sequence retains. | Add `&bare` for the arm control on a bank. |
| [Eleven powered bodies](http://localhost:4173/horde.html?ramp=live&focus), [keep balance](http://localhost:4173/horde.html?ramp=balance&focus) | Look for the feet loading different walkers. **Focus** changes what is drawn. | The `-bare` test variants compare the original motor response. |

**Why the controls differ.** [climbRuns.ts](../web/src/climbRuns.ts) maps links to the correct class and JSON. [BodyRamp](../web/src/bodyRamp.ts) can remove the resting pile. [Incline](../web/src/incline.ts) keeps the geometry for the arm control. [ActiveClimb](../web/src/activeClimb.ts) keeps the powered cast. In the browser URL use `&bare`. The test runner writes the suffix `-bare` instead.

### Check an alleged climb

- Measure contact at the 200 Hz solver rate. At 50 Hz a brief touch may fall between output frames. Find who is on top, what part carries weight, force as a fraction of that actor's body weight and whether it persists.
- A body-to-body support edge in [bodyStack.ts](../web/src/bodyStack.ts) requires at least 15% load and 8 cm vertical hip separation for three qualifying 50 Hz samples. A foot step additionally needs an upright walker and a loaded sole. A long chain can run sideways.
- `stack.teenPeak` is hip gain above the teenager's own standing reference while a sole carries weight. Zero can include a good plant below standing height. Use `teenBases` and `footTime` too. The broader pack report uses its own sustained lower-body threshold for rises above 8.5 cm.
- Require positive normal force on the player for a touch. A supported touch requires concurrent support. Upright hips above and inside the deck determine arrival. A hand above the edge or a frame of apparent contact is insufficient evidence.

### Replay the hand catch and recovery

[Hand catch](http://localhost:4173/horde.html?platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&clutch&catchHand&loads&supports&loop&view=track&pan=-1.61&look=-.65,.25&tilt=.13&zoom=.49) · [Regain footing](http://localhost:4173/horde.html?platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&clutch&replant&loads&supports&loop&view=track&pan=-1.61&look=-.65,.25&tilt=.13&zoom=.49)

```sh
(
  set -e
  cd web
  node --no-wasm-tier-up training/step-trace.mjs tangle-palm \
    '{"begin":7,"end":13,"every":5}' > ../scratch/loads.jsonl
  node --no-wasm-tier-up tests/siege-load.mjs > ../scratch/support-tests.log
)
tail -1 scratch/loads.jsonl | python3 -c '
import json, sys
r = json.load(sys.stdin)
print(r["start"], r["peak"], r.get("hit"))
for c in r["chain"]:
    if c["span"] >= 0.1:
        print(c["tag"], c["start"], c["end"], c["rise"])
'
```

Expect start `2244618747`, the left foot on body 15's right shin and roughly 0.333 m rise. The peak in the 50 Hz report is at 8.48 s and the solver-rate maximum at 8.485 s. A `null` hit is correct. The time filter limits recorded detail. The simulation still begins at reset. Repeat with `tangle-regain` to compare the earlier hand catch. The original audit is in [replant-check.jsonl](../evidence/siege/replant-check.jsonl).

## 5. Compare the high-platform packs

All actors in these trials have powered joints. The player stays on the 2.90 m deck. Select **Pile-up** or open [Stampede](http://localhost:4173/horde.html?platform&siege&rigs=23&dense&mixed&brace&senseFeet&strain=stampede&seed=4420697&view=track&loads&loop) and [#59 · Roam](http://localhost:4173/horde.html?platform&siege&rigs=23&dense&mixed&brace&senseFeet&strain=cell59&seed=4420697&view=track&loads&loop). Match the motor policy and roster before attributing differences to the crowd.

| Flag or panel name | Meaning |
| --- | --- |
| `platform&siege` | Powered platform trial. `rigs=11`, `23` or `47`. `dense` requests a close start. `press` selects a different formation. |
| `raw23` / `lift23` | Original and Lift on the standard 23. Browser switches are `raw` and the default Siege motor choice respectively. |
| `brace23` / `mixed23` | Brace on standard or mixed 23. The mixed roster has five crawlers and two giants. Add `brace` or `brace&mixed`. |
| `footing23` / `grounding23` | Same two rosters with `brace&senseFeet`. Use `mixed` for `grounding23`. |
| `direct` / `packs` | CLI model names. In a Siege URL, `direct` disables pack steering. Omit both `direct` and `strain` for Packs. |
| `loads`, `supports`, `loop` | Show contacts, isolate support bodies when available, repeat. Use **J** to check the wider context. |

### A quick matched pair

```sh
(
  set -e
  cd web
  node --no-wasm-tier-up training/siege-panel.mjs \
    '{"groups":["grounding23"],"models":["stampede","cell59"],"first":4420697,"count":1,"threads":1}' \
    > ../scratch/pair.jsonl
  node --no-wasm-tier-up training/chain-trace.mjs \
    grounding23/4420697/stampede grounding23/4420697/cell59 \
    > ../scratch/chain.jsonl
)
python3 - <<'PY'
import json
rows = [json.loads(line) for line in open('scratch/pair.jsonl')]
assert len(rows) == 2 and len({r['start'] for r in rows}) == 1
for r in rows:
    print(r['mode'], r['start'], r['stack']['peak'], r['touch'], r['deckTime'])
PY
```

Both starts should read `811499929`. Stampede makes a five-body support chain and Roam reaches three. Neither gets the player. Look in `chain.jsonl` for the actual body IDs and heights. An array of IDs alone says nothing about whether a chain supports an upright walker.

### Reproduce the larger panel

The cheap check is `(cd web && node training/siege-report.mjs --check)`. It recomputes the [table](../evidence/siege/pack-comparison.md) from the saved rows, validates the exact starting configurations and compares both the Markdown and the in-app card.

For a **new simulation** of all 2,016 trials use the following. Start with one layout and two models if time is limited. This is a substantial CPU job. The default schedule is 12 seeds beginning at 4013553, spaced 50893 apart, 15 s each.

```sh
(
  set -e
  cd web
  node --no-wasm-tier-up training/siege-panel.mjs \
    '{"groups":["brace23","mixed23","grounding23","footing23","lift23","raw23"],"threads":4}' \
    > ../scratch/panel.jsonl
)
python3 - <<'PY'
import json, collections
rows = [json.loads(s) for s in open("scratch/panel.jsonl")]
assert len(rows) == len({(x["tag"], x["mode"], x["seed"]) for x in rows}) == 2016
starts = collections.defaultdict(set)
for x in rows:
    starts[(tuple(x["assembly"]), x["seed"])].add(x["start"])
assert len(starts) == 24 and all(len(a) == 1 for a in starts.values())
for name in sorted({x["tag"] for x in rows}):
    a = [x for x in rows if x["tag"] == name]
    print(name, len(a), sum(x["stack"]["peak"] >= 4 for x in a),
          sum(x["touch"] is not None for x in a), sum(x["deckTime"] > 0 for x in a))
PY
```

Workers finish out of order. Compare rows by group, mode and seed. The original data is split into [three Brace groups](../evidence/siege/paired-brace.jsonl), [Lift and Original](../evidence/siege/paired-walk.jsonl) and [footing23](../evidence/siege/footing23.jsonl). The old `footing23` data has an implicit tag. The report handles that historical convention. The baseline has zero touches and zero deck arrivals. Investigate any new hit at solver rate.

## 6. Run the teenager through a pack

[Steer](http://localhost:4173/horde.html?platform&siege&surge&field&drive&pace&style=steer&rigs=23&seed=31274193&strain=cell42&view=close&who=5&pan=-.39&tilt=.55&zoom=1.15&loads&loop) · [Matched walk](http://localhost:4173/horde.html?platform&siege&surge&field&drive&pace&style=steer&rigs=23&seed=31274193&strain=cell42&view=close&who=5&pan=-.39&tilt=.55&zoom=1.15&loads&loop&walk) · [Tuck through](http://localhost:4173/horde.html?platform&siege&surge&field&drive&pace&style=tuck&rigs=23&seed=31213645&strain=cell42&view=close&who=5&pan=-.46&tilt=.76&zoom=1.22&loads&loop) · [Flow in Aftershock](http://localhost:4173/horde.html?platform&siege&surge&field&drive&pace&style=flow&rigs=23&seed=31107686&strain=cell42&view=close&who=5&pan=-.46&tilt=.76&zoom=1.22&loads&loop)

`surge&field` gives the teenager a run-up from the back. Leave `surge` and `field` in the URL and add `walk` for the control. Removing the runner setup can change the starting positions. For the in-pack experiment use the ordinary shuffled start with `burst` or `meter`. In the lab, turn off continuous sprint with **G** and hold **Shift** for an individual burst.

```sh
(
  set -e
  cd web
  node --no-wasm-tier-up training/surge-compare.mjs \
    '{"sizes":[23],"models":["cell42"],"seeds":[31274193],"threads":1,"field":true,"dense":false,"seconds":9,"pace":"pace2","weights":"trafficH"}' \
    > ../scratch/steer.jsonl
)
python3 - <<'PY'
import json
r = json.load(open("scratch/steer.jsonl"))
for key in ["on", "off"]:
    a = r[key]
    print(key, r["start"], round(a["peak"], 2), round(a["moved"], 2),
          a["passed"], a["scatter"], a["down"])
PY
```

| Replayed seed 31274193 | Start | Peak m/s | Advance m | Passed | Sideways | Fell |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Steer | 776253369 | 2.34 | 7.50 | 5 | 2 | No |
| Walk | 776253369 | 0.84 | 1.51 | 0 | 0 | No |

This is a selected success. The [144-run comparison](../evidence/surge/comparison.md) reports a 78.5% fall rate for Steer. The pass count can include a walker already down. The sideways score counts an initially upright contact recipient moving at least 22 cm within 0.85 s. The contact itself requires 6 N·s of outward impulse. Add `"detail":true` to inspect actual contact recipients and signed impulses.

| Profile | CLI training record | Runtime weights |
| --- | --- | --- |
| Sprint | `trafficB` | `teen-drive.json` |
| Tuck through | `trafficF` | `teen-tuck.json` |
| Flow | `trafficG` | `teen-flow.json` |
| Steer | `trafficH` | `teen-steer.json` |

The speed controller is `pace2` → `teen-pace.json`. Change only `weights` for a same-start comparison. Test other layouts as well as this chosen run. To reconstruct one pair in the [28-pack sprint panel](../evidence/surge/platform-28.md), use the following. The runner begins among the other zombies, with ordinary Transfer and foot feedback.

```sh
(
  cd web || exit 1
  node --no-wasm-tier-up training/surge-compare.mjs \
    '{"sizes":[23],"models":["direct"],"seeds":[4013553],"threads":1,"field":false,"dense":true,"seconds":15,"pace":"pace2","weights":"trafficG","reserve":true,"fit":"tangle-mantle","mixed":true,"senseFeet":true,"brace":true,"detail":true}' \
    > ../scratch/inside.jsonl
)
```

Use `node training/surge-report.mjs --check` and `node training/surge-platform.mjs --check` from `web` to recover the stored summaries. The first groups comparisons by layout, keeping the six conditions together when estimating uncertainty. The second validates all 336 reset fingerprints against the mixed pack comparison.

## 7. Train without overwriting a winner

Choose the smallest controller that can change the behaviour. Local turn decisions belong in the swarm model. A bad step after a shoulder impact belongs in the sprint controller. A slipping palm belongs in the climb and support path. Use a new full locomotion policy when the underlying gait or recovery is the problem.

Run new fits under unique names. The examples below are **short installation checks**. They create disposable weights, never register them in the browser, and are deliberately too short for judging a model. The guard against an existing file prevents accidental reuse. Pick a new name for a second run.

### A. Evolve a crowd model and a novelty archive

This is the lightest standalone training path. The shared policy controls local preferences. The same walkers still use the route graph, contact rules and terrain. The archive preserves several measured kinds of movement. Fresh starts test whether an apparent novelty recurs.

```sh
(
  set -eu
  mkdir -p scratch
  work=$(mktemp -d "$PWD/scratch/swarm.XXXXXX")
  scripts="$PWD/web/training"
  cd "$work"
  node "$scripts/swarm-learn.mjs" rebound \
    '{"wild":"stampede","shocks":true,"threads":3,"iters":4,"pairs":4,"seed":170453}' > rebound.log
  node "$scripts/swarm-diversity.mjs" scout \
    '{"seed":784201,"threads":3,"iters":4,"size":12}' > scout.log
  node "$scripts/measure-archive.mjs" results/scout.json 3 3 > scout-panel.jsonl
  wc -l scout-panel.jsonl
  printf '%s\n' "$work"
)
```

The clean run wrote 42 comparison rows across three starts. The first command trains a single pressure model. The second conducts an independent archive search. The last scores the archive alongside four specialists. [Swarm training notes](../evidence/swarm/reproduce.md) give the longer experiments and [the independent selection panel](../evidence/swarm/wildcards.md) explains the 19 shipped variants.

- `swarm-learn.mjs` saves its best development checkpoint in `results/NAME.json` below **the current working directory**. Other trainers below resolve paths relative to their source files. Keep that distinction when using a different machine.
- Look at [shock-arena.mjs](../web/training/shock-arena.mjs) for directed impacts, [wild-arena.mjs](../web/training/wild-arena.mjs) for specialist rewards, [fever-arena.mjs](../web/training/fever-arena.mjs) for blending and [swarm-diversity.mjs](../web/training/swarm-diversity.mjs) for the archive. Vary layouts and escape paths together for both sides of a comparison.
- Preserve differences in projected arrival time, stops and restarts, changes in approach direction and successive shoves. Check distance gained, pressure, falls and actors stuck at obstacles alongside them. A chain triggered by overlap correction is a measurement failure.
- The Mac mini previously ran the standalone Node jobs. On a second machine, use the same checkout and Node version, confirm its current load and free space, and run the block from the project root. Copy back the run configuration, checkpoint, log and panel. Training can finish after the best generation, so retain both file and log. No online inference service is needed.

### B. Add a hand-support response

```sh
(
  set -eu
  cd web
  test ! -e ../evidence/siege/probe-palm.json
  cfg=$(node -p "JSON.stringify({...require('../evidence/siege/tangle-palm.json').training,threads:2,pop:6,gens:1})")
  node --no-wasm-tier-up training/clutch.mjs probe-palm "$cfg" > ../scratch/climb.log
  node --no-wasm-tier-up training/step-trace.mjs probe-palm '{"end":13}' > ../scratch/probe.json
  tail -1 ../scratch/climb.log
)
```

The last line should include `"verified":true`. The fitter can branch from a saved solver state just before a sensor activates. The learned response sees local measurements. The training routine checks the winning branch and the step trace reruns from the floor. A verified branch can still be a poor controller on a new start.

| Stored fit in `evidence/siege/` | Source | What it adds |
| --- | --- | --- |
| `tangle-vault` | Base motor policy | First rise-sensitive intervention, Teen step |
| `tangle-spring` | Vault | Stronger high reach |
| `tangle-mantle` | Spring | Transfer onto the next support |
| `tangle-group` | Mantle | Nearby walkers react to sensed rise |
| `tangle-balance` | Group | Intermediate balance adjustment |
| `tangle-regain` | Balance | Hand catch after loading two feet |
| `tangle-palm` | Regain | Response to palm pressure, Regain footing |

The saved `training` object specifies the seed, assembly, search size, gate and source. For a full reproduction keep those values and select a unique output name. For a new study choose **several starts before fitting**. `clutch.mjs` specialises one configuration at a time. Multiplying its generations on the same seed will not test transfer. [prospects.mjs](../web/training/prospects.mjs) can sample candidate layouts. Record any filter such as requiring a crawler directly ahead.

To test transfer, use [siege.mjs](../web/training/siege.mjs) from the same initial positions with the extra layer present and absent. The following two quick runs are **eleven-body** probes. The 23-body version also needs the same `assembly` array as the saved fit.

```sh
(
  set -e
  cd web
  node --no-wasm-tier-up training/siege.mjs \
    '{"models":["tangle"],"seeds":[51078109],"dense":true,"policy":"platform","brace":true,"seconds":15,"threads":1}' \
    > ../scratch/start-default.jsonl
  node --no-wasm-tier-up training/siege.mjs \
    '{"models":["tangle"],"seeds":[51078109],"dense":true,"policy":"platform","brace":true,"seconds":15,"threads":1,"fit":"tangle-palm"}' \
    > ../scratch/start-fit.jsonl
)
```

Check the fingerprint first, then sustained sole load, `stack.teenPeak`, change of base, hand interval, release and recovery. Include runs with no qualifying step. For the uneven bank use the independent [bank evaluation protocol](../evidence/palms/BANKS.md#reproduction). For resting bodies use the controls in [the pile report](../evidence/reach/README.md). Do not mix those outcomes into the powered pack counts.

### C. Fit sprint steering

```sh
(
  set -eu
  cd web
  test ! -e ../evidence/surge/probe-steer.json
  cfg=$(node -p "JSON.stringify({...require('../evidence/surge/trafficH.json').args,threads:2,pop:6,reps:2,iters:1,ticks:160})")
  node --no-wasm-tier-up training/traffic-fit.mjs probe-steer "$cfg" > ../scratch/fit.log
  node --no-wasm-tier-up training/surge-compare.mjs \
    '{"sizes":[23],"models":["cell42"],"seeds":[31274193],"threads":1,"field":true,"dense":false,"seconds":9,"pace":"pace2","weights":"probe-steer"}' \
    > ../scratch/probe-steer.jsonl
)
```

This takes the Steer recipe, initialises from Flow and adds the steering outputs. The short fit includes a fixed development panel. A useful training run needs enough ticks to see the fall and recovery. The saved [Steer search](../evidence/surge/trafficH.json) used 450 ticks, 42 generations, 15 candidates and six cases per generation plus its selection evaluations. Evaluate the admitted model separately on the same nine-second trials as the control. Compare movement after the first hit alongside passing, lateral impulse, air time, upright time, head-first collision and final posture.

On a laptop, start with one or two worker threads for full-body runs. Increase after checking memory and elapsed time. The [worker start guard](../web/training/startup.mjs) serialises MuJoCo initialisation before the jobs run independently. Several trainers at once can compete for solver memory. Keep timing benchmarks separate.

### D. Rebuild the native trainer and test a walking checkpoint

The tested native setup used Apple silicon, Python 3.12.13, uv, the locked MuJoCo 4.2.0 package and Apple command line tools. [build.sh](../train/zfast/build.sh) uses a macOS dynamic library and its install name. It needs the environment under `train/.venv`. Rebuild after moving the checkout or changing `zenv.c`.

```sh
(
  set -e
  cd train
  uv sync --frozen
  zsh zfast/build.sh
  .venv/bin/python -m zfast.check_env office_worker one_arm legless bloated_giant
  .venv/bin/python ../web/tests/parity_trainer.py
)
```

The last check should say **all 18 runs agree with the training environment**. The three implementations are [zenv.c](../train/zfast/zenv.c), [core.py](../train/zlab/core.py) and [sim.ts](../web/src/sim.ts). Keep observation layout, motor limits, action filtering, strength, limp, falling and recovery consistent. If disk space is tight, `uv sync --frozen --no-cache` installs the locked dependencies without retaining a second download cache.

For a bounded one-update check, run the following from the root. It creates a fresh checkpoint and evaluates the teenager over 20 real falls. The small training step tests the machinery. It does not establish an improvement.

```sh
(
  set -eu
  cd train
  test ! -e runs/probe_walk
  .venv/bin/python -m zfast.ppo --run probe_walk --init runs/keep/final2_40M.pt \
    --bodies office_worker,nurse,builder,hoodie_teen,farmer,hoodie_premium \
    --envs 192 --threads 2 --torch-threads 1 --horizon 32 --steps 6144 --seed 81
  test -s runs/probe_walk/latest.pt
  zsh trial.sh runs/probe_walk/latest.pt "hoodie_teen" --speed 0.7 --neck 0.3 --lurch 0.5
)
```

For a longer run, use a fresh run name and an explicit step budget. `zsh start.sh NAME ...` writes `runs/NAME.log` and `runs/NAME.pid`. Inspect the PID and the command before signalling it. To stop a training process cleanly, set `"stop":true` in its existing `runs/NAME/control.json`, preserving any other fields. Check the log and `latest.pt`. `--init` starts a new step count. `--resume` continues an existing checkpoint with its optimiser and previous step count. Keep the same body set and provide a total step target beyond the saved count.

The six standard bodies share a network. Judge **all six** before accepting a new family checkpoint. Use [the checkpoint table](../HANDOVER_4.md#checkpoints-and-model-ownership) and [the overnight recipes](PHASE_1_RECIPE_BOOK.md) for the specialist bodies, recovery power, walking bumps and known failed approaches. [Distillation](../evidence/student/README.md#reproduce) is an independent pass. Changing the teacher can invalidate the compact policy even if its dimensions are unchanged.

### E. Promote a candidate deliberately

First save the input checkpoint, exact flags, training and held-out seeds, original and candidate reports, sensor ablations and matching clip. In a separate working tree, inspect the source-to-export mapping. The training search output is never hot-loaded into the user's running lab.

| Component | Comparison command from `web` | What a deliberate publish changes |
| --- | --- | --- |
| Teacher PPO | `zsh trial.sh` from `train`, then native parity and browser acceptance | `zfast.export` writes a named bundle. `--make-current` also replaces the default. Retain the body XML, context defaults and policy ID used by the reviewed model. |
| Compact specialist nets | `node scripts/export-specialists.mjs --check` | Without `--check` writes `public/specialists.json` |
| Resting pile and reach | `node scripts/export-teen.mjs --check` | Writes `public/ramps.json` without the check flag |
| Active supports | `node scripts/export-active.mjs --check`, again with `--balance` | Writes the selected `active-*.json` file without the check flag |
| Sprint and pack climbing | `node scripts/export-surge.mjs` and `node scripts/export-traffic.mjs` | These compare by default. Only `--install` writes the mapped `teen-*.json` assets. |
| Flock and waves | `node training/swarm-export.mjs --check` and again with `--model=pack-a` | Without `--check` regenerates the corresponding TypeScript weight module |
| Experts and numbered variants | `node training/wild-export.mjs --check` and `node training/variant-export.mjs --check` | Without `--check` regenerates the expert, gating or variant modules |
| Comparison cards | `node training/siege-report.mjs --check` and `node training/surge-platform.mjs --check` | Without `--check` rewrites the stored summaries and in-app comparison JSON |

Point the exporter at the accepted result and rerun the controls before committing it. Browser selection is defined in [roster.ts](../web/src/roster.ts). A new visible name can change which controller is preferred. Keep experimental bundles hidden until reviewed. For a new checkpoint under `train/runs/keep` add its exact path to the allowlist in [the ignore file](../.gitignore). Confirm the saved bundle, training copy and all fitted XML still match. Rebuild after export.

## 8. Film and export for a phone

### One live experiment, no overlays

[film-horde.mjs](../web/scripts/film-horde.mjs) launches a temporary browser profile. It captures the scene at fixed steps and feeds FFmpeg directly. For a clean picture leave off analysis flags such as `loads`, `meters`, `pulse`, `signals`, `label` and `trace`. The following uses the teenager's live Flow run. It produces a silent, eight-second H.264 clip.

```sh
(
  set -e
  cd web
  node scripts/film-horde.mjs ../scratch/flow.mp4 \
    'node&platform&siege&surge&rigs=23&field&pace&style=flow&strain=cell42&seed=31107686&view=close&who=5&pan=-.46&tilt=.76&zoom=1.22&frames=200&hd'
)
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,duration -of compact scratch/flow.mp4
```

- Default is 25 fps and 960 × 540. `hd` gives 1280 × 720. At 25 fps, 200 frames represent eight seconds on screen.
- For the **same camera and start** append `&walk` to the sprint query and write `../scratch/walk.mp4`. For a contact close-up use `start=2.6&frames=100&slow` in place of `frames=200`. At half speed those four screen seconds show two simulation seconds.
- `fps50` records real time at 50 fps. `rate=2` doubles speed. The renderer rejects combining `slow` with higher rates or `fps50`.
- Use `node` for the articulated Node route. For a large district use `crowd=1000&near=23&seed=7&view=wide&footing&travel&fight&defend&attention&specialists&frames=250&hd` without `node`. For a bank use `ramp=steady&frames=275&hd`.
- Use an unmodified speed for evaluation. If the point is a measured load, keep a second diagnostic take. Inspect the action at the claimed instant and then play continuously before posting it.

### Rebuild the one-minute cut

[Aftershock phone version](../evidence/mobile/Zombie-Lab-Aftershock-Phone.mp4) · [Master](../evidence/mobile/Zombie-Lab-Aftershock.mp4) · [Shot guide](../evidence/showcase/README.md) · [Camera setups](../evidence/showcase/cuts.json) · [Timeline](../evidence/showcase/timeline.json)

Playback requires no rebuilding. To check the committed MP4s, install FFmpeg and run `python3 evidence/showcase/verify.py`. The test verifies timeline consistency, stream types and durations, MP4 fast start, full decode, the two intentional black intervals and identical encoded sound.

For a rebuild use a spare worktree with the web project built, local Chrome, FFmpeg/ffprobe and the Python environment from section 7. The last two edit commands **replace the two exported films in that checkout**. The master and phone versions both come from the original takes.

```sh
(
  set -e
  cd web
  node scripts/showcase.mjs --serial
  cd ..
  train/.venv/bin/python evidence/showcase/mix.py
  python3 evidence/showcase/edit.py
  python3 evidence/showcase/edit.py --phone
  python3 evidence/showcase/verify.py
)
```

The repository contains the camera and source settings, take metadata, timeline, original sound recordings and finished MP4s. A fresh checkout needs the first command to render the 29 intermediate videos. With the original takes still present, skip that step. For a fast framing test from `web` use `node scripts/showcase.mjs --proof --serial splitHigh`. For one final replacement omit `--proof`. [cinema.ts](../web/src/cinema.ts) handles the camera and grade. [edit.py](../evidence/showcase/edit.py) uses first source frame and exclusive timeline end. [mix.py](../evidence/showcase/mix.py) reads the three original sound files and builds a stereo 48 kHz mix. Keep those sources and their paired continuation files together.

| Output | Acceptance |
| --- | --- |
| Phone | 1280 × 600, H.264 High 3.1, 4:2:0, stereo AAC-LC, roughly 32 MB |
| Master | 1920 × 900, H.264 High 4.1, 4:2:0, stereo AAC-LC, roughly 98 MB |
| Both | 1,500 pictures at 25 fps, exactly 60.000 s, no captions or HUD. Black at 56.08–56.92 s, lunge, hard cut at 59.32 s. |

The film intercuts separate runs. The ankle touch is the lower 2.05 m test. The high wall shows a pile and a hand catch. The final aerial views show the reduced district crowd. Keep these distinctions in any description.

## 9. Verify the release

### Day-to-day checks

From the root, after installing the locked dependencies, run the following. Use an isolated checkout when the visible preview should remain unchanged.

```sh
(
  set -e
  cd web
  npm run build
  npm run verify:handover
  npm test
  npm run test:horde
  npm run test:phase2
)
```

| Check | What a pass establishes |
| --- | --- |
| `verify:handover` | The built public files match the synced lab, the fitted assets and eight checkpoint pairs agree, exporter checks pass, and the saved evidence still supports the December tables. It reads historical comparisons. |
| `npm test` | Type checking, solo parity, motion, eyes, skin, characters, page, sound and pilot checks |
| `test:horde` | Pursuit, packing, seeded yard rollouts, contacts and solver health |
| `test:phase2` | 60 checks covering neural switching, contact, defence, piles, slopes, sprint, routes, waves, traction, overlap and promotion |
| `live-ramps.mjs` | A fresh Chrome worker and Node agree on each pose and recorded load, including a repeated reset |
| `verify.py` | Both MP4s decode and meet the cut and stream checks. Still review the picture and sound. |

### Shipped worker against Node

Build first. The browser tests use the installed Chrome binary or the path supplied in `CHROME`. The temporary profile is separate from the user's browser. Keep the browser test separate from any timing benchmark.

```sh
(
  set -e
  cd web
  node --no-wasm-tier-up tests/live-ramps.mjs --siege \
    push stack lift pile surge run walk contact off fever charge glance rise vault \
    steer tuck flow breakaway cluster wave waveWalk launch wedge trial roam dash \
    replant catch relay carry toes floor control > ../scratch/worker.jsonl
  node --no-wasm-tier-up tests/live-ramps.mjs \
    live live-bare balance balance-bare hands walk hands-bare three base51 three-bare \
    push base55 push-bare boost base205 boost-bare hold hold-bare steady steady-bare \
    catch catch-bare > ../scratch/ramps.jsonl
)
```

For a shorter smoke test pass just `--siege replant steer wave waveWalk` to the first command. The full first list has 33 cases and 66 output rows. The second list has 22 cases and 44 rows. The reference generation can take several minutes before the first line appears. `firstDifference` and `firstLoadDifference` must both be −1. Siege compares 751 frames and each ordinary ramp uses 551. Only the active ramp trials emit a separate per-frame support record. A zero `loadFrames` count is expected for the unpowered piles and banks. See the [clean checkout results](../evidence/handover/README.md). If a repeated run alone fails, check the reset of controller memory, sprint permission, load meter, contact history and random state.

### Troubleshooting

| Symptom | First thing to check |
| --- | --- |
| Port 4173 is busy | Reuse the running page. Use a different preview port for an independent build. |
| Missing rig, blank scene, wrong controller | Run `npm --prefix web run build` and inspect the manifest. Compare `bundles/current` with the selected policy and the `source` field of each fitted body. The `lab` folder is generated. |
| Unexpectedly different outcome | Compare all query flags, roster, seed, `start`, control interval, body XML, policy version and randomised traits. A changed reset fingerprint invalidates a position-matched comparison. |
| A training result vanishes in the browser | Test from ground reset at the default speed. Check which model is loaded, regenerate its runtime export, rebuild and run the appropriate worker comparison. Look for missing sensor gates or residual state crossing resets. |
| Hands appear to lift but the reading is zero | Inspect normal force and the loaded interval in the solver. Check the rendered wrist separately. Record whether the pelvis rose during that interval. |
| 60 fps but the player moves slowly | Compare simulated time with real time. Inspect `tick.over`, repeated frames and the final half of the benchmark. Reduce `near` for solver cost or compare identical cameras for render cost. |
| TypeScript import fails in Node | Check `node --version` and the terminal's PATH. The release was tested with Node 26.0.0. Run `npm ci` inside `web` in a separate checkout. |
| PyTorch stops inside Xbyak before creating the run directory | On the test Mac, a restricted runner blocked native ARM code. The same locked one-update run and trial worked in a normal macOS execution context. Check start-up before changing the model or reinstalling packages. |
| Training cannot load `libzenv.dylib` | Build from `train` after `uv sync --frozen`. The native build embeds a path into that checkout. |
| Film tool cannot start or save | Check Chrome's path, local server access, free space and `ffmpeg -version`. Confirm the destination directory exists. A new checkout needs the shot render before conforming the timeline. |

### What to leave for the next person

Save the Git revision, machine, command and full scene URL. Record actor IDs, seed set, placement filter, roster, policy names, enabled sensors, control condition and capture speed. Keep raw measurements and an unedited clip of at least one failure. Report the chosen example and held-out denominator separately. For a body-supported reach, give the contact part, supporting actor, duration, hip rise, whether the player was struck and whether anyone was upright on the deck.
