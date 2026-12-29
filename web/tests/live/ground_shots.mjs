// Outside view of zombies on uneven ground, pictures at given seconds: node tests/live/ground_shots.mjs URL FOLDER name:query ...
import { open, sleep } from './chrome.mjs';
const [url, folder, ...jobs] = process.argv.slice(2), at = [2, 5, 9];
await Promise.all([0, 1].map(async (k) => { for (let i = k; i < jobs.length; i += 2) {
  const [name, q] = jobs[i].split(':'), t = await open(`${url}?zombie=${name}&watch&hints=0&sound=0&ui=0&${q}`, { w: 960, h: 640 });
  try { await t.until('window.__lab && __lab.state().ready', 60000); let was = 0; for (const s of at) { await sleep(1000 * (s - was)); was = s; await t.shot(`${folder}/${name}_${s}.jpg`); } console.log(name, await t.ev('(()=>{const s=__lab.state();return JSON.stringify([s.distance,s.down,s.falls,s.rises])})()'), String(t.logs ?? '').slice(0, 200)); } catch (e) { console.log(name, 'ERR', String(e).slice(0, 200)); }
  await t.close?.();
} })); process.exit(0);
