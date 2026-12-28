// W1 in the real page: the same few seconds of play at 30 pictures a second, at the screen's rate, and as fast as the machine can go.
//   node tests/live/rates.mjs URL [zombie] [out.json]
import { writeFileSync } from 'node:fs';
import { person, sleep } from './person.mjs';
const [url = 'http://localhost:4173/', zombie = 'office_worker', out] = process.argv.slice(2), rows = [];
const HALF = '(()=>{const real=window.requestAnimationFrame.bind(window);let odd=false;window.requestAnimationFrame=(f)=>real((t)=>{odd=!odd;odd?real(f):f(t)})})()'; // every picture waits for a second screen refresh
for (const [name, options] of [['30', { before: HALF }], ['screen', {}], ['unlimited', { flags: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] }]]) {
  const p = await person(`${url}?zombie=${zombie}`, options); await p.ready(); await p.enter();
  for (let n = 0; n < 3; n++) {
    await p.tap('r'); await sleep(200); const a = await p.seen(), w0 = await p.state(); const s = await p.watch(14, (s) => s.d < 3.1), at = await p.hit({ press: 0.1 }), z = at?.z; const log = []; await p.watch(1.5, () => false, log); const b = await p.state();
    const u = [at.z[0] - at.p[0], at.z[1] - at.p[1]], m = Math.hypot(...u); rows.push({ rate: name, came_m_per_s: (a.d - s.d) / (s.t - a.t), impulse: Math.max(...log.map((s) => Math.hypot(...s.impulse))), back: Math.max(...log.map((s) => ((s.z[0] - z[0]) * u[0] + (s.z[1] - z[1]) * u[1]) / m)), physics_per_wall: (b.simTime - w0.simTime) / (b.wallTime - w0.wallTime), dropped: b.missedTime - w0.missedTime });
  }
  const s = await p.state(); rows.push({ rate: name, frame_p50_ms: s.frameMsP50, frame_p95_ms: s.frameMsP95, work_p95_ms: s.workMsP95, warnings: await p.ev('__lab.warnings()'), bodies_moved: s.rootWrites }); await p.close();
}
const text = JSON.stringify(rows, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)); console.log(text.replace(/\},/g, '},\n')); if (out) writeFileSync(out, text);
