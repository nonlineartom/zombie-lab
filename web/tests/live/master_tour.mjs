// A tour of the master lab as frames with their times: node tests/live/master_tour.mjs URL FOLDER  -> FOLDER/00001.jpg ... and list.txt for ffmpeg's concat
import { writeFileSync } from 'node:fs';
import { open, sleep } from './chrome.mjs';
const [url, folder] = process.argv.slice(2), t = await open(`${url}master.html?zombie=big_head&ground=rubble&hard=0.6&seed=2`, { w: 1280, h: 760 }), L = `document.querySelector('iframe').contentWindow.__lab`; await t.until(`${L} && ${L}.state().ready`, 60000); await sleep(800);
let on = true, n = 0, last = 0; const rows = [], film = (async () => { while (on) { const f = `${String(++n).padStart(5, '0')}.jpg`, at = performance.now(); await t.shot(`${folder}/${f}`); if (n > 1) rows.push(`duration ${((at - last) / 1000).toFixed(3)}`); rows.push(`file '${f}'`); last = at; } })();
const click = (q) => t.ev(`(()=>{const e=document.querySelector('${q}');e.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'});e.click()})()`), ready = async () => { await sleep(700); await t.until(`${L} && ${L}.state().ready`, 60000); };
await sleep(3500); await click('[data-zombie="stilt_legs"]'); await sleep(250); await click('[data-ground="blocks"]'); await ready(); await sleep(4200);
await click('[data-zombie="knuckle_brute"]'); await sleep(250); await click('[data-ground="broken"]'); await ready(); await sleep(4200); await click('#tab-crowd'); await sleep(6500); await click('[data-scene="wild"]'); await sleep(8500);
on = false; await film; writeFileSync(`${folder}/list.txt`, rows.join('\n') + '\n'); console.log(n, 'frames'); await t.close?.(); process.exit(0);
