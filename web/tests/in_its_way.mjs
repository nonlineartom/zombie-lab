// Does the player's body keep a fallen zombie down? The same falls, then the player walks up to it and stands still (stay), keeps W
// pressed against it (press), stops at a distance (near1.0) or clears out (clear).   node tests/in_its_way.mjs [zombies] [falls] [ways]
import { World } from './acceptance.mjs';
const bodies = (process.argv[2] ?? 'office_worker,nurse,one_arm').split(','), N = Number(process.argv[3] ?? 16);
for (const body of bodies) { const w = new World(body); 
  for (const how of (process.argv[4] ?? 'stay,press,clear').split(',')) {
    let falls = 0, up = 0, touchUp = 0, touching = 0; const secs = [], share = [], forces = [];
    for (let n = 0; n < N; n++) {
      w.begin({ n: 300 + n, dist: 4.5, bearing: 0 }); const go = (sec, f) => w.run(sec, f); let tries = 0;
      while (!w.see().down && tries++ < 6) { go(12, (s) => (s.d < 3.3 && s.upFor > .3 ? null : { yaw: s.toZ })); go(3, (s) => (s.d > 3 || s.down ? null : { keys: 's!', yaw: s.toZ }));
        go(3, (s) => (s.down || s.touch && w.t - w.touchStart > 1.0 ? null : { keys: 'w!', yaw: s.toZ })); go(1, (s) => (s.down ? null : { yaw: s.toZ })); }
      if (!w.see().down) continue; falls++;
      // walk right up to it, as it lies, and stop there touching it
      const near = how.startsWith('near') ? Number(how.slice(4)) : 0;
      if (how === 'clear') go(3, (s) => (s.d > 2.5 ? null : { keys: 's!', yaw: s.toZ })); else if (near) go(3, (s) => (s.d > near ? null : { keys: 's', yaw: s.toZ })); else go(1.2, (s) => (w.t - w.touchT < 0.02 ? null : { keys: 'w', yaw: s.toZ }));
      const t0 = w.t, i0 = w.i; go(15, (s) => (s.upFor > 0.5 ? null : { keys: how === 'press' ? 'w' : '', yaw: s.toZ }));
      const rows = w.log.slice(i0), c = rows.filter((r) => r[9]).length / rows.length; share.push(c); forces.push(Math.max(...rows.map((r) => Math.hypot(r[4], r[5], r[6]))));
      if (w.see().upFor > 0) { up++; secs.push(w.t - t0 - .5); if (c > 0.3) touchUp++; } if (c > 0.3) touching++;
    }
    const m = (a) => a.sort((x, y) => x - y)[a.length >> 1]?.toFixed(2);
    console.log(body.padEnd(15), how.padEnd(8), `falls ${falls}  up in 15 s ${up}  median ${m(secs)} s  touching >30% of the time ${touching}, of those up ${touchUp}  peak force ${m(forces)} N`);
  } w.free(); }
