// Run from web/. Checkpoint choice sees the validation bank only.
// Trial seeds below 1M train, [1M,2M) validate, [2M,3M) are reserved for tests.
import {mkdir, readFile, writeFile, appendFile, rename} from 'node:fs/promises';
import {join} from 'node:path';
import {random, pool} from './interaction-rollout.mjs';
import {attackSize} from '../src/attackNet.ts';
import {evolve} from './evolve.mjs';

const avg = x => x.reduce((a,b) => a + b, 0) / x.length;
const clip = x => Math.min(1,Math.max(0,x));
export function fitness(r, objective = 'mixed') {
  // Reward an actual first hit, multiple modes of attack, a grip that bears
  // weight and a sustained approach. Cap repeat damage and reward balance.
  const contact = .98 * +(r.damage > 0) + 1.45 * clip(r.damage / 21) + .28 * clip(r.hands / 2);
  const grip = .39 * +(r.latches > 0) + .32 * clip(r.gripPull / 2) + .24 * clip(r.claw * 7);
  const pressure = .40 * clip((.58 - r.near) / .56) + .24 * clip((.38 - r.handGap) / .36);
  const early = r.firstHit == null ? 0 : clip(1 - r.firstHit / 3.5);
  const style = [
    .61 * +(r.mouths > 0) + .23 * clip(r.damage / 24),
    .85 * early + .15 * clip(r.hitSpeed / 1.7),
    .55 * +(r.latches > 0) + .28 * clip(r.hitImpulse / 6),
    .45 * +(r.mouths > 0) + .37 * clip(r.hands / 2),
  ][r.role];
  const cost = 1.65 * +!r.finished + 2.1 * (1 - r.up) + .03 * Math.max(0,r.power - 21)
    + .07 * Math.max(0,r.meanPower - 5);
  const base = contact + grip + pressure + style + .56 * +(r.mouths > 0) + .35 * early - cost;
  // The bearer's hand must transmit a load. Reaching the player with no
  // impulse and keeping a slack grip cannot win the grappling objective.
  if (objective === 'grip') return base + 1.6 * +(r.latches > 0)
    + .90 * clip(r.maxHold/.36) + 1.15 * clip(r.gripPull/3) + .55 * clip(r.claw*8);
  if (objective === 'bite') return base + 2.6 * +(r.mouths > 0) + .48 * clip(r.damage/26);
  if (objective !== 'mixed') throw Error('Unknown objective');
  return base;
}
export function bank(group, n, seed = 14207) {
  const rand = random(seed + 31415 * group);
  return Array.from({length:n}, (_,i) => {
    const role = (i + Math.floor(i / 44)) % 4;
    const evading = rand() < .28;
    return {who:i % 11, seed:group * 1000000 + Math.floor(rand() * 1000000), role,
      pace:[1.43,1.81,1.26,1.18][role] * (.78 + rand() * .42),
      stationary:!evading && rand() < .23, dodge:evading ? (rand() - .5) * 1.45 : 0,
      attention:rand() < .8, defense:rand() < .41 ? 'learned' : undefined, seconds:3.2};
  });
}
export function summary(rows, objective = 'mixed') {
  const mean = f => avg(rows.map(f));
  return {n:rows.length, score:mean(r => fitness(r,objective)), hit:mean(r => +(r.damage > 0)), damage:mean(r => r.damage),
    hands:mean(r => r.hands),mouths:mean(r => r.mouths), latch:mean(r => +(r.latches > 0)),
    up:mean(r => r.up), fell:mean(r => +(r.up < 1)), power:mean(r => r.power)};
}
const save = async (path, v) => {
  await writeFile(path + '.tmp', JSON.stringify(v) + '\n');
  await rename(path + '.tmp', path);
};
const print = x => console.log(JSON.stringify(x, (_,v) => typeof v === 'number' ? +v.toFixed(5) : v));

if (import.meta.main) {
  const [dir = 'results/attack', mode] = process.argv.slice(2);
  await mkdir(dir,{recursive:true});
  const file = name => join(dir, name + '.json');
  const load = async name => JSON.parse(await readFile(file(name),'utf8'));
  const env = (k, d) => +(process.env[k] || d);
  const restart = mode === 'resume' ? await load('latest') : null;
  const config = restart?.config ?? {seed:env('SEED',18415), pairs:env('PAIRS',20), reps:env('REPS',24),
    gens:env('GENS',240), val:env('VALID',528), every:env('EVERY',12), rate:env('RATE',.041),
    objective:process.env.OBJECTIVE || 'mixed',
    sigma:env('SIGMA',.185), initial:mode || null};
  const {seed,pairs,reps,gens,val,every,objective} = config;
  const rand = random(seed);
  const initial = restart?.weights ?? (mode ? JSON.parse(await readFile(mode,'utf8')).weights :
    Array.from({length:attackSize}, (_,i) => (rand() - .5) * (i < 160 ? .79 : .085)));
  if (initial.length !== attackSize) throw Error('Wrong weight count');
  const validation = bank(1,val);
  const lab = pool(env('JOBS',6));
  let best = restart?.best ?? -Infinity;
  const log = async data => {
    await appendFile(join(dir,'history.jsonl'),JSON.stringify(data)+'\n');
    print(data);
  };
  const start = Date.now();
  let prior = restart?.state;
  try {
    if (!restart) {
      await save(file('config'),config);
      await log({step:0,baseline:summary(await lab.run(validation),objective)});
    }
    for (let step = (restart?.step ?? 0) + 1; step <= gens; step++) {
      const left = (gens-step+1) / gens;
      const sigma = config.sigma * (.34 + .66 * left), rate = config.rate * (.19 + .81 * left);
      const trainingSeed = seed + 971 * step;
      const es = evolve(initial, random(trainingSeed), prior);
      const candidates = es.ask(pairs,sigma);
      const scenes = bank(0,reps,trainingSeed ^ 0x13579b).map(r => ({
        ...r, who:(r.who + step) % 11
      }));
      const trials = await lab.run(candidates.flatMap(attack => scenes.map(x => ({...x,attack}))));
      const scores = candidates.map((_,i) => avg(trials.slice(i*reps,(i+1)*reps).map(r=>fitness(r,objective))));
      es.update(candidates,scores,sigma,rate);
      const state = es.state();
      prior = state;
      const elapsed = (Date.now()-start) / 1000;
      const data = {step, elapsed, training:summary(trials,objective), top:Math.max(...scores)};
      if (step % every === 0 || step === gens || step === 1) {
        data.validation = summary(await lab.run(validation.map(x => ({...x,attack:initial}))),objective);
        if (data.validation.score > best) {
          best = data.validation.score;
          await save(file('best'),{config,step,weights:initial,validation:data.validation});
        }
        await save(file('step-'+step),{step,weights:initial,validation:data.validation});
      }
      await log(data);
      await save(file('latest'),{config,step,weights:initial,best,state});
    }
  } finally {await lab.close()}
}
