# Pack hunt

[![A farmer, a fast runner, a caller and a flanker converge on the player](../evidence/hunt/Pack_hunt.jpg)](../evidence/hunt/Pack_hunt.mp4)

**[Watch 55 seconds of gameplay](../evidence/hunt/Pack_hunt.mp4)** or **[download the side-by-side replay](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/main/evidence/hunt/Pack_replay.html)**. Open the saved HTML in a browser. It includes the recorded movements and hits for 130 layouts and works offline. The replay interpolates positions sampled every 0.2 seconds. The event list uses the solver's contact times.

**[Download Who hits first?](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/main/evidence/hunt/Eight_draws.html)** for a compact comparison of 2,400 full-cast chases. Choose **44 · Wild**, **Keep roles** and **Surges**. Each of the eight rows is a different draw of the same lineup. The dot marks the first hit, and taller bars mean more damage. Choose a row to inspect the whole sequence. Select a hit to follow that zombie across all eight draws.

Use **Find first hit by** to jump to the next draw where a particular personality strikes first. For the evasive player, **Follow** opens the exact chase in the [local lab](../README.md#see-it-for-yourself). Fixed-command drills stay in the offline view.

In the side-by-side replay, choose **Join the rush** to see how one zombie decides whether to speed up with its neighbours. Open **Why join the rush?** and step through its choices with the arrows. Select a time to return to the decision. The highlight shows what it did. Select **More forecasts** to see the expected gain in metres, time down and chance of contact. The two maps can diverge after the first choice, so each forecast uses the conditions on its own map.

Open **Who got past the player’s guard?** to find a parry or shove on either side. Select the defender’s target, then an orange hit to see who else landed a blow before the player could defend again. The delay comes from the physics solver.

Choose **Yard surges** to compare a matched 26-body chase. Gold marks a zombie speeding up towards the player. A mint line connects two nearby runners. Use **Find pair** to see the featured rush. Select a speed bar to seek or use the arrows to find another pair.

Open **Did either runner land a hit?** under the controls. The same two zombies stay selected on both maps. The time button jumps to the first hit by that runner after the rush, alongside the damage they dealt over the next four seconds. **Back to rush** returns to the same instant on both maps. Four sample chases favour shared timing on pack damage, and four favour solo timing.

Choose **Edit one role** to change a single zombie in a group of 26. Pick a body, set a role above each map and press Play. Under the maps, select a teammate whose damage changed to follow them on both sides. Each example was chosen for a visible difference. The [full experiment](../evidence/hunt/edit.json) covers all 416 starts.

Try the office worker with defence on. To play it live, [follow him in the yard](http://localhost:4173/master.html?scene=full-hunt&seed=327219535&view=close&who=0) and choose a role under his name. When he is Aggressive, the man in a hoodie and the office worker hit at 5.080 and 5.085 seconds. When he is Boisterous, Two heads lands the first hit at 10.400. Make him Fast and he gets there himself at 4.195.

Choose **Swap roles** in the replay to try every assignment in 12 ambushes. Set a personality under either map and the teammate with that job swaps roles. Both maps stay at the same time. Open **Compare all 24 assignments** to see which bodies and personalities landed the first hit, check the range of HP lost and load any two recordings side by side. These 576 runs keep the bodies, starting positions and individual traits fixed within each comparison.

Choose **Clever choices** to follow a zombie deciding when to speed up. The diamond shows its forecast of the player's position. Use the arrows below either map to step through its decisions. **First hit** jumps to that zombie's first damaging contact while the player had health left. **Find** returns to the featured decision.

Open **What did the network expect?** below the playback bar. The highlighted row is the move that zombie took. The network estimates all four alternatives from that same position, even on a map where it has no control. It updates the estimates only when a new decision is possible. Once the two chases diverge, their forecasts can be based on different positions and times. All 26 roles and starting poses match. The eight examples include four gains and four misses by the featured zombie. The [full test](../evidence/hunt/closing/test.json) covers all 800 layouts.

Choose **Pace and lead** to compare the two versions of the Clever controller. **Earlier timing** can shorten or widen a turn only at full burst. **Split timing** can steer independently at the usual pace, with a medium burst or with a full burst. Each example starts at a move unique to the new controller. Open the forecast table to compare three lines at each speed. The highlight shows the action taken. **Split pick** shows what the new model recommended from that position.

**[Download the crowd replay](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/main/evidence/hunt/Pack_rush.html)** and open it in Chrome. Pick 977 or 5,977 distant walkers. Click a dot to follow that individual in two recordings. Orange marks a measured rush towards the player. Mint marks a walker surging alongside its nearest visible neighbour. Switch either map between the original pace, a shared rhythm, individual rhythms or scrambled signals. The **Shared rhythm** recording uses the model behind the district's Surges option. The 23 fully simulated bodies are excluded.

## Try the same encounter twice

Start the [local lab](../README.md#see-it-for-yourself). These links use the preview server on port 4173.

1. Open [Four against one](http://localhost:4173/master.html?scene=ambush&team=1&seed=63133726). In the film, three different pursuers strike within half a second. Pause with **Space** and drag the time slider back to the first contact.
2. Open [the eleven-body chase](http://localhost:4173/master.html?scene=hunt&seed=7952009&scatter=1). Watch who reaches the player first. Press **U** to change the personalities on the same layout. Use **R** to repeat the draw and **N** for another layout.
3. Try [Wild packs with all 26 bodies](http://localhost:4173/master.html?scene=full-hunt&hunt=wild). Nearby zombies tend to share a temperament. One starting group might rush together while a second approaches from the side. The menu also offers a majority of any one role or a single role throughout.
4. Open [6,000 zombies with Surges](http://localhost:4173/master.html?scene=district&crowd=6000&view=wide&hunt=wild&surges=1). In the wide view, amber strokes show walkers gaining speed towards you. Rings show calls. Small coloured points mark nearby physical bodies. Switch to **3** and run down the street. Out-of-view transfers let other walkers enter the physical simulation.

Click the simulation to give it keyboard focus. Hold **WASD** to take over from the automatic player, **Shift** to sprint, **Q** to parry or **E** to shove. Release movement to return control. Views **1–4** track the chase, follow a pursuer, look through the player's eyes or show the whole arena. Click a role repeatedly to cycle through its members. **Y** toggles tags and **H** hides the whole display.

**Adaptive pack** is an optional [four-body draw](http://localhost:4173/master.html?scene=ambush&hunt=adaptive&team=1&seed=142348737). The model weighs all 24 ways of assigning the four roles using the zombies’ starting poses, traits and positions. Every combination has a chance. Once the chase starts each zombie keeps its job. Press **U** to give all four different jobs or **R** to replay the current ones.

Watch the man in the hoodie on start **142348737**. In [Mixed](http://localhost:4173/master.html?scene=ambush&team=1&seed=142348737) he is boisterous and strikes once. In [Adaptive](http://localhost:4173/master.html?scene=ambush&hunt=adaptive&team=1&seed=142348737) he swaps roles with the aggressive farmer and strikes four times. The teenager stays Fast. In ten seconds the two hoodies deal a combined 11 damage with Mixed and 20 with Adaptive. This example was chosen to show a clear change.

**Review an attack.** In a yard or ambush, pause with **Space** after contact. The pack panel lists the last 12 seconds of strikes, holds, parries and shoves. Use the arrows to step through them. **Follow** brings the attacker into close view. With tags on, a ring marks the physical point of contact. The label shows the solver time and the picture shows the pose at the end of that 20 ms step. If a different zombie damaged the player less than 800 ms earlier, the panel shows its name and the gap. Resuming returns to live play.

**Set a specific personality.** In any fixed yard cast, follow a zombie and press one of the four coloured letters in the last row. The same layout restarts. In a balanced ambush the teammate who had that role takes the old one. In a larger group only the chosen zombie changes. Try the [farmer team with a custom draw](http://localhost:4173/master.html?scene=ambush&team=1&seed=63133726&roles=fbac&view=close&who=2). The address remembers the cast order and selected body. Pick another mix or press **U** to clear the override.

**Keep the roles and vary the chase.** In Ambush or either yard, press **Shift+U** or choose **Keep roles, vary behaviour** from the pack menu. Every zombie keeps its role and starting body. Its boldness, favoured side, initial stamina and moment-to-moment impulses change. The menu shows **Custom pack** because the role order is now fixed. **R** repeats that exact draw. **U** frees the roles again. District walkers change slots, so this control is only available for fixed casts.

Try [eleven pursuers on start 193824393](http://localhost:4173/master.html?scene=hunt&seed=193824393&scatter=1) and press **Shift+U** once, or [open the second draw](http://localhost:4173/master.html?scene=hunt&seed=193824393&scatter=1&shuffle=1&roles=cafbbafccbf). In the first run an aggressive man in a hoodie lands a hand strike at 3.450 seconds. In the second, a clever Stalker gets there first at 3.460. The same bodies start in the same places with all eleven roles unchanged.

**Surges in the full yard.** Try [the bride in a Wild pack](http://localhost:4173/master.html?scene=full-hunt&hunt=wild&seed=871315127&view=close&who=12&surges=1). Press **Z** or select **Surges** to restart the layout with the network on or off. **Shared** lets neighbours exchange timing. Switch to **Solo** to keep the calls and give each walker its own rhythm. Turning **Relay** off stops both kinds of message.

With **Y** tags on, gold rings mark actual acceleration towards the player and a mint line connects two nearby runners. The tag on the zombie you follow shows its last choice and the time it made it. **Usual** keeps its normal approach. **Soft** allows full acceleration and less slowing between bursts. **Full** allows both. Local footwork, traffic and contact can interrupt a choice.

Pause at about 9 seconds. Pick **6.8 s · Bride + Armless** from the paired rush menu. **Hit +0.930 s** jumps to the bite. **Back to pair** returns to the rush. The paired rush list uses the same 12-second history as contact review and looks up to four seconds ahead in the recorded portion of the chase.

**Surges** or **Z** in the district restarts the same layout with the rhythm network on or off. Distant walkers speed up and ease off at different times. They can fall in with neighbours they see within three metres. With **Relay off**, they keep their private rhythms and stop responding to their neighbours' calls and timing. Try the [1,000-body version](http://localhost:4173/master.html?scene=district&view=wide&hunt=wild&surges=1). The count covers the whole distant crowd, including walkers outside the camera.

**Sound** lets you hear the pack. **O** changes whether zombies respond to calls and restarts the encounter. **L** switches on Cover. When the player breaks sight, a pursuer searches using its previous observations, nearby reports and obstacles. Follow [this search](http://localhost:4173/master.html?scene=hunt&seed=43402298&scatter=1&sight=1&view=close&who=3) to see the dashed estimate. [A clever mutant](http://localhost:4173/master.html?scene=hunt&seed=7601555&scatter=1&view=close&who=7) shows a diamond where it expects the visible player to go.

## One body, four attacks

**[Watch the four attacks side by side](../evidence/hunt/Four_attacks.mp4)** or [play this exact start](http://localhost:4173/contact.html?body=runner&seed=69610&motion=drift&guard=0). The silent clip runs at half speed and pauses on four contacts. In this example, defence is off. Fast lands a left hand at 1.615 seconds. Boisterous gets a grip 80 ms after its first hit. Aggressive lands an 18 HP bite. Clever hits eight times, though Fast deals the most damage. This start was chosen to show all four differences.

[![Fast strikes with a hand and Aggressive bites in the same approach](../evidence/hunt/Four_attacks.jpg)](http://localhost:4173/contact.html?body=runner&seed=69437)

[Compare all four attacks by the Runner](http://localhost:4173/contact.html?body=runner&seed=69437) or click a followed zombie’s name in the role editor. This runs four fresh 4.4-second simulations in the browser with the same body, starting pose, approach command and player settings. The role changes. Actual movement, defence and impacts can then diverge. This isolates close combat. It doesn't reproduce a particular yard attack or simulate group steering.

On start **69437** with drift and defence, Fast lands a left hand at **1.625 s**. Aggressive clips the player at **1.715 s**, draws a parry at **1.720 s** and bites at **2.055 s**. Try the same setup without automatic defence. Then try Weave or Stand still. The page address remembers these choices.

**Try the hand experiment.** On start **69440**, compare [Left lead](http://localhost:4173/contact.html?body=runner&seed=69440&lead=left) with [Right lead](http://localhost:4173/contact.html?body=runner&seed=69440&lead=right). With Left lead all four Runners land their first damaging hand strike with the left. With Right lead the first three strike with the right while Clever still lands the left. This is a chosen example. The model biases shoulder and elbow motion. Either hand can still hit first. Choose **Usual hands** to restore the ordinary attacks.

The experiment is available only in this comparison, on the 21 upright bodies with two working hands. The ambush, yards and district keep their usual hands.

* Click a mark to pause on an event. A solid mark means damage, a diamond means a loaded grip and an open circle means a parry or shove. The arrows beside the contact count step through every mark, even two contacts in the same frame. The keyboard equivalents are **[** and **]**.
* A label such as **Grip attempt** is the selected approach. The health readout changes only on damaging physical contact. **Impacts** shows the contact point. Event times use 5 ms physics steps. A selected contact shows the pose at the end of that 20 ms control step.
* Drag to orbit all four views, scroll to zoom, click a panel to enlarge or use **1–4**. **Esc** restores the grid. **Space** pauses, the left and right arrows step 20 ms, **R** repeats, **G** toggles defence and **N** tries the next start.

## Four ways to hunt

| Role | What to watch for | What changed in matched tests |
| --- | --- | --- |
| **A** Aggressive | Takes a direct line, leans in and goes for the bite. | Bit in 23.7% of close encounters, the highest of the four. |
| **F** Fast | Bursts across open ground and eases off before contact. | Closed at 1.03 m/s in the lane test, compared with 0.54–0.64 for the others. |
| **B** Boisterous | Calls to nearby walkers and uses its hands to hold the player. | Made a loaded grip in 35.1% of encounters and held on longest. |
| **C** Clever | Reads the player's movement, angles across a turn and chooses a follow-up. | Steered by 0.44 radians on average in the lane test. Landed two or more hand hits in 51.3% of close encounters. |

The [lane test](../evidence/hunt/roles.json) reused 144 starts per role. In [2,080 close encounters](../evidence/hunt/contact.json) each body, starting pace, defence setting and approach stayed fixed while the role changed. In 84.7% of them the damage differed between at least two roles.

Personality and body are independent. A fast crawler still has to crawl and an armless zombie still has to reach with its head. Recurrent networks control pace, turning, calls and hand motion. A separate model forecasts which attack to attempt. A plan can miss, get parried or end in a fall. The existing physics decides the hit, grab and damage.

## What the tests found

Each row compares the original chase with Mixed pack on matching starts. The player reacts to the pursuers. Each layout runs with defence both on and off. HP lost stops at 100, and a chase without contact uses the time limit. The last column gives the paired change in HP lost and a 95% bootstrap interval over whole layouts.

| Test | Layouts × time | Any damaging hit | Mean time to touch | Mean HP lost | Change in HP lost |
| --- | --- | --- | --- | --- | --- |
| [4 in Ambush](../evidence/hunt/ambush.json) | 360 × 10 s | 41.4% → 73.1% | 7.12 → 4.89 s | 2.40 → 5.47 | +3.07 [2.63, 3.55] |
| [11 in the yard](../evidence/hunt/yard.json) | 128 × 16 s | 78.5% → 82.4% | 7.30 → 6.10 s | 11.11 → 15.79 | +4.68 [2.79, 6.67] |
| [26 in the yard](../evidence/hunt/cast.json) | 128 × 16 s | 96.9% → 98.0% | 8.02 → 7.18 s | 39.61 → 49.87 | +10.26 [5.49, 15.11] |

**How often did packs pile on?** In the full cast, the number of different attackers who damaged the player rose from 3.63 to 4.10 per chase. Before health ran out, 80.9% of chases had a hit less than 0.8 seconds after another zombie's hit, up from 71.1%. [The event analysis](../evidence/hunt/assists.json) also shows that a random ordering of the same attackers at the same hit times would produce more overlaps. The increase alone cannot establish intentional teamwork.

The [full replay check](../web/scripts/check-hunt.mjs) on the M6 Mac mini reproduced all 25 recorded measurements to their published precision in all 4,160 chases, including the control variations. That checks reproducibility in the same simulator. A human player can move and counter differently.

### How much does the draw matter?

**Can a reshuffle surprise you?** In [80 eleven-body comparisons](../evidence/hunt/ablation.json), both packs landed a hit 63 times. The first attacker changed in 20 of those, and the first-hit time shifted by 1.56 seconds on average. In another 16 only one pack hit. At 12 seconds, the same body was on average 1.91 metres away from its position in the other draw. The individual decisions remain reproducible for testing. Browser and Node runs can diverge after physical collisions.

**What if all eleven keep their roles?** In [2,560 chases](../evidence/hunt/draws.json) we changed the assignments, the individual inputs to the movement network or both. Each test used identical starting poses and body traits. The numbers below count a change in the identity of the first zombie to deal damage, among comparisons where both runs landed a hit. Intervals resample complete layouts.

| What changed | Mixed | Wild |
| --- | --- | --- |
| Individuals only, as with **Shift+U** | 147 of 537 · 27.4% [23.1, 31.6] | 133 of 535 · 24.9% [20.2, 29.5] |
| Role assignments only | 191 of 536 · 35.6% [29.8, 41.5] | 176 of 531 · 33.1% [27.9, 38.6] |
| Both, as with **U** | 96 of 269 · 35.7% [28.8, 42.4] | 97 of 267 · 36.3% [29.2, 43.4] |

Half the 160 layouts used the evasive player. In the other half the player repeated identical movement and defence commands. With those fixed commands, changing only individual behaviour changed the first attacker in 102 of 320 Mixed comparisons and 96 of 316 Wild comparisons where both runs hit. Collisions could still push the player off the original route.

With all roles fixed, exactly one run landed a hit in 10.6% of all Mixed comparisons and 11.3% of Wild comparisons. At 12 seconds a body in the same role was an average of 1.51 metres away from its position in the other Mixed run and 1.44 metres in Wild. Each single-factor change was tested with both settings of the other factor. All runs remain reproducible by seed and draw.

**If all 26 keep their roles, who strikes first?** We used [80 new starts](../evidence/hunt/variety.json) and made eight draws on each at both paces. Each draw varies stamina, boldness, a favoured side and impulses. With Surges on, it also varies the starting rhythm. **Keep roles** holds all 26 assignments fixed. **Shuffle roles** lets those change too. The two series share their first draw, giving 2,400 separate 16-second chases.

| Draw | Mean distinct first attackers in eight draws | Layouts with three or more | Different first attacker when both hit | Only one run hit |
| --- | ---: | ---: | ---: | ---: |
| Keep roles · Usual | 2.88 | 39 of 80 | 1,019 of 2,185 · 46.6% | 54 |
| Shuffle roles · Usual | 2.99 | 47 of 80 | 1,198 of 2,199 · 54.5% | 40 |
| Keep roles · Surges | 2.84 | 40 of 80 | 1,013 of 2,186 · 46.3% | 52 |
| Shuffle roles · Surges | 3.23 | 52 of 80 | 1,208 of 2,164 · 55.8% | 75 |

Each row has 2,240 pairwise comparisons, 28 per layout. With fixed roles, switching on Surges changed the number of distinct first attackers by −0.04 per layout [−0.30, +0.19]. With Surges on, shuffling the roles added 0.39 [+0.14, +0.65] compared with keeping them fixed. These intervals resample whole layouts.

The player's behaviour matters. With usual pursuit and roles held fixed, the first attacker changed in 772 of 1,065 comparisons against an evasive player (72.5%). Across the fixed-command drills it changed in 247 of 1,120 (22.1%). The two groups used different layouts. These results measure how often the same opening leads to different attacks. A human player might still recognise the signs of an incoming bite.

[![On layout 44 the same Wild pack produces seven different first attackers. Draw eight opens with an armless zombie biting.](../evidence/hunt/Eight_draws.jpg)](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/main/evidence/hunt/Eight_draws.html)

Try [Wild layout 44](http://localhost:4173/master.html?scene=full-hunt&hunt=wild&seed=933273844&scatter=1&surges=1). Let the player evade, then press **Shift+U** to try the next draw. Seven different zombies strike first across eight draws, including all four personalities. This example was chosen for variety.

[Follow the armless man in draw 8](http://localhost:4173/master.html?scene=full-hunt&hunt=wild&seed=933273844&scatter=1&surges=1&shuffle=7&roles=bcafabafcfbbacaccafccccbbc&view=close&who=20). He bites at 11.490 seconds. The knuckle brute hits 75 ms later, then the bride joins in at 11.730. The three attacks cost the player 27 HP in 240 ms. The live browser reproduced all 63 damaging contacts across these eight draws. On [layout 2](http://localhost:4173/master.html?scene=full-hunt&hunt=wild&seed=933271366&surges=1) it reproduced all 42.

**What happens if only one zombie changes?** In [416 full-cast starts](../evidence/hunt/edit.json) we gave one body each of the four roles in turn. The other 25 kept their roles. Starting poses, traits and individual draws stayed fixed. Each of the 26 bodies took a turn in 16 settings, split evenly between Mixed and Wild, grouped and scattered starts, defence on and off, and an evasive player or fixed player commands.

| Over 16 seconds | Any difference across four roles | Average over the six pairs of roles |
| --- | --- | --- |
| Edited zombie hit or missed | 124 of 416 | 16.3% |
| Which teammates dealt damage | 401 of 416 | 88.9% |
| Total HP lost, capped at 100 | 302 of 416 | 63.9% |

With fixed player commands the set of teammates who hit still changed in 196 of 208 starts. A small deflection can send a pack down a different path. These figures include that physical effect and do not measure deliberate coordination.

During the first four seconds, Fast closed at 0.49 m/s from its own motion, compared with 0.33–0.39 for the others. It also fell most often over the full chase. Aggressive aimed most directly at the player, with a mean steering offset of 0.062 radians. Clever turned furthest at 0.203. Boisterous spent 34% of those first four seconds calling. In the full group Fast hit most often at 22.1% and Clever least often at 14.2%.

**What happens if one zombie keeps its role?** In [800 held-out ambushes](../evidence/hunt/formation-spread.json), we ran all 24 assignments for eight seconds each. For a particular zombie with a fixed personality, six assignments remain for its teammates. Among the 400 starts with the two familiar teams, 37.3% of body and role combinations contained both hits and misses across those six runs. On the 400 starts with the unseen giant team, it was 33.6%. Changing all four roles changed which bodies damaged the player in 70.0% and 63.5% of paired comparisons respectively. This includes changes caused by collisions and the player's response.

[Watch the eight-second swap](../evidence/hunt/Role_swap.mp4) or try it in the lab. [Start with the teenager calling](http://localhost:4173/master.html?scene=ambush&team=1&seed=120681374&roles=abfc), then [swap the two hoodies](http://localhost:4173/master.html?scene=ambush&team=1&seed=120681374&roles=afbc). Watch the aggressive farmer and the clever one-armed man. Neither changes role. In the first eight seconds of the first run nobody lands a hit. In the second, the farmer lands three hand strikes and the one-armed man lands another 130 ms after the last one. They deal 23 damage between them.

**Can the pack choose who should do what?** We played each of 3,600 eight-second starts with all 24 assignments. Of the three networks we trained, the validation winner assessed how well each body suited each role from its build, stance and nearby space. It then scored the whole arrangement. The model left about as much variety as [18 equally likely draws](../evidence/hunt/formation-independent.json) on average. No single assignment could take more than 16% of the probability.

In [900 fresh layouts](../evidence/hunt/formation-check.json) with and without defence, each method played 1,800 ten-second chases. All 24 assignments occurred. Hits went from 82.1% with the usual Mixed pack to 83.3% with Adaptive. Quick hits by different zombies went from 36.2% to 37.3%. Average HP lost went from 29.86 to 30.07, a change of +0.21 [−0.80, +1.23]. These differences could be chance. The draw passed our criteria for optional use. Mixed remains the default. This test includes five player approaches, so its hit rates are not directly comparable with the evasive-player table.

### When should Clever close in?

We trained a [second approach model](HUNT_TRAINING.md#choosing-when-to-close-the-gap) to choose the ordinary pursuit or a burst with the same, shorter or wider lead. The test gave every eligible Clever zombie in the yard the same rule for 16 seconds. Average the share of Clever bodies that damage the player on each layout, including those that never get an opening. Pack damage counts at most 100 HP.

| Approach | Clever hit rate against an evasive player | Close time per Clever body | Falls per Clever body | Steering in first 4 s | HP lost by player |
| --- | --- | --- | --- | --- | --- |
| Usual | 11.40% | 1.46 s | 0.354 | 0.182 rad | 54.58 |
| Learned timing | 13.29% | 1.69 s | 0.401 | 0.175 rad | 55.72 |
| Shorter lead at every opening | 14.29% | 1.86 s | 0.488 | 0.138 rad | 55.08 |
| Same mix at random | 12.14% | 1.54 s | 0.388 | 0.178 rad | 53.97 |

The hit column covers 640 evasive-player layouts. The others cover [all 800 layouts](../evidence/hunt/closing/test.json), including 160 with repeated player commands. Learned timing improved the evasive-player hit rate by 1.885 percentage points [0.71, 3.07]. The change in pack damage across all starts was +1.14 HP [−0.80, +3.23]. Clever landed the opening hit in 24.25% of runs, up from 18.38%. Total falls across all 26 bodies rose by 0.45 [0.11, 0.78] per chase.

**This version stays in the replay.** It missed the two-point hit improvement we set before testing. The shorter lead produced more hits but gave up about a quarter of the original turning angle. To see both outcomes of learned timing, open **Clever choices**. In the first example the Chef shortens the lead at 4.20 s and hits at 8.070 s. In the second, Big head loses a hit that would have landed at 8.725 s. All Clever walkers can change their approach, so other zombies' decisions can contribute to either result.

### Does Clever need to sprint to turn?

We retrained the controller to choose speed and lead independently. [Eight thousand chases](../evidence/hunt/cut/test.json) compared five strategies from the same 1,600 new layouts. The Clever hit rate covers 1,280 layouts with an evasive player. The other three columns also include 320 with fixed commands.

| Approach | Clever hit rate | Clever landed the first hit | Player HP lost | Pack falls |
| --- | --- | --- | --- | --- |
| Usual | 11.40% | 16.75% | 54.36 | 11.74 |
| Earlier timing | 12.80% | 20.75% | 53.92 | 12.16 |
| Split timing | 13.65% | 22.69% | 54.33 | 12.32 |
| Wider turn at usual pace | 11.63% | 17.06% | 53.03 | 11.86 |
| Same mix at random | 12.54% | 19.88% | 52.93 | 12.26 |

**Split timing stays in the replay.** The share of Clever zombies who hit the evasive player rose by 2.25 percentage points [1.28, 3.17]. But the pack fell 0.58 more times per chase, above the 0.55 limit, and damage barely changed. [Clever dealt 1.65 extra HP and the other roles dealt 1.67 less](../evidence/hunt/cut/credit.json). Earlier attacks can leave less of the player's 100 HP for the rest of the pack.

In **Pace and lead**, watch Big head keep the usual pace and turn wider at 9.60 s, then bite at 10.815 s for 24 HP. Switch to the second layout to see the opposite result. The teenager in a hoodie hits at 12.790 s with the earlier timing and misses out with the new one. The eight examples include four gains and four losses.

### Balance and longer pursuits

**What did it cost?** Ambush falls rose from 0.18 to 0.53 per chase. The full cast initially fell more too. A [neighbour-aware steering model](../evidence/hunt/traffic.json) brought full-cast falls down from 12.19 without that model to 10.75 with it on the same 256 chases. The original chase averaged 11.21. The differences in hit probability in the two larger scenes were small and uncertain.

**Does the pressure last?** In [432 one-minute chases](../evidence/hunt/endurance.json), the evasive player always used automatic defence. Each arena had 48 new layouts with three runs per layout. These are means, except for the number of times the player lost all 100 HP. Each interval compares the same starts with the original chase.

| Pursuers | Pack | HP lost | Change in HP lost | Different attackers dealing damage | Ran out of HP | Falls |
| --- | --- | --- | --- | --- | --- | --- |
| 4 | Original | 4.17 | — | 0.60 | 0 of 48 | 3.79 |
| 4 | Mixed | 20.19 | +16.02 [12.52, 19.56] | 1.56 | 0 of 48 | 4.50 |
| 4 | Reshuffled | 16.96 | +12.79 [10.04, 15.75] | 1.69 | 0 of 48 | 4.69 |
| 11 | Original | 15.98 | — | 1.92 | 0 of 48 | 21.31 |
| 11 | Mixed | 27.06 | +11.08 [5.60, 17.15] | 2.75 | 1 of 48 | 18.85 |
| 11 | Wild | 27.29 | +11.31 [5.40, 17.00] | 2.73 | 2 of 48 | 17.35 |
| 26 | Original | 52.60 | — | 4.90 | 9 of 48 | 54.96 |
| 26 | Mixed | 69.06 | +16.46 [4.06, 27.79] | 6.04 | 13 of 48 | 49.60 |
| 26 | Wild | 72.81 | +20.21 [8.58, 31.10] | 6.27 | 13 of 48 | 49.69 |

With four attackers, the longest stretch without an upright zombie or crawler within 2.25 metres shortened from 13.19 to 9.71 seconds on average with Mixed. With 26 attackers the player survived an average of 55.9 seconds against the original group, 50.9 against Mixed and 52.0 against Wild, counting survivors as 60 seconds. Both intervals for the change in survival time include zero. Combat scores stop when HP runs out. The simulation continues for the full minute to measure falls and movement.

In [5,200 individual approaches](../evidence/hunt/duels.json) covering all 26 bodies, the hit rate went from 60.8% to 74.0%. In a separate [six-second recovery test](../evidence/hunt/recovery.json) the fraction of trials with a posture loss lasting at least 0.4 seconds rose from 4.5% to 6.2%. Cover makes evasion easier. The local map reduced [position error](../evidence/hunt/search.json), but did not reliably improve [whole-chase hits](../evidence/hunt/sight.json) over holding the last estimate.

### Attacking together

**Can a zombie favour a hand?** A recurrent network biases the shoulders and elbows on 21 bodies with an upright gait and two hands. On [6,720 matched individual starts](../evidence/hunt/lead.json) we ran each zombie with both preferences. The favoured hand struck first in 46.1% of runs, the opposite hand in 29.0%, and neither hand struck in the rest. A simpler four-parameter bias gave 44.6% and 30.8%. These figures count the first hand to deal damage. The zombie could bite earlier.

Flipping the preference changed which hand hit first on 24.0% of starts. In 19.8% both runs led with the requested side. In 4.2% both led with the opposite side. Average damage dropped from 11.67 to 11.39 per approach, a change of −0.28 [−0.42, −0.14]. Grips fell from 34.1% to 33.1%.

In [2,160 full chases](../evidence/hunt/lead-yard.json), reversing everyone's preference changed at least one zombie's first damaging hand in 40.3% of comparisons. This counts a switch only if that zombie hit with a hand in both runs. Across all three arenas, average HP lost changed by +0.54 [−0.80, 1.80] against the usual hands. In the eleven-body yard, the share of chases with any damage dropped from 92.9% to 88.5%. In Ambush the player lost 0.55 fewer HP on average. The model missed our pack criteria, so it remains confined to the individual attack viewer.

**Does changing technique mid-attack help?** We found 53,268 chances to react to a miss, a block, a strike or a released grip. We replayed each approach with four different continuations. The strongest validation model used the zombie's opening pose, current pose and recent contacts. It didn’t need to see another attacker's wrists.

In [6,336 fresh two-zombie fights](../evidence/hunt/follow-check.json), both attackers could react. The model changed at least one decision in 56.5% of fights. Keeping the original technique cost the player 23.44 HP on average. Asking the original attack selector again cost 22.76 HP. The new model cost 23.93 HP, up 0.48 [0.22, 0.74] compared with keeping the technique. Both zombies struck in 45.1% of fights, compared with 44.9%.

In a separate [test of 7,593 individual decisions](../evidence/hunt/follow-solo.json), the score across damage, follow-up hits, stability, role and partner outcomes rose by 0.036 [−0.011, 0.079]. This missed the release threshold, so the broad switching policy stays experimental.

Against the [four-, eleven- and 26-zombie packs](../evidence/hunt/contact-follow.json), the broader rule changed at least one decision in 85.4% of chases. In 288 fresh layouts played with and without defence, mean HP lost went from 38.03 to 37.54. The difference of −0.49 [−1.92, 0.91] gives no clear evidence of an advantage in the full game.

**What if a zombie changes technique only after a clean hit?** We froze the same network and tested [66 new pairings](../evidence/hunt/reply.json). The first 8,448 approaches yielded 1,541 opportunities. In the following 2.04 seconds, the same attacker hit again 86.6% of the time, up from 84.5%. The change was +2.08 percentage points [0.49, 4.00]. This excludes the triggering hit.

Across 10,560 complete two-zombie fights including misses, the first hit stayed identical. At least one attacker switched techniques in 12.9% of fights. Average damage rose from 23.33 to 23.44 HP, up 0.111 [0.017, 0.202]. We had required an increase over 0.12 HP to advance. This narrower response also stays experimental.

In another [288 full layouts](../evidence/hunt/contact-reply.json), the clean-hit response changed an attack in 39.9% of chases. Damage rose from 37.33 to 37.81 HP. The interval for the change was −0.42 to +1.44 HP, so an improvement remains uncertain. First hits stayed identical in all 576 comparisons.

**Does waiting help a second attacker?** We trained a timing predictor on 34,230 approaches, each replayed with four possible delays. Seeing a packmate improved the model's forecast, but no delay rule passed validation. On [2,640 additional starts](../evidence/hunt/tandem-check.json) with new partners, both zombies hit in 39.9% of immediate attacks and 39.7% with the experimental rule. The difference was inconclusive. The live game keeps the immediate reach.

**Does watching another zombie’s hands help?** In [3,960 paired attacks](../evidence/hunt/reach.json), both zombies hit in 42.1% with the normal hands, 43.3% with a controller that watched nearby wrists and 43.6% with one trained from scratch using only proximity to a companion. The detailed controller missed the release threshold against the simpler model. The comparison does not establish an advantage from seeing the other hands.

In a [fresh comparison of the simpler hand controller](../evidence/hunt/presence-check.json) on 44 other pairings, both attackers hit on 40.3% of starts with ordinary hands and 41.4% with the new controller. In 10,560 matched approaches, average damage rose by 0.50 HP [0.26, 0.74]. The interval resamples whole body pairings. Hits within 800 ms of a teammate's strike rose from 36.8% to 37.7% of approaches.

That gain did not carry over to [complete chases](../evidence/hunt/contact-presence.json). On 288 new layouts, each played with and without defence, the player lost 40.23 HP with the usual hands and 39.94 with the proximity response. The difference was −0.29 HP [−1.97, +1.29]. The share of chases with a quick second attacker went from 50.0% to 50.5%. The game keeps the existing hands.

### Can two runners time a rush?

In the first [26-body timing test](../evidence/hunt/surges/test.json), the Mini played 1,000 fresh layouts for 16 seconds each. When a zombie rushed towards the player, how often was its nearest eligible neighbour also rushing? We counted nearby upright walkers with a clear line of sight to each other, then averaged the result over layouts. **Solo** kept the calls and each walker's own rhythm. **Shared** let neighbours exchange timing signals.

| Pace | Rushing together | HP lost | Falls per pack |
| --- | ---: | ---: | ---: |
| Usual pursuit | 4.2% | 52.46 | 11.91 |
| Learned strength, solo | 11.9% | 51.28 | 12.43 |
| Learned strength, shared | 23.5% | 51.23 | 12.70 |
| Fixed strength, solo | 12.2% | 52.69 | 12.64 |
| Fixed strength, shared | 25.0% | 52.69 | 12.73 |

Sharing added 11.59 percentage points [10.92, 12.24] with learned strengths. The effect persisted after accounting for the overall level of activity on each frame. It changed the first attacker on 472 of 953 starts where both versions landed a hit. Shared timing cost the player 1.23 HP less than ordinary pursuit [−3.16, +0.79 for the change in damage]. Both shared versions added more falls than our limit of 0.65 per pack. These versions are available in the replay only.

**Do they reach the player together?** The Mini [repeated all 6,000 chases](../evidence/hunt/surges/attacks.json) and followed each observed pair for four seconds. With learned strength and solo timing, at least one member of a pair dealt damage on 272 of the 1,000 starts. With shared timing it happened on 399, up 12.7 percentage points [9.0, 16.5]. Both members hit after the same observation on 61 and 81 starts respectively. The interval for that change includes zero [−0.2, +4.0 points].

A paired runner landed the first hit on 86 starts with solo timing and 157 with sharing. Damage from paired runners in those four seconds rose from 3.61 to 6.42 HP per layout. Other damage fell from 47.68 to 44.81 HP. Shared timing produced more opportunities to observe a pair. The counts tell us who hit after a rush, without establishing how much damage the rush caused.

[Watch the two runs at half speed](../evidence/hunt/Yard_surges.mp4) or pick start **7** in **Yard surges**. The [film log](../evidence/hunt/Yard_surges.json) records the camera settings, both identities and every contact in the clip. At 11 seconds the teenager in a hoodie and the knuckle brute rush together. They strike at 12.790 and 12.865 seconds, 75 ms apart. Neither lands a hit in the solo run. The next start shows the opposite outcome for the pack. Total damage drops from 16 to 3 HP.

### Choosing when to join

[![Two views of the same chase. In the right panel the armless man and the bride rush together.](../evidence/hunt/Join_the_rush.jpg)](../evidence/hunt/Join_the_rush.mp4)

[Watch the same Wild pack twice at half speed](../evidence/hunt/Join_the_rush.mp4). Only the exchange of timing signals changes. At 6.8 seconds the Clever armless man and the Aggressive bride rush together on the right. The player shoves the office worker at 7.485 s and cannot defend again until 8.230 s. The armless man bites at 7.730 s for 22 HP. The bride hits 235 ms later for 8 more. The player parries her next attack, and the armless man gets in another bite. On the left neither runner deals any damage during the clip.

This is a selected example. The [contact log](../evidence/hunt/Join_the_rush.json) covers 4.6 to 10.6 seconds of [this encounter](http://localhost:4173/master.html?scene=full-hunt&hunt=wild&seed=871315127&view=close&who=12&surges=1). The results below include all starts.

In the [next 1,600 layouts](../evidence/hunt/windows/test.json) each upright zombie could keep its usual pace, slow less between bursts or use the full rhythm for up to two seconds. The neural selector weighs likely progress, contact and a burst alongside a neighbour against the risk of losing balance. It waits through the first second, then considers the choice only with a clear view of the player beyond 1.95 m. Losing sight, falling, contact or entering attack range ends the response.

| Pace | Rushing together | Any damage | Mean HP lost | Falls per pack |
| --- | ---: | ---: | ---: | ---: |
| Usual pursuit | 4.13% | 97.44% | 54.08 | 12.09 |
| Neural, solo | 9.55% | 97.38% | 52.95 | 12.51 |
| **Neural, shared** | **17.10%** | **98.50%** | **53.26** | **12.67** |
| Always join, solo | 11.73% | 97.13% | 51.32 | 12.23 |
| Always join, shared | 23.92% | 98.13% | 52.22 | 12.69 |
| Earlier continuous timing | 23.70% | 97.81% | 52.70 | 12.77 |

**Neural, shared passed all six checks.** Exchanging timing signals added 7.55 percentage points [7.06, 8.06] to the paired rush rate compared with the same network using solo timing. It changed the first attacker on 751 of 1,537 starts where both versions dealt damage. The always-join rule ranked first in calibration but dealt 1.86 fewer HP of damage against usual pursuit, outside the 1.5 HP allowance.

What changes when you turn on **Surges**? Compared with usual pursuit, a hit was 1.06 percentage points more likely [0.19, 2.00]. Mean damage changed by −0.82 HP [−2.40, +0.72] and falls increased by 0.58 per pack [0.33, 0.82]. The preset fall check uses the average change across all layouts, with a limit of 0.65. The game starts at its usual pace.

For **Wild** specifically, the 800 starts averaged 53.80 HP at usual pace and 53.81 with Surges. Falls went from 11.92 to 12.61. That increase of 0.69 was larger than the overall limit. Among the 769 Wild layouts where neural solo and shared timing both produced hits, 372 had different first attackers. The 800 Mixed starts averaged 1.65 HP less damage and 0.47 more falls with Surges than at usual pace.

### Does a paired rush turn into an attack?

The Mini [repeated all 9,600 chases](../evidence/hunt/windows/attacks.json) and followed each pair for four seconds. Count a rush only if the player still has health and four seconds of simulation remain. For **both hit**, both runners must damage the player in the four seconds after the same observation. A hit counts once even if the pair appears in several consecutive readings.

| Layouts out of 1,600 | Usual | Neural, solo | Neural, shared |
| --- | ---: | ---: | ---: |
| A nearby pair rushed | 511 | 1,382 | 1,498 |
| At least one runner hit within four seconds | 76 | 275 | 393 |
| Both hit within four seconds | 21 | 55 | 77 |
| A runner in that window landed the first hit of the chase | 9 | 78 | 127 |

Sharing timing with a neighbour raised the frequency of at least one runner hitting by 7.38 percentage points [4.88, 9.81] over solo timing. The change for both hitting was smaller at 1.38 points [0.06, 2.75]. The pack made more paired approaches. These counts alone cannot tell us if any particular rush caused a hit, or if sharing made the pack better at converting each opportunity.

### Who catches the player after a block?

With Surges set to Shared, the player successfully parried or shoved a zombie 7,149 times across 1,280 defended starts. These counts exclude recovery periods cut short by the end of a chase. A different zombie dealt damage during 3,161 of those recoveries (44.2%). Its hit had to come strictly after the block and before the player could defend again. In just 51 of those 3,161 cases, the blocked zombie and the first one through had rushed together in the previous four seconds.

At least one such hit occurred on 1,134 of 1,280 starts with Surges and 1,110 with usual pursuit. That difference was +1.88 percentage points [−0.47, +4.14]. Mean damage from other zombies during recovery went from 25.73 HP to 24.68 HP, a change of −1.05 [−2.44, +0.39]. Both intervals include zero. The evidence for shared timing is strongest on the approach.

**The four roles chose different rhythms.** In 142,432 decisions with shared timing, the network kept the usual pace 48.3% of the time. Soft and Full change the swing in speed relative to each zombie's own gait. A Fast zombie can keep its usual pace and still outrun the others.

| Role | Decisions | Usual | Soft | Full | First attacker in a chase | First through during recovery |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Aggressive | 35,832 | 43.3% | 29.8% | 26.9% | 416 | 797 |
| Fast | 35,069 | 62.4% | 22.2% | 15.4% | 497 | 935 |
| Boisterous | 36,446 | 50.9% | 25.3% | 23.8% | 356 | 758 |
| Clever | 35,085 | 36.6% | 41.8% | 21.6% | 307 | 671 |

The first-hit column covers the 1,576 chases with damage. The last column counts one first attacker for each of the 3,161 recoveries where another zombie landed a hit. The roles can have different bodies, positions and opportunities. For a comparison on the same individual, see [Four ways to hunt](#four-ways-to-hunt).

### District crowds

These are simulated players. The large district uses up to 23 articulated bodies at a time. Other walkers run a cheaper crowd simulation with local sensing, calls and individual temperaments. [Crowd response tests](../evidence/hunt/spread.json) compare their advance with normal calls, muted reception and only the boisterous callers silenced.

**Can the crowd rush in waves?** In [96 tests of the first rhythm model](../evidence/hunt/pulse.json), take a surging walker with a visible neighbour. The chance that its nearest neighbour was also surging rose from 19.9% to 27.2% at 977 walkers and from 16.6% to 21.5% at 5,977. Scrambling the phase messages also raised that raw figure. After adjusting for the fraction of the whole crowd surging at that instant, the connected model still had a small lead. At 5,977 it added 0.068 slowdown-and-rush cycles per walker in 14 seconds, short of the 0.08 minimum. We kept that version out of the game.

The second rhythm network passed [96 fresh layouts](../evidence/hunt/focus.json). The chance that a surging walker's nearest visible neighbour also surged rose from 20.5% to 29.8% at 977 walkers and from 16.8% to 25.7% at 5,977. Slowdown-and-rush cycles per walker rose from 0.41 to 0.85 and from 0.19 to 0.45 over 14 seconds. The share getting within six metres fell slightly, by 0.22 and 0.03 percentage points.

Some of that effect comes from the whole crowd moving in waves. With scrambled signals the raw neighbour rates still reached 29.4% and 25.4%. After adjusting for how many walkers were already surging in each frame, real local signals added 0.53 and 0.18 percentage points of joint surges across all visible pairs compared with scrambling. The extra weighting of very close neighbours showed no clear benefit on its own.

In a separate [district check](../evidence/hunt/focus-district.json) with 6,000 zombies including 23 physical bodies, the number of distant walkers accelerating towards the player averaged 150 without Surges and 303 with it. That example used a fixed camera and one start. A moving camera and Wild packs produced 13 transfers with Surges on. These are motion measurements. The test doesn't establish an increase in damage.

In the [12-second district check](../evidence/hunt/district.json) with 6,000 zombies, the mini spent an average of 4.73 ms per 20 ms simulation step after the first second. The 95th percentile was 6.57 ms. This measures the worker and snapshot only, excluding rendering. With reception muted, 3,116 of 5,977 distant walkers finished over a centimetre away from their positions in the normal run. The moving-camera check exercised 12 transfers between the two levels of simulation and checked that each personality followed its owner.

See the [training guide](HUNT_TRAINING.md) for checkpoints, training commands, evaluation splits and the controls for each network. The [film log](../evidence/hunt/Pack_hunt.mp4.json) records the browser events behind the captions.
