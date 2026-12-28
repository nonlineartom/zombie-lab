// The page's own recording (V) of a zombie started on the floor (F), seen by a player who stands and watches, then lets it come.
//   node tests/live/floor_clip.mjs URL ZOMBIE FOLDER [seconds]
import { mkdtempSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { person, sleep } from './person.mjs';
const [url, zombie, folder, seconds = '16'] = process.argv.slice(2), box = mkdtempSync(join(tmpdir(), 'zl-floor-')), p = await person(`${url}?zombie=${zombie}`, { w: 1600, h: 900, downloads: box });
await p.ready(); await p.enter(); await p.tap('f'); await sleep(150); await p.tap('v'); await p.t.until('__lab.state().recording', 4000);
await p.watch(Number(seconds)); await p.hold(); await sleep(300); await p.tap('v'); await p.t.until('!__lab.state().recording', 15000); await sleep(400); await p.tap('w'); await sleep(2500);
for (const f of readdirSync(box)) if (/\.(mp4|json)$/.test(f)) { renameSync(join(box, f), join(folder, f)); console.log(f); }
await (p.close?.() ?? p.t.close?.()); process.exit(0);
