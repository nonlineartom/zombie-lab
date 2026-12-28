// One uncut first-person recording with the page's own V key, played with real keys and mouse, and its trace beside it.
//   node tests/live/record.mjs URL ZOMBIE FOLDER [takes]
// Standard zombie: it comes; a run-in it survives (knock-back, saved stumble); it comes again; a fall; it is given room, gets up and
// comes again. Crawler: it drags itself to the player, is walked round, comes again, is shoved back, and comes again.
// A take that does not contain all of that is thrown away and counted. Then the trace is read back to say when each thing happened.
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { person, sleep, toZ, wrap } from './person.mjs';
const [url, zombie, folder, takes = '5'] = process.argv.slice(2), slow = zombie === 'legless';
const box = mkdtempSync(join(process.env.LIVE_TMP ?? tmpdir(), 'zl-rec-')), p = await person(`${url}?zombie=${zombie}`, { w: 1600, h: 900, downloads: box });
await p.ready(); await p.enter(); p.low = slow;

async function standard() {
  const got = {}; let s = await p.watch(3); s = await p.act(1.6, () => ({ keys: ['d'] })); s = await p.watch(25, (s) => s.touch); await p.watch(1.3); // sidestep, it follows, it gets hold
  await p.room(3.3, true); await p.watch(0.4);
  for (let i = 0; i < 3 && !got.saved; i++) { const f0 = (await p.seen()).falls, at = await p.hit({ press: 0.03, offset: 0.05 }); if (!at) return null; await p.act(0.4, () => ({ keys: ['s'] })); s = await p.watch(2.2); if (s.falls > f0) return null; got.saved = true; await p.watch(9, (s) => s.touch || s.d < 1.1); }
  for (let i = 0; i < 5; i++) { await p.room(3.4, true); await p.watch(0.3); const f0 = (await p.seen()).falls; await p.hit({ press: 0.7, offset: 0.1, stop: (s) => s.falls > f0 }); await p.act(0.5, () => ({ keys: ['s'] })); s = await p.watch(1, (s) => s.falls > f0 && s.down); if (s.falls > f0) { got.fell = true; break; } await p.watch(1.5); }
  if (!got.fell) return null;
  await p.room(2.6); const b0 = toZ(await p.seen()); await p.act(4, (s) => (Math.abs(wrap(toZ(s) - b0)) > 1 || !s.down ? null : { keys: ['a', ...(s.d < 2.2 ? ['s'] : [])] })); // round it while it is down
  s = await p.watch(12, (s) => !s.down); if (s.down) return null; s = await p.watch(18, (s) => s.touch); await p.watch(1.2); return s.touch ? got : null;
}
async function crawler() {
  let s = await p.watch(40, (s) => s.touch); if (!s.touch) return null; await p.watch(1.5); const b0 = toZ(s);
  await p.room(1.5); await p.act(6, (s) => (Math.abs(wrap(toZ(s) - b0)) > 1.3 ? null : { keys: ['a', ...(s.d < 1.3 ? ['s'] : [])] })); s = await p.watch(40, (s) => s.touch); if (!s.touch) return null; await p.watch(1);
  await p.room(2.1, true); await p.watch(0.5); if (!(await p.hit({ press: 0.03 }))) return null; await p.act(0.4, () => ({ keys: ['s'] })); await p.watch(1); await p.room(1.7); const from = (await p.seen()).d; s = await p.watch(45, (s) => s.d < from - 0.6); return s.d < from - 0.5 ? {} : null; // it comes on again, 0.6 m by its own arms
}
let file = null, n = 0;
for (; n < Number(takes) && !file; n++) {
  await p.tap('r'); await sleep(300); await p.tap('v'); await p.t.until('__lab.state().recording', 4000); const ok = await (slow ? crawler() : standard());
  await p.hold(); await sleep(300); await p.tap('v'); await p.t.until('!__lab.state().recording', 15000); await sleep(400); await p.tap('w'); // the trace saves with the next key
  let list = []; for (let i = 0; i < 100; i++) { list = readdirSync(box); if (list.length === 2 && list.every((f) => /\.(mp4|webm|json)$/.test(f))) break; await sleep(150); }
  console.log(`take ${n + 1}: ${ok ? 'complete' : 'something was missing'}; ${list.join(', ')}`);
  if (ok && list.length === 2) { for (const f of list) renameSync(join(box, f), join(folder, f)); file = list.find((f) => /json$/.test(f)); } else for (const f of list) rmSync(join(box, f));
}
const s = await p.state(); console.log(`frames p50 ${s.frameMsP50.toFixed(1)} p95 ${s.frameMsP95.toFixed(1)} ms while recording, real time x${s.realtimeRatio.toFixed(3)}; ${p.logs.join('\n') || 'no page errors'}`); await p.close(); rmSync(box, { recursive: true, force: true });
if (file) {
  const t = JSON.parse(readFileSync(join(folder, file), 'utf8')), c = Object.fromEntries(t.columns.map((k, i) => [k, i])), at = (x) => t.rows.reduce((a, r) => (Math.abs(r[0] - x) < Math.abs(a[0] - x) ? r : a));
  console.log(`${file}: ${t.seconds} s, ${t.rows.length} rows, ${t.frames.rows.length} frames, controller ${t.policy}, build ${t.build}`);
  let last = -9; for (const e of t.events) {
    if (e.type === 'contact' && e.t - last > 1.5) { const r = at(e.t), v = Math.hypot(r[c.player_vx], r[c.player_vy]), dx = r[c.pelvis_x] - r[c.player_x], dy = r[c.pelvis_y] - r[c.player_y], d = Math.hypot(dx, dy), back = Math.max(...t.rows.filter((q) => q[0] >= e.t && q[0] < e.t + 1.5).map((q) => ((q[c.pelvis_x] - r[c.pelvis_x]) * dx + (q[c.pelvis_y] - r[c.pelvis_y]) * dy) / d)); console.log(`  ${e.t.toFixed(1)} s contact, player ${v.toFixed(1)} m/s, it goes back ${back.toFixed(2)} m`); last = e.t; }
    if (['fall', 'rise', 'reset', 'off_belly', 'on_belly'].includes(e.type)) console.log(`  ${e.t.toFixed(1)} s ${e.type}`);
  }
}
process.exit(file ? 0 : 1);
