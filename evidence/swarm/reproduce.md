# Repeat a wild crowd experiment

Run local checks from `web/` using Node 26 and the lab's existing assets. The reduced training loop can also run independently without WebGL, MuJoCo, the mesh files or an installed package tree. The [portable training source](wild-lab.tgz) is a snapshot of that loop and the shipped weights.

## Check the release

```sh
node training/swarm-export.mjs --model=pack-a --check
node training/wild-export.mjs --check
node training/variant-export.mjs --check
node tests/shove-chain.mjs
node tests/swarm-archive.mjs --summary
node --no-wasm-tier-up tests/swarm-world.mjs draw 19 6 1000
node --no-wasm-tier-up tests/swarm-chain.mjs cell75 221 6000 48
```

The summary reads the 84 saved results. To repeat them on fresh workers, run `node tests/swarm-archive.mjs > ../evidence/swarm/recheck.jsonl` followed by `node tests/swarm-archive.mjs --summary recheck.jsonl`. The optional arguments `0 4`, `1 4`, `2 4` and `3 4` split the starts over four processes. Concatenate their JSONL output before summarising. The worker checks matched starts, reset behaviour, finite scores and the direction of the paired effects. The [original results](fresh-summary.json) are separate from the [model selection data](riot-panel.jsonl).

Each control comparison runs separately. For example, `node tests/wild-crowd.mjs echo full` reports the 12 cases for Echo. Substitute `vortex`, `tangle`, `stampede`, `mix` or `fever`. The constant control uses average outputs calibrated on three other starts. The quiet control zeroes the incoming call. For Fever it also turns off local blending.

## Training

The remote Mac mini completed eight specialist searches with 52,464 simulated episodes in total. The archive search added 6,152 for **58,616 episodes**. These counts include development evaluations inside each search. They exclude the later selection and test panels. All results are local. A log's final line counts episodes to the end of a run. The adjacent JSON checkpoint is the best development result, which can be earlier.

| Search | Sources at training | Best generation | Total episodes |
| --- | --- | ---: | ---: |
| First Echo, Vortex, Tangle and Stampede | [Initial training](wild-training.tgz) | 104, 104, 104, 40 | 31,152 |
| [Echo with a muted control](wild-relay-echo.log) | [Relay](relay-training.tgz) | 96 | 7,248 |
| [Vortex with moving groups](wild-mill-vortex.log) | [Mill](mill-training.tgz) | 80 | 3,324 |
| [Fever mixer](wild-fever.log) | [Fever](fever-training.tgz) | 112 | 5,568 |
| [Stampede with directed impacts](wild-shock-stampede.log) | [Shock](shock-training.tgz) | 104 | 5,172 |
| [Archive](riot.log) | [Quality-diversity search](riot-training.tgz) | 96 completed | 6,152 |

The first four specialists used separate rewards. Training sampled positive and negative weight perturbations against the same conditions and kept the best development checkpoint. The shipped set uses the second Echo, second Vortex, first Tangle and second Stampede. Fever was trained using the earlier Stampede and rechecked on the shipped set. The arena uses short escape or stationary trials. The main game still runs the original eleven rigs and gait controllers.

For a new local experiment, unpack the small trainer into an empty directory. This example uses a short run to check a new objective. It keeps the live weights untouched.

```sh
lab="$PWD/../evidence/swarm"
run=$(mktemp -d)
tar -xzf "$lab/wild-lab.tgz" -C "$run"
(
  cd "$run" || exit 1
  node training/swarm-learn.mjs rebound '{"wild":"stampede","shocks":true,"threads":3,"iters":4,"pairs":4,"seed":170453}' > rebound.log
  node training/swarm-diversity.mjs scout '{"seed":784201,"threads":3,"iters":4,"size":12}' > scout.log
  node training/measure-archive.mjs results/scout.json 3 3 > scout-panel.jsonl
)
```

The [clean-folder check](trainer-smoke.json) ran these commands with Node 26.0.0 and no installed packages. Rebound finished 100 episodes. Scout ran 166 episodes and saved ten networks. The last command compared those ten against four specialists on three starts for 42 completed trials. All weights and measurements were finite. These small checks are separate from the 58,616 training episodes.

To reproduce one of the earlier searches, unpack its own source archive into a fresh directory. Use the ID and JSON arguments from the first line of its log. For the Mill search, first copy [the original Vortex checkpoint](wild-vortex.json) to `results/wild-vortex.json`. The exact earlier contact code matters. A small change to one collision can change an entire run.

The archive uses a five-bin grid along each of three axes. It scores sustained bending and shear, restarts and paired starts, and the tendency to form attachments. Each occupied cell retains its best solution. Quality rewards forward motion, varied observed movement, directed shoves and recovery. Excessive bracing, stuck bodies, hard contacts and high fall rates reduce quality. [The 19 surviving entries](riot.json) plus the four specialists each ran on the same 12 selection starts, for 276 trials. The viewer tags come from that panel. No actor receives the tag, score or future event list.

## Film a measured contact

With Chrome and ffmpeg installed, run the following in `web/`. Both shots rerun the physics. The first uses the live shove detector. The second checks all three links before accepting the shot. Only the camera and annotation know which actors to watch.

```sh
node scripts/film-horde.mjs ../evidence/swarm/recheck-live.mp4 'crowd=6000&seed=221&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=cell75&start=42.22&frames=160&zoom=0.46&tilt=0.5&rate=1&pan=-0.11&hd&node&look=22.92,-15.30&pulse'
node scripts/film-horde.mjs ../evidence/swarm/recheck-slow.mp4 'crowd=6000&seed=221&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=cell75&start=43.92&frames=184&zoom=0.31&tilt=0.13&rate=1&pan=-0.29&hd&node&look=22.92,-15.30&slow&chain=1355,4699,3693,5176'
```

The [four-shove film](../mobile/6000-Four-Shoves.mp4) predates the changes to rising supports. Its matching [saved observation](chain-replay-cell75-0.jsonl) gives the actor IDs and the measured positions. For that clip, use a fresh copy of [the archived lab](chain-lab.tgz) with the project's existing `public` and `node_modules` directories available in the copy. Keep the current web sources intact.

```sh
node --no-wasm-tier-up tests/swarm-chain.mjs cell75 221 6000 48
node scripts/film-horde.mjs replay-four.mp4 'crowd=6000&seed=221&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=cell75&start=40.18&frames=236&zoom=0.4&tilt=0.8&rate=1&pan=-0.55&hd&node&look=4.48,-5.26&chain=3387,5628,311,2416,1322&slow'
```

[Results and controls](wildcards.md) · [Collision checks and worker timings](../traction/README.md)

