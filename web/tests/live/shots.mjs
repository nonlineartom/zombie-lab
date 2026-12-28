// Takes for the film: the real page, real keys, the page's own recorder (V) with its sound. Nothing is staged but where a scene starts.
//   node tests/live/shots.mjs URL FOLDER shot,shot,...
import { mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { person, sleep } from './person.mjs';

const up = (s) => -Math.atan2(1.62 - 1.95, Math.max(s.d, 0.5)); // the stalker's face is above yours
const SHOTS = {
  farmer: { zombie: 'farmer', floor: true, run: (p) => p.watch(21) },
  worker_side: { zombie: 'office_worker', floor: true, side: true, run: (p) => p.watch(13) },
  nurse: { zombie: 'nurse', run: (p) => p.watch(16) },
  crawler: { zombie: 'legless', run: (p) => p.watch(15), low: true },
  hit: { zombie: 'one_arm', run: async (p) => {
    await p.watch(4.5, (s) => s.d < 2.6); await p.room(3.2, true); await p.watch(0.4);
    for (let i = 0; i < 4; i++) { const f = (await p.seen()).falls; await p.hit({ press: 0.7, offset: 0.08, stop: (s) => s.falls > f }); await p.act(0.5, () => ({ keys: ['s'] })); if ((await p.seen()).falls > f) break; await p.room(3.2, true); }
    await p.room(2.8); await p.watch(14, (s) => s.touch); await p.watch(1.5);
  } },
  giant: { zombie: 'bloated_giant', floor: true, run: (p) => p.watch(15) },
  teen: { zombie: 'hoodie_teen', run: (p) => p.watch(9) },
  stalker: { zombie: 'lanky_stalker', run: (p) => p.act(12, (s) => ({ pitch: s.d < 2.2 ? up(s) : undefined })) },
  mutant: { zombie: 'mutant_arm', run: (p) => p.act(12, (s) => ({ pitch: s.d < 1.4 ? -0.42 : undefined })) },
  builder: { zombie: 'builder', run: (p) => p.watch(13) },
  worker: { zombie: 'office_worker', run: (p) => p.watch(12) },
  eyes: { zombie: 'hoodie_premium', run: (p) => p.watch(10) },
};
const [url, folder, names] = process.argv.slice(2);
for (const name of (names ?? Object.keys(SHOTS).join(',')).split(',')) {
  const shot = SHOTS[name], box = mkdtempSync(join(tmpdir(), 'zl-shot-')), p = await person(`${url}?zombie=${shot.zombie}`, { w: 1920, h: 1080, downloads: box });
  try {
    await p.ready(); await p.enter(); p.low = !!shot.low;
    if (shot.side) { await p.tap('c'); await sleep(80); await p.tap('c'); await sleep(200); }
    await p.tap(shot.floor ? 'f' : 'r'); await sleep(60); await p.tap('v'); await p.t.until('__lab.state().recording', 4000);
    await shot.run(p);
    await p.hold(); await sleep(150); await p.tap('v'); await p.t.until('!__lab.state().recording', 20000); await sleep(400); await p.tap('w'); await sleep(2500);
    const film = readdirSync(box).find((f) => /\.mp4$/.test(f)); if (film) renameSync(join(box, film), join(folder, `${name}.mp4`));
    const s = await p.state(); console.log(name, film ? 'saved' : 'NOT SAVED', `falls ${s.falls} rises ${s.rises}, picture ${s.frameMsP95?.toFixed(1)} ms`, p.logs.join(' | ').slice(0, 160));
  } catch (e) { console.log(name, 'FAILED', String(e).slice(0, 200)); }
  await p.close(); rmSync(box, { recursive: true, force: true });
}
process.exit(0);
