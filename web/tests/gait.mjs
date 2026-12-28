// The rhythm of the walk toward a player who stands still 6 m away, from the load on each foot: steps a minute, how much the step
// times vary (the best shambler of the film study: 0.58, 0.70, 0.45, 0.60 s, which is 15%), left against right, the longest step.
//   node tests/gait.mjs [zombie,zombie]        LAB as in acceptance.mjs
import { World } from './acceptance.mjs';
import { PARTS } from '../src/sim.ts';
const med = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s[s.length >> 1]; };
for (const body of (process.argv[2] ?? 'office_worker,nurse,builder,farmer,hoodie_teen,hoodie_premium,one_arm,mutant_arm,lanky_stalker').split(',')) {
  const w = new World(body), s = w.sim, G = s.totalMass * 9.81, il = PARTS.indexOf('l_foot'), ir = PARTS.indexOf('r_foot'), cv = [], asym = [], cad = [], longest = [], L = [], R = [];
  for (let n = 0; n < 8; n++) { w.begin({ n: 900 + n, dist: 6, bearing: 0 }); const downs = []; const on = [true, true], off = [0, 0]; const t = w.tick.bind(w);
    w.tick = (a, b, c) => { t(a, b, c); [il, ir].forEach((p, k) => { const f = s.contacts.load[p] / G; if (!on[k] && f > 0.15) { on[k] = true; if (w.t - off[k] > 0.12) downs.push([w.t, k]); } else if (on[k] && f < 0.03) { on[k] = false; off[k] = w.t; } }); };
    w.run(25, (q) => (q.touch ? null : { yaw: q.toZ })); w.tick = t; const st = []; for (let i = 3; i < downs.length; i++) if (downs[i][1] !== downs[i - 1][1]) { const d = downs[i][0] - downs[i - 1][0]; st.push(d); (downs[i][1] ? R : L).push(d); }
    if (st.length < 5) continue; const m = st.reduce((a, b) => a + b, 0) / st.length; cv.push(Math.sqrt(st.reduce((a, b) => a + (b - m) ** 2, 0) / st.length) / m); cad.push(60 / m); longest.push(Math.max(...st)); }
  console.log(body.padEnd(15), `${med(cad).toFixed(0)} steps/min, step times vary by ${(100 * med(cv)).toFixed(0)}% (film 15%), left ${med(L)?.toFixed(2)} right ${med(R)?.toFixed(2)} s, longest step ${med(longest).toFixed(2)} s`); w.free(); }
