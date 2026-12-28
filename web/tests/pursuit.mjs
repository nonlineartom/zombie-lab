// Intent-only checks. tests/horde.mjs separately exercises the actual coupled physics.
import assert from 'node:assert/strict';
import { Pursuit } from '../src/pursuit.ts';
import { obstacles, HX, HY, groundZ } from '../src/arena.ts';

const point = (x, y) => ({ x, y, vx: 0, vy: 0 });
const actor = (id, x, y) => ({ ...point(x, y), id, up: true, crawler: false, supported: false, touching: false });
const clear = (x, y, radius) => Math.abs(x) < HX - radius && Math.abs(y) < HY - radius &&
  obstacles.every(b => Math.abs(b.x - x) > b.w / 2 + radius || Math.abs(b.y - y) > b.d / 2 + radius);
let seed = 1;
const rnd = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
function sample() {
  let p;
  do p = point(HX * (2 * rnd() - 1), HY * (2 * rnd() - 1)); while (!clear(p.x, p.y, 0.7));
  return p;
}

// Follow each bearing with a point probe. Even perfect path following in
// this check says nothing about the ability of the learned legs to keep up.
for (const id of ['office_worker', 'bloated_giant']) {
  let reached = 0;
  for (let i = 0; i < 100; i++) {
    const route = new Pursuit(i), p = sample(), z = { ...actor(id, 0, 0), ...sample() };
    for (let t = 0; t < 400; t++) {
      if (Math.hypot(z.x - p.x, z.y - p.y) < 0.56) { reached++; break; }
      const { aims: [aim] } = route.step(0.1, p, [z]);
      const angle = Math.atan2(aim.y - z.y, aim.x - z.x);
      z.vx = Math.cos(angle) * 0.9; z.vy = Math.sin(angle) * 0.9;
      z.x += 0.1 * z.vx; z.y += 0.1 * z.vy;
      assert(clear(z.x, z.y, id === 'bloated_giant' ? 0.38 : 0.19), 'intent ran through a wall');
    }
  }
  assert.equal(reached, 100);
  console.log(id, reached, 'of 100 clearance probes arrived');
}

// No input writes, and no points for a stationary pile, even if the player
// closes all the distance or a zombie repeatedly braces on a neighbour.
const jam = new Pursuit(43, []), pile = [actor('nurse', -1, 0), actor('legless', -0.5, 0)];
pile[0].supported = true;
pile[1].crawler = true;
pile.forEach(Object.freeze);
for (let i = 0; i < 500; i++) jam.step(0.02, Object.freeze(point(4 - 0.01 * i, 0)), pile);
assert.equal(jam.novelty, 0);
jam.over(0, 1); // externally verified by the contact tracker
assert.equal(jam.novelty, 8);
jam.over(0, 1);
assert.equal(jam.novelty, 8);
assert.equal(jam.discoveries, 1);

// A/B control with identical observations, seeds and physical loads. Only
// the confirmation from the passage detector differs. Does it influence
// later intent, or is novelty just a number on the display?
let changed = 0;
for (let i = 1; i <= 20; i++) {
  const learned = new Pursuit(i, []), control = new Pursuit(i, []), target = point(3, 0);
  for (let k = 0; k < 10; k++) assert.deepEqual(learned.step(0.1, target, pile), control.step(0.1, target, pile));
  learned.over(0, 1);
  let difference = 0;
  for (let k = 0; k < 30; k++) {
    const a = learned.step(0.1, target, pile).aims[0], b = control.step(0.1, target, pile).aims[0];
    difference += Math.hypot(a.x - b.x, a.y - b.y) + Math.abs(a.speed - b.speed);
  }
  if (difference > 0.2) changed++;
}
assert(changed > 0);
console.log('confirmed passage changed subsequent steering on', changed, 'of 20 paired trials');

const p = point(-0.95, 0), bodies = [actor('nurse', -3, 0)], a = new Pursuit(28), b = new Pursuit(28);
let high = 0, travel = 0, fastest = 0;
for (let k = 0; k < 1200; k++) {
  const act = a.step(0.02, p, bodies);
  assert.deepEqual(act, b.step(0.02, p, bodies));
  p.vx = act.vx; p.vy = act.vy; p.x += 0.02 * p.vx; p.y += 0.02 * p.vy;
  high = Math.max(high, groundZ(p.x, p.y));
  travel += 0.02 * Math.hypot(p.vx, p.vy);
  fastest = Math.max(fastest, Math.hypot(p.vx, p.vy));
  assert(clear(p.x, p.y, 0.22), 'pilot ran through a wall');
}
assert(high >= 0.29 && travel > 8 && fastest < 1.6);
bodies[0].touching = true;
for (let k = 0; k < 25; k++) {
  const { vx, vy } = a.step(0.02, p, bodies);
  fastest = Math.max(fastest, Math.hypot(vx, vy));
}
assert(fastest > 1.6 && fastest < 4.5);
console.log('ok: seeded pilot, ramp exploration, escape, no score for stationary support or repeat discoveries');
