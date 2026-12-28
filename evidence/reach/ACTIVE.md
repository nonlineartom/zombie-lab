# The teenager in a moving crowd

[Eleven moving](http://localhost:4173/horde.html?ramp=live) · [Keep balance](http://localhost:4173/horde.html?ramp=balance) · [Show the supports](http://localhost:4173/horde.html?ramp=balance&focus) · [Before training](http://localhost:4173/horde.html?ramp=balance&bare)

All eleven controllers stay active. Only the teenager gets new motor layers. The same random sampler positions and orients everyone. An offline search selected a promising start, seed 2231284, from a subset with a low actor ahead. The actor observes the player's relative position, body state and contact sensors. Nothing in its input identifies the other walker, the episode time or the seed. Changes act through the usual bounded muscle controls. The standing and contact criteria are for training and evaluation.

The [live browser check](active-browser.jsonl) matches 11 settings including the two moving-group runs and their controls. It compares 551 snapshots twice for each setting.

The search uses an archive of different contact outcomes and evolutionary selection. The first stage rewards body-supported elevation. The second also values progressing across the original foothold towards the player. The third values staying upright, sustained support, elevation and forward movement. No poses or forces are stored in the exported model. Changing the seed resamples the entire group.

## Selected start

The [independent force replay](traverse-5-soles.json) reads every solver step at 200 Hz. It keeps positive vertical force on each sole from each other zombie at contacts at least 7 cm high, with an upward-facing contact normal. A continuous interval requires more than 10% of the teenager's body weight in total and a coarse upright posture check. A ring marks the largest point force on each supporting actor. Its readout sums that actor's contributions. Impact loads can exceed body weight.

| Teenager | Longest continuous support | Peak loaded hip gain | Both feet on crawler in total |
| --- | ---: | ---: | ---: |
| Original | 0.060 s | 8.3 cm | 0 |
| First transfer | 1.230 s | 17.3 cm | 0.045 s |
| [Balance](balance-3-soles.json) | 2.350 s | 17.3 cm | 0.465 s |

The first transfer starts at 3.005 s. The crawler takes the first load, then the mutant's left foot also contributes. Each actor supports more than 10% of body weight together for a total of 760 ms. For 750 ms of that time the two supports carry different feet, with at least 5% on each of the two feet. The crawler and mutant roots move up to 6.0 and 9.2 cm respectively during their contributions. The earlier 17.3 cm peak occurs at 2.85 s, on the crawler. See the [synchronised views](../mobile/Teenager-Load-Transfer.mp4).

The [balance replay](balance-3-check.json), shown in the [paired film](../mobile/Teenager-Keep-Balance.mp4), keeps the teenager upright at eight seconds. He loses balance before twelve seconds. Removing the added arm commands reduces his longest continuous loading to 170 ms. Neither policy touches the player on the 2.90 m ledge. All eleven rigs generated motor force in the instrumented trials. The external force arrays stayed zero and motor force never exceeded its cap.

## Transfer

[Paired runs](active-survey.json) on 96 shuffled and 64 independent crawler-ahead starts tested the same four policies for eight seconds each. None reproduced either a supported gain above 8.5 cm or a touch. On shuffled starts 40 original, 13 first-transfer and 19 balance walkers were upright at the end. The corresponding counts with the crawler ahead were 20, 5 and 7. These policies remain selected experiments and are excluded from ordinary crowd locomotion.

## Reproduce

Run in `web` with Node's TypeScript support. The training JSON retains every option for each selected stage. Its provenance chain starts with `rise-teen-0`, continues with `traverse-5`, and ends with `balance-3`. For the launch search, `field-low` sampled 144 starts from 2230743 at 2.90 m.

```sh
node --no-wasm-tier-up training/teen-field.mjs field-low '{"seed":2230743,"samples":144,"seconds":5.6,"threads":6,"height":2.9,"focus":"low","bases":["brace","walking","pressure","raw","lift"]}'
node --no-wasm-tier-up training/teen-field-learn.mjs rise-teen-0 '{"seed":2231284,"base":"brace","range":1.71,"seconds":2.85,"dense":true,"n":360,"rng":5512,"amp":0.81}'
node --no-wasm-tier-up training/teen-field-learn.mjs traverse-5 '{"extend":true,"source":"rise-teen-0","goal":"cross","traverse":true,"sensor":"rise","gate":0.045,"range":1.58,"seconds":4.1,"rng":117638,"n":385,"amp":1.08}'
node --no-wasm-tier-up training/teen-field-learn.mjs balance-3 '{"extend":true,"source":"traverse-5","goal":"balance","traverse":true,"balance":true,"sensor":"floor","gate":-0.07,"range":1.21,"seconds":6.45,"rng":94635,"n":370,"amp":1.31}'
node --no-wasm-tier-up training/teen-field-check.mjs traverse-5 '{"seconds":8,"trace":true,"modes":["learned","original","armsOff","solo"]}'
node --no-wasm-tier-up training/teen-field-check.mjs balance-3 '{"seconds":12,"trace":true,"modes":["learned","original","armsOff","solo"]}'
node --no-wasm-tier-up training/teen-team-audit.mjs traverse-5
node --no-wasm-tier-up training/teen-team-audit.mjs balance-3
node scripts/export-active.mjs --check
node scripts/export-active.mjs --balance --check
node --no-wasm-tier-up training/active-survey.mjs active-survey '{"extra":["balance-3","balance-5"],"threads":5}'
node --no-wasm-tier-up tests/active-climb.mjs
node --no-wasm-tier-up tests/live-ramps.mjs live live-bare balance balance-bare
```
