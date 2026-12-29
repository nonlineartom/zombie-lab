// The page's own recording of a zombie on uneven ground, seen from outside while the autopilot plays: node tests/live/ground_clip.mjs URL FOLDER seconds name:query[:file] ...   (query still_player: he stands and waits instead of the autopilot)   -> FOLDER/name.mp4
import { mkdtempSync, readdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { open, sleep } from './chrome.mjs';
const [url, folder, seconds, ...jobs] = process.argv.slice(2);
await Promise.all([0, 1].map(async (k) => { for (let i = k; i < jobs.length; i += 2) {
  const [name, q, as = name] = jobs[i].split(':'), box = mkdtempSync(join(tmpdir(), 'zl-gr-')), t = await open(`${url}?zombie=${name}${/still_player/.test(q) ? '&auto' : '&watch'}&save&hints=0&ui=0&${q}`, { w: 1280, h: 720, downloads: box });
  const tap = async () => { for (const type of ['keyDown', 'keyUp']) await t.send('Input.dispatchKeyEvent', { type, code: 'KeyV', key: 'v', windowsVirtualKeyCode: 86 }); };
  try {
    await t.until('window.__lab && __lab.state().ready', 60000); await sleep(400); if (/still_player/.test(q)) for (const type of ['keyDown', 'keyUp']) await t.send('Input.dispatchKeyEvent', { type, code: 'KeyC', key: 'c', windowsVirtualKeyCode: 67 }); await sleep(100); await tap(); await t.until('__lab.state().recording', 5000);
    await sleep(1000 * Number(seconds)); await tap(); await t.until('!__lab.state().recording', 30000);
    let f; for (let n = 0; n < 40 && !(f = readdirSync(box).find((x) => x.endsWith('.mp4'))); n++) await sleep(500); await sleep(600);
    if (f) { renameSync(join(box, f), join(folder, `${as}.mp4`)); console.log(name, (statSync(join(folder, `${as}.mp4`)).size / 1e6).toFixed(1), 'MB', await t.ev('JSON.stringify([__lab.state().falls,__lab.state().rises])')); } else console.log(name, 'no file', readdirSync(box));
  } catch (e) { console.log(name, 'ERR', String(e).slice(0, 200)); }
  await t.close?.();
} })); process.exit(0);
