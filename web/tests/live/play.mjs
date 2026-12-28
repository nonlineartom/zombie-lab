// The scenarios of docs/PHASE_1_ACCEPTANCE.md in the real page, in real time, with the keys and mouse a person has.
//   node tests/live/play.mjs URL ZOMBIE [attempts] [P1,P2,...] [out.json]        URL: a running preview, e.g. http://localhost:4173/
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { person, sleep, toZ, wrap } from './person.mjs';
const [url = 'http://localhost:4173/', zombie = 'office_worker', count = '3', which = 'P1,P2,C1,C2,C3,C4,R1,R3,W1', out] = process.argv.slice(2);
const p = await person(`${url}?zombie=${zombie}`); await p.ready(); await p.enter();
const S0 = await p.state(), slow = zombie === 'legless', pace = S0.traits?.speed ?? 1, limit = (d) => 3 + (1.5 * (d - 0.7)) / pace; p.low = slow;
const dir = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], n = Math.hypot(x, y) || 1; return [x / n, y / n]; }, along = (a, b, u) => (b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1];
const again = async () => { await p.tap('r'); await sleep(200); }, round = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
/** Steps clear, stands still, and waits for it to come 1 m nearer (the crawler 0.4 m) or touch. Seconds since we let go. */
async function comesAgain(from, sec = slow ? 45 : 26) {
  await p.room(slow ? 1.8 : 2.6, true); let far = 0, ok = null; const c0 = (await p.seen()).contacts;
  await p.watch(sec, (s) => { if (s.down && !slow) far = 0; else { far = Math.max(far, s.d); if (far - s.d >= (slow ? 0.4 : 1) || (s.contacts > c0 && s.touch)) { ok = s.t - from; return true; } } return false; });
  return ok;
}
/** After a hit: how far it went back along the line of the hit within 1.5 s, and whether it went down. */
async function aftermath(at, falls0) {
  const u = dir(at.p, at.z), log = []; await p.act(0.5, () => ({ keys: ['s'] }), log); await p.watch(1, () => false, log);
  const back = Math.max(...log.map((s) => along(at.z, s.z, u))), s = log.at(-1); return { back, fell: s.falls > falls0, impulse: Math.hypot(...s.impulse), low: Math.min(...log.map((s) => s.z[2])) };
}
/** It comes, or we make room, until we have a run-up. */
async function lineUp(d = 3.4) { if (slow) { await p.room(1.9); return p.watch(1); } await p.watch(12, (s) => !s.down && s.d < d + 0.5); const s = await p.seen(); if (s.d < d - 0.4) await p.room(d, true); return p.watch(0.3); }
const DO = {
  async P1(n) { await again(); if (n % 2) { const s0 = await p.seen(), b0 = toZ(s0); await p.act(4, (s) => (Math.abs(wrap(toZ(s) - b0)) > 2.7 ? null : { keys: ['a', 'shift', ...(s.d > 2.6 ? ['w'] : [])] })); await p.room(slow ? 2 : 4.5, true); }
    const s1 = await p.seen(), L = limit(s1.d), s = await p.watch(L * (slow ? 3 : 1) + 6, (s) => s.touch); return { ok: s.touch && s.t - s1.t <= L, seconds: s.touch ? s.t - s1.t : null, from: s1.d, behind: !!(n % 2), limit: L }; },
  async P2(n) { await again(); await p.act(1.5, () => ({ keys: ['a'] })); await p.act(1.5, () => ({ keys: ['d'] })); await p.act(4, (s) => ({ keys: ['a', ...(s.d < 1.6 ? ['s'] : s.d > 2.2 ? ['w'] : [])] }));
    const a = await p.seen(), b = await p.act(1.5, () => ({ keys: ['s', 'shift'] })); await p.act(1.6, (s) => ({ keys: ['a', 'shift', ...(s.d > 1.6 ? ['w'] : [])] })); await p.room(slow ? 1.8 : 2.4, true);
    const s1 = await p.seen(), L = limit(s1.d), s = await p.watch(L * (slow ? 3 : 1) + 6, (s) => s.touch); return { ok: s.touch && s.t - s1.t <= L, seconds: s.touch ? s.t - s1.t : null, escaped: b.d - a.d, limit: L }; },
  async C1() { await again(); const f0 = (await p.seen()).falls; let s = await p.watch(slow ? 60 : 20, (s) => s.touch); if (!s.touch) return { ok: false, why: 'never came' }; await p.watch(2); await p.room(1.5); await p.watch(0.3);
    const at = await p.hit({ run: false, press: 0.5 }); if (!at) return { ok: false, why: 'missed' }; const sec = await comesAgain((await p.seen()).t); s = await p.seen(); return { ok: sec !== null && (slow || s.falls === f0), seconds: sec, fell: s.falls - f0 }; },
  async C2() { const s0 = await lineUp(); const log = [], at = await p.hit({ press: 0.12 }, log); if (!at) return { ok: false, why: 'missed' }; const t0 = (await p.seen()).t, v = Math.max(...log.map((s) => Math.hypot(...s.pv))), a = await aftermath(at, s0.falls), sec = await comesAgain(t0); return { ok: sec !== null && a.back > 0.3, seconds: sec, speed: v, ...a }; },
  async C3(n) { const s0 = await lineUp(), miss = n % 3 === 2, offset = (n % 2 ? -1 : 1) * (miss ? 0.8 : 0.2); const at = await p.hit({ press: 0.12, offset, max: miss ? 1.1 : 4 }); const t0 = (await p.seen()).t;
    if (miss) { const s = await p.seen(), sec = await comesAgain(t0); return { ok: sec !== null, near_miss: true, touched: !!at, fell: s.falls > s0.falls, seconds: sec }; }
    if (!at) return { ok: false, why: 'missed' }; const a = await aftermath(at, s0.falls), sec = await comesAgain(t0); return { ok: sec !== null, offset, seconds: sec, ...a }; },
  async C4() { if (slow) return { ok: null, why: 'not played: it would take minutes to reach a wall' }; await again(); // lead it to the wall behind us, slip round it, hold it there
    await p.act(9, (s) => (s.p[0] > 11 ? null : { keys: ['s', ...(s.d < 2.5 ? ['shift'] : [])], look: Math.PI, most: 0.5 })); let s = await p.watch(40, (s) => s.z[0] > 10.2); if (s.z[0] < 10) return { ok: false, why: 'did not follow to the wall' };
    s = await p.act(3, (s) => (s.p[0] < s.z[0] - 0.7 ? null : { keys: [s.p[1] >= s.z[1] ? 'a' : 'd', 'shift', ...(s.d < 0.9 ? ['s'] : ['w'])] })); const f0 = s.falls, log = []; let c = null;
    await p.act(6, (s, t) => { if (c === null && s.touch && s.z[0] > 11) c = t; return (c !== null && t - c > 2) || t > 5.5 ? null : { keys: ['w'] }; }, log); const t0 = (await p.seen()).t, after = []; await p.act(1, () => ({ keys: ['s'] }), after);
    const v = Math.max(...after.slice(1).map((s, i) => (after[i].z[0] - s.z[0]) / Math.max(s.t - after[i].t, 0.005))), sec = await comesAgain(t0); s = await p.seen(); return { ok: sec !== null && c !== null && v < 2 && Math.max(...log.map((s) => s.z[0])) < 12, seconds: sec, held: c !== null, out: v, nearest_wall: 12 - Math.max(...log.map((s) => s.z[0])), fell: s.falls - f0 }; },
  async R1() { // knocked back hard, but on its feet
    for (let i = 0; i < 5; i++) { const s0 = await lineUp(3), at = await p.hit({ press: 0.03, offset: 0.05 }); if (!at) continue; const t0 = (await p.seen()).t, a = await aftermath(at, s0.falls), sec = await comesAgain(t0); if (!a.fell && a.back > 0.3) return { ok: sec !== null, seconds: sec, tries: i + 1, ...a }; } return { ok: null, why: 'it fell, or hardly moved, every time' }; },
  async R3() { if (slow) return { ok: null, why: 'it lives on the floor' }; // R2 on the way: a real fall; then another bearing, a bump while it rises, and room
    let at, s, i = 0; for (; i < 8; i++) { const s0 = await lineUp(); at = await p.hit({ press: 0.7, stop: (s) => s.falls > s0.falls }); s = await p.watch(1.2, (s) => s.down); if (s.down) break; } if (!s.down) return { ok: null, why: 'would not fall' };
    const tDown = s.t, b0 = toZ(s); await p.room(1.7); s = await p.act(5, (s) => (Math.abs(wrap(toZ(s) - b0)) > 1.8 || !s.down ? null : { keys: ['a', 'shift', ...(s.d < 1.4 ? ['s'] : s.d > 2 ? ['w'] : [])] })); const moved = Math.abs(wrap(toZ(s) - b0)) * 57.3;
    s = await p.watch(20, (s) => !s.down || s.z[2] > 0.55); const mid = s.down, r0 = s.rises, bump = await p.hit({ run: false, press: 0.3, max: 2.5 }); const t0 = (await p.seen()).t, sec = await comesAgain(t0); s = await p.seen(); return { ok: sec !== null, seconds: sec, charges: i + 1, moved, bumped: !!bump, while_rising: mid, down_to_pursuit: sec === null ? null : t0 + sec - tDown, falls: s.falls }; },
  async R2() { if (slow) return { ok: null, why: 'it lives on the floor' }; let s, i = 0; for (; i < 8; i++) { const s0 = await lineUp(); await p.hit({ press: 0.7, stop: (s) => s.falls > s0.falls }); s = await p.watch(1.2, (s) => s.down); if (s.down) break; } if (!s.down) return { ok: null, why: 'would not fall' }; const t0 = s.t, r0 = s.rises, sec = await comesAgain(t0); s = await p.seen(); return { ok: sec !== null, seconds: sec, charges: i + 1, falls: s.falls }; },
  async W1() { // a stall of 0.6 s in the middle of a run-in; then on as usual
    await lineUp(); const a = await p.state(); await p.hold('w', 'shift'); await sleep(250); await p.ev('(()=>{const t=performance.now();while(performance.now()-t<600);})()'); await sleep(150); await p.hold(); await sleep(1300); const b = await p.state(), v = await p.seen(), sec = await comesAgain(v.t); const c = await p.state();
    return { ok: sec !== null && b.missedTime - a.missedTime > 0.3 && Math.hypot(...v.pv) < 0.6 && c.resets === a.resets, seconds: sec, dropped: b.missedTime - a.missedTime, physics: b.simTime - a.simTime }; },
};
const all = {}; await again();
for (const id of which.split(',')) { all[id] = []; for (let n = 0; n < Number(count); n++) { const r = round(await DO[id](n)); all[id].push(r); console.log(id, n, JSON.stringify(r)); } }
const s = await p.state(), perf = round({ realtime: s.realtimeRatio, frame_p50_ms: s.frameMsP50, frame_p95_ms: s.frameMsP95, work_p95_ms: s.workMsP95, controller_ms: s.controlMsPerTick, physics_ms_per_s: s.physicsMsPerSimSecond, dropped_s: s.missedTime, minutes: s.wallTime / 60, falls: s.falls, rises: s.rises, writes_to_bodies: s.rootWrites, added_forces: s.nonMotorForces, warnings: await p.ev('__lab.warnings()') });
console.log('page', JSON.stringify(perf), p.logs.join('\n'));
const before = out && existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null, same = before && before.controller === s.policy && before.build === s.build, keep = same ? before.attempts : {}; // scenarios played before with the same page and controller stay
if (out) writeFileSync(out, JSON.stringify({ zombie, controller: s.policy, build: s.build, browser: s.browser, gpu: s.gpu, made: new Date().toISOString(), input: 'key, click and mouse events with pointer lock, headless Chrome', page: same && before.page.minutes > perf.minutes ? before.page : perf, attempts: { ...keep, ...all } }, null, 1));
await p.close();
