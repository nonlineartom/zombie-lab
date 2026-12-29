// Does it get up again on rubble after the player knocks it down? One letter a second: U up, d down. node tests/live/ground_watch.mjs URL seconds name:query ...
import { open, sleep } from './chrome.mjs';
const [url, seconds, ...jobs] = process.argv.slice(2);
await Promise.all([0, 1, 2].map(async (k) => { for (let i = k; i < jobs.length; i += 3) {
  const [name, q] = jobs[i].split(':'), t = await open(`${url}?zombie=${name}&watch&hints=0&sound=0&ui=0&${q}`, { w: 480, h: 320 }); let line = '', last = null, t0;
  try { await t.until('window.__lab && __lab.state().ready', 60000); const f = async () => JSON.parse(await t.ev('(()=>{const s=__lab.state();return JSON.stringify([s.simTime,s.down,s.falls,s.rises,s.distance])})()')); t0 = (await f())[0];
    while (last === null || last[0] - t0 < Number(seconds)) { await sleep(500); const s = await f(); if (last === null || Math.floor(s[0]) !== Math.floor(last[0])) line += s[1] ? 'd' : 'U'; last = s; }
    console.log(name.padEnd(14), line, `falls ${last[2]} rises ${last[3]} distance ${last[4].toFixed(1)}`); } catch (e) { console.log(name, 'ERR', String(e).slice(0, 160)); }
  await t.close?.();
} })); process.exit(0);
