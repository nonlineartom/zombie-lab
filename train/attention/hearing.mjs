// Reproduce the baseline conflict with no motion integrator or simulated actions.
// The observer at (2,2) faces east. At the second sample the visual source
// passes behind it. Eight walkers to the north supply a steady footstep field.
import assert from 'node:assert/strict';
import {Swarm} from '../../web/src/swarm.ts';
import {SwarmWaves} from '../../web/src/swarmWaves.ts';

const count = 9, swarm = new Swarm(count, 862, []), waves = new SwarmWaves(count);
const a = {count, waves};
for (const name of ['x','y','vx','vy','yaw','floorHeight','radius','speed','rig','mobility','knockdown']) {
  a[name] = new Float32Array(count);
}
a.radius.fill(.34);
a.mobility.fill(1);
a.knockdown.fill(-1);
a.x[0] = a.y[0] = 2;
for (let j = 1; j < count; j++) {
  a.x[j] = 1 + ((j - 1) % 4);
  a.y[j] = 10.5 + Math.floor((j - 1) / 4);
  a.speed[j] = 1.5;
  a.yaw[j] = Math.PI;
}
for (let j = 0; j <= 30; j++) {
  swarm.update(.2, j === 0 ? 10 : -6, 2, a, [1]);
  if (!j) continue;
  const raw = waves.hearing.find(a.x[0], a.y[0]);
  assert(raw > .85 && !swarm.flock.seen[0]);
  const accepted = waves.sound[0];
  if (j < 30) {
    assert(swarm.flock.confidence[0] > 0);
    assert.equal(accepted, 0);
  } else {
    assert.equal(swarm.flock.confidence[0], 0);
    assert(Math.abs(accepted - raw) < 1e-6);
  }
  if ([1, 15, 29, 30].includes(j)) {
    console.log({seconds: j / 5, confidence: swarm.flock.confidence[0], raw, accepted});
  }
}
