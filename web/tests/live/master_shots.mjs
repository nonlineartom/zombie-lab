// The master lab in a real browser: node tests/live/master_shots.mjs URL FOLDER   pictures of a zombie on rubble, a changed choice, a crowd scene and a phone-sized window.
import { open, sleep } from './chrome.mjs';
const [url, folder] = process.argv.slice(2);
const t = await open(`${url}master.html?zombie=two_heads&ground=blocks&hard=0.6&seed=6`, { w: 1440, h: 860 }); const inner = `document.querySelector('iframe').contentWindow.__lab`;
await t.until(`${inner} && ${inner}.state().ready`, 60000); await sleep(3500); await t.shot(`${folder}/m1.jpg`);
await t.ev(`document.querySelector('[data-zombie="bride"]').click()`); await t.ev(`document.querySelector('[data-ground="rubble"]').click()`); await sleep(900); await t.until(`${inner} && ${inner}.state().ready`, 60000); await sleep(3000); await t.shot(`${folder}/m2.jpg`); console.log(await t.ev('location.search'), await t.ev(`document.querySelector('iframe').src`), await t.ev(`document.getElementById('play').href`));
await t.ev(`document.querySelector('[data-zombie="nurse"]').click()`); await sleep(500); console.log('warning:', await t.ev(`document.getElementById('warn').textContent`));
await t.ev(`document.getElementById('tab-crowd').click()`); await sleep(9000); await t.shot(`${folder}/m3.jpg`); console.log('cards', await t.ev(`document.querySelectorAll('[data-zombie]').length`), 'logs', String(t.logs).slice(0, 300)); await t.close?.();
const p = await open(`${url}master.html?zombie=big_head&ground=rubble`, { w: 390, h: 844, dpr: 2 }); await p.until(`${inner} && ${inner}.state().ready`, 60000); await sleep(3000); await p.shot(`${folder}/m4.jpg`); console.log('sideways scroll', await p.ev('document.documentElement.scrollWidth > innerWidth')); await p.close?.(); process.exit(0);
