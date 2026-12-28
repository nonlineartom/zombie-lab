// "Start it on the floor" (key F): every zombie is laid down 12 times and must be on its feet within 20 s, the player standing 4 m away. node tests/floor.mjs [zombies]
import { World } from './acceptance.mjs';
for (const body of (process.argv[2] ?? 'office_worker,nurse,builder,farmer,hoodie_teen,hoodie_premium,one_arm,mutant_arm,lanky_stalker,bloated_giant').split(',')) {
  const w = new World(body), s = w.sim, at = []; let fast = 0;
  for (let n = 0; n < 12; n++) {
    w.begin({ n: 300 + n, dist: 4, bearing: 0 }); s.layDown(4, 0); w.traits.apply(s);
    let up = null; const t = w.tick.bind(w); w.tick = (a, b, c) => { t(a, b, c); for (let i = 0; i < 6; i++) fast = Math.max(fast, Math.abs(s.data.qvel[s.rootV + i])); };
    w.run(20, () => { if (s.posture().up) { up = w.t; return null; } return {}; }); w.tick = t;
    at.push(up);
  }
  const ok = at.filter((x) => x !== null).sort((a, b) => a - b);
  console.log(`${ok.length >= 10 ? 'ok  ' : 'FAIL'} ${body.padEnd(15)} up ${ok.length}/12, median ${ok[ok.length >> 1]?.toFixed(1)} s, last ${ok.at(-1)?.toFixed(1)} s; fastest it was ever moving ${fast.toFixed(1)}`);
}
