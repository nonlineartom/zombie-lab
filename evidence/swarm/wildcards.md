# Wild crowds in Zombie Lab

[Open Wild draw](http://localhost:4173/horde.html?crowd=6000&seed=81&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=draw&zoom=1.75&tilt=.68&pulse) · [Try Fever](http://localhost:4173/horde.html?crowd=6000&seed=81&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=fever&zoom=1.75&tilt=.68&pulse) · [Inspect the pressure trial](http://localhost:4173/horde.html?crowd=6000&seed=221&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=cell75&zoom=1.75&tilt=.68&pulse) · [All Phase 2 scenes](../../docs/PHASE_2_EXPERIMENTS.md)

Start with **#42 · Bursts** and **#66 · Push** on the same seed. Watch the boundaries of the packs as the player turns. Bursts breaks into short runs and leaves more walkers behind. Push arrives more often and produces more falls. Open **Crowd behaviour** to switch. The new run keeps the seed. The pilot can choose a different escape as soon as the crowd changes.

| Clip | What to look for |
| --- | --- |
| [1,000, Bursts above Push](../mobile/1000-Bursts-v-Push.mp4) | Two independent runs from seed 81, one fixed camera, 3× speed. |
| [6,000, Fever](../mobile/6000-Fever.mp4) | A single opening from three angles. The middle section runs at 2×. The colour is the expert with the largest current weight. |
| [6,000, Wild draw](../mobile/6000-Wild-Draw.mp4) | Separate groups drawn from a pool of 19 evolved policies. Colours summarise their measured tendencies. |
| [Three successive shoves](../mobile/6000-Pressure-Relay.mp4) | The live overlay finds the event. A fresh run repeats it at half speed with the four bodies numbered. |
| [Four successive shoves](../mobile/6000-Four-Shoves.mp4) | A rare five-body sequence in the earlier contact build, preserved in [chain-lab.tgz](chain-lab.tgz). |
| [Echo with calls muted and active](../mobile/1000-Echo-Signal.mp4) | The neighbour channel changes which small groups start moving. |
| [Vortex](../mobile/1000-Vortex.mp4) · [Tangle and Stampede](../mobile/1000-Tangle-Stampede.mp4) | Early training footage. Vortex and Stampede later received separate group and contact training. |

## Controls and limits

- **V** toggles Trails. The bright marks show restarts, orange rings show recent pressure or impact, and a numbered line shows successive forward shoves. **Links** counts extensions beyond the first shove. **Best** gives the longest sequence, in shoves. The numbers are for the whole reduced population, including off-camera walkers.
- **R** repeats the seed. **N** draws another. **1**, **2**, **3** and **4** select Track, Close, Player and Yard. **J** follows a step-over. **F** shows reported positions and **P** shows actual paths. **I** opens timings.
- **Signal** scales local calls from zero to 150%. In Fever it also scales how strongly neighbours influence the blend. At zero the walkers still see others, hear movement, navigate, collide and use their own history. For a fair comparison set the value, then restart with **R**. The `gain` URL parameter uses 0 to 1.5.
- At 6,000 with `near=23`, 23 characters use articulated physics, with gait policies selected by distance. The other 5,977 steer, collide, lose balance, step and recover using reduced bodies. Their learned pack decisions run at about 5 Hz, their contact solver at 30 Hz. The articulated controller runs at 50 Hz. Proximity mode exchanges compatible actors off camera. Wide and tracking shots hold the physical slots fixed.
- All controller tests here use the autopilot. The lab keeps running after the health counter reaches zero so crowd motion can be studied. The links show ordered contact events. They cannot prove that one impact caused the next. Glancing contacts, limb clipping, brief corrections and some drift of the visible feet remain possible. [Footing and collision checks](../traction/README.md) cover these limits.

## What changes between models

Each network has 18 inputs, 8 hidden units and 5 continuous outputs, 189 coefficients total. Walkers retain their own contact history, adaptation, call, turn, pace and tendency to brace. The policy sees local motion, spin, pressure and route information. Its outputs bend the current route, adjust attraction to a neighbour, alter effort and resistance to yielding, and send a scalar call. A call carries no destination. The policy has no clock, world coordinates or actor ID input. Local peers must be visible within 3 m. Separate footstep evidence has a 24 m cutoff.

| Selector | Training or combination |
| --- | --- |
| Packs | Uneven initial groups, strays and potential runners. The learned response uses sight, footstep evidence and space. The player draws later arrivals. |
| Echo | Reward sustained restarts near a recently moving neighbour and compare against silencing the incoming call. |
| Vortex | Reward sustained local rotation after subtracting the group's translation. Require a group of at least seven with width. |
| Tangle | Reward walkers finding each other, separating and forming new attachments while moving. |
| Stampede | Reward directed shoves, a responding walker's forward movement, subsequent shoves and progress. Bracing with nobody around costs points. |
| Wild mix | Each walker keeps one of the four specialist networks. Nearby starters tend to share a temperament. |
| Fever | A fifth network blends all four expert outputs for each walker. Exposure to another pack at shoulder range can shift the proportions continuously. |
| Wild draw | The seed samples the 19 occupied cells of a quality-diversity archive. Walkers can retain different preferences in the same pack. |
| Numbered packs | Give every reduced walker a particular archive network. The Bursts, Quiet, Roam and Push labels come from measured results. They never drive the controller. |

A start contains spatial groups and individual variation. There is no schedule for releases, forced path, assigned shove order, or animation trigger from the scorekeeper. The [controller](../../web/src/wildCrowd.ts), [mixer](../../web/src/fever.ts), [swarm steering](../../web/src/swarm.ts) and [contact observer](../../web/src/shoveChain.ts) run separately.

## What held up on new starts

The [independent archive test](../../web/tests/swarm-archive.mjs) compares seven choices on twelve 34 s starts at 30 Hz. Each start uses 621 to 5,977 reduced walkers on one of three layouts. It checks identical initial positions, rigs, gait phases, spawn groups and runner flags across choices. A stationary target or an escape controller supplies the goal. Seeds differ from the [selection panel](riot-panel.jsonl). All 19 policies appeared on every Wild draw start.

| Policy | Restarts per 1,000 samples | Forward shove score per 1,000 | Arrived within 6 m | Falls per 100 walkers | Linked shoves |
| --- | ---: | ---: | ---: | ---: | ---: |
| #42 Bursts | 54.4 | 0.75 | 5.2% | 0.49 | 1 |
| #66 Push | 25.6 | 4.40 | 12.8% | 2.08 | 12 |
| #75 Push | 27.0 | 3.32 | 16.6% | 1.88 | 20 |
| Stampede | 23.5 | 4.74 | 19.2% | 1.04 | 18 |
| Wild draw | 18.3 | 2.33 | 7.5% | 2.14 | 11 |
| Wild mix | 31.1 | 2.05 | 12.1% | 1.57 | 4 |
| Fever | 28.9 | 2.09 | 16.5% | 0.90 | 6 |

Each row averages the twelve trial rates equally. Linked shoves are counts summed over the trials. A restart means accelerating past 0.48 m/s one to four seconds after going below 0.20 m/s. The forward score weights approach and closing speed before collision projection and is dimensionless. Arrival counts each actor once while moving toward the goal. Samples cover half-second windows. [Results by start](fresh-archive.jsonl) and [summary](fresh-summary.json) show a higher restart rate for #42 and higher forward score, arrival rate and falls for #66 on **all twelve starts**.

Three-shove chains were absent in this fresh panel. The pressure films show deliberately selected rare events. The [current discovery](chain-sensor-cell75-0.jsonl) used 6,000 total actors and a longer run. Four walkers met at 45.44, 45.64 and 45.90 s away from the player. The observer requires a distinct recipient, the next shove in a similar direction, and a delay greater than 36 ms and less than 1.45 s. It filters out head-on collisions, crawlers, strong repeats from the same contact and falling bodies. The annotated replay fails if the measured sequence does not recur.

### Specialist checks

A different set of twelve 31 s starts compared the released weights with a zero output, a constant calibrated output and a muted signal. The training scores across specialists have different units.

- [Echo](release-echo-full.jsonl) showed 11.04 sustained neighbour restarts per 1,000 eligible samples. Muting only the incoming calls yielded 0.40. This is the strongest evidence for local propagation.
- [Vortex](release-vortex-full.jsonl) reached 9.04% on the sustained group-rotation measure. The constant control reached 8.47% and the zero output 0.26%. Much of the turn comes from a directional bias. Reaching the target was less frequent.
- [Tangle](release-tangle-full.jsonl) reached 0.0517 on the weighted reunion measure against 0.0395 for the constant control. It generated more falls.
- [Stampede](release-stampede-full.jsonl) produced 18 linked shoves, versus four with constant outputs and 15 with the neighbour signal muted. Pressure can travel without the call.
- [Fever](release-fever-full.jsonl) brought 15.36% within 6 m versus 11.39% with the [fixed mix](release-mix-full.jsonl). A constant mixer reached 15.56%. Fever averaged fewer falls, about 0.64 per 100 versus 1.45 with the fixed mix. There is no demonstrated arrival advantage over a constant mixer.
- In the separate [Packs test](shipping-waves-summary.json), eight of nine 6,000-walker starts had a pause followed by another rush at 4 m. The [test](../../web/tests/swarm-pulses.mjs) requires a gap of at least 1.5 s and at least five subsequent arrivals in a two-second window. Across a 55 s test the mean numbers of distinct sprinters were 88 overall, 40 observed running alone and 18 observed in a trio. A runner can qualify for both categories. The target stayed still.

[Training and reproduction](reproduce.md) · [Earlier even layout](README.md) · [Timing and contact report](../traction/README.md)

