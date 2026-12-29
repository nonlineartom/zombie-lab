// One picture per zombie a moment after it sets off, as the player sees it: node tests/live/portraits.mjs URL FOLDER seconds name ...
import { open, sleep } from './chrome.mjs';
const [url, folder, seconds, ...names] = process.argv.slice(2);
await Promise.all([0, 1, 2].map(async (k) => { for (let i = k; i < names.length; i += 3) {
  const t = await open(`${url}?zombie=${names[i]}&auto&hints=0&sound=0&ui=0`, { w: 900, h: 900 });
  try { await t.until('window.__lab && __lab.state().ready', 60000); await sleep(1000 * Number(seconds)); await t.shot(`${folder}/${names[i]}.png`); console.log(names[i], await t.ev('(()=>{const s=__lab.state();return [s.distance?.toFixed(2),s.down,s.falls,s.fps].join(" ")})()')); if (t.logs?.length) console.log('  log', String(t.logs.slice(0, 3)).slice(0, 300)); }
  catch (e) { console.log(names[i], 'ERR', String(e).slice(0, 200)); }
  await t.close?.();
} }));
process.exit(0);
