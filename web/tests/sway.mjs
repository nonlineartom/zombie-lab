// Dead weight in the walk toward a player standing 7 m away: fore-and-aft and side rock of the chest, how far the arms hang from
// vertical while he is still far, elbow bend, and whether it stops when the urge stops. node tests/sway.mjs [zombie,zombie]   BUNDLE as in acceptance.mjs
import { World } from './acceptance.mjs';
const med = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s[s.length >> 1]; }, D = 180 / Math.PI;
for (const body of (process.argv[2] ?? 'office_worker,nurse,builder,farmer,hoodie_teen,hoodie_premium,one_arm,mutant_arm,lanky_stalker').split(',')) {
  const w = new World(body), s = w.sim, id = (t, n) => s.mj.mj_name2id(s.model, t, n), chest = id(1, 'chest'), rock = [], side = [], lean = [], arm = [], elbow = [], stop = [], far = []; let asked = 0, falls = 0;
  const head = id(1, 'head'), th = ['l', 'r'].map((k) => id(1, `${k}_thigh`)).filter((i) => i >= 0), line = []; let line0 = null; // lean of the line from the hips to the root of the neck, against standing straight: the chest alone flatters
  const hipsToNeck = (hx, hy) => { const X = s.data.xpos, h = [0, 1, 2].map((i) => th.reduce((a, t) => a + X[3 * t + i], 0) / th.length), v = [0, 1, 2].map((i) => X[3 * head + i] - h[i]); return Math.atan2(v[0] * hx + v[1] * hy, v[2]) * D; };
  s.restPose(7, 0); if (th.length) line0 = hipsToNeck(1, 0);
  for (let n = 0; n < 8; n++) {
    w.begin({ n: 700 + n, dist: 7, bearing: 0 }); const next = w.request.next.bind(w.request); w.request.next = (...a) => (asked = next(...a)); const P = [], S = []; let still = 0, t0 = 0; const t = w.tick.bind(w);
    w.tick = (a, b, c) => { t(a, b, c); const x = s.data.xmat, q = s.data.qpos, d = Math.hypot(q[s.pxQ] - q[s.rootQ], q[s.pyQ] - q[s.rootQ + 1]);
      if (w.t < 2.5) return; if (w.t - t0 < 0.02) return; t0 = w.t;
      const R = x.slice(9 * chest, 9 * chest + 9), hx = R[0], hy = R[3], hn = Math.hypot(hx, hy) || 1; if (line0 !== null) line.push(hipsToNeck(hx / hn, hy / hn) - line0); P.push(Math.atan2((R[2] * hx + R[5] * hy) / hn, R[8]) * D); S.push(Math.atan2((-R[2] * hy + R[5] * hx) / hn, R[8]) * D);
      still = asked === 0 ? still + 0.02 : 0; if (still > 1) stop.push(Math.hypot(s.data.qvel[s.rootV], s.data.qvel[s.rootV + 1]));
      if (d > 2.2) for (const k of ['l', 'r']) { const u = id(1, `${k}_upper_arm`), f = id(1, `${k}_forearm`), h = id(6, `${k}_hand_touch`); if (u < 0 || f < 0 || h < 0) continue; const X = s.data.xpos, H = s.data.site_xpos;
        const a1 = [0, 1, 2].map((i) => X[3 * f + i] - X[3 * u + i]), a2 = [0, 1, 2].map((i) => H[3 * h + i] - X[3 * f + i]), l1 = Math.hypot(...a1), l2 = Math.hypot(...a2);
        arm.push(Math.acos(Math.min(Math.max(-a1[2] / l1, -1), 1)) * D); elbow.push(Math.acos(Math.min(Math.max((a1[0] * a2[0] + a1[1] * a2[1] + a1[2] * a2[2]) / l1 / l2, -1), 1)) * D); } };
    w.run(25, (q) => (q.touch ? null : { yaw: q.toZ })); w.tick = t; const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return [m, Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length)]; };
    if (P.length > 50) { rock.push(sd(P)[1] * 1.41); side.push(sd(S)[1] * 1.41); lean.push(sd(P)[0]); }
  }
  console.log(body.padEnd(15), `leans ${line.length ? med(line).toFixed(0) : '-'} deg hips to neck (film 6-18; chest alone ${med(lean).toFixed(0)}), chest rocks ${med(rock).toFixed(1)} fore-aft (film 4-11), ${med(side).toFixed(1)} sideways deg; arms ${med(arm).toFixed(0)} deg from hanging (film 9-26), elbows ${med(elbow).toFixed(0)}; 1 s into a stop ${stop.length ? med(stop).toFixed(2) : '-'} m/s`);
  w.sim.dispose();
}
