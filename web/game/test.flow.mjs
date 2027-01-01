// The awkward moments, in the built page: retry, a dropped connection and a wave that starts while on a crate. node game/test.flow.mjs <folder> <part>
import assert from 'node:assert/strict'; import { open, sleep } from '../tests/live/chrome.mjs';
const [dir, part] = process.argv.slice(2), url = process.env.GAME ?? 'http://localhost:4180', sizes = { flow: [1280, 720, ''], drop: [1280, 720, ''] }[part], c = await open(`${url}/?test&seed=5${sizes[2]}`, { w: sizes[0], h: sizes[1] });
const clear = async () => { await c.until("(()=>{dw.me.hp=100;for(let i=0;i<dw.bind.slots.length;i++)if(dw.now?.state[i]===1)dw.kill(i);return dw.calm()>=0})()", 60000); };
try {
  await c.until("window.dw&&dw.state==='title'&&dw.now", 30000);
  await c.ev("document.getElementById('play').click()"); await c.until("dw.state==='play'", 20000);
  if (part === 'flow') {
    await c.ev('dw.hurt(500,0,0,false)'); await sleep(2500); await c.ev("document.getElementById('again').click()"); await c.until("dw.state==='play'"); await sleep(600); assert.equal(await c.ev('dw.me.fall'), 0); assert(Math.abs(await c.ev('dw.camera.position.y-dw.me.z') - 1.62) < 0.06, 'eye height after a retry');
    await c.ev("dw.me.yaw=Math.atan2(2.6,.8)"); await c.ev("dw.keys.add('KeyW')"); await c.until('dw.me.y>1.1'); await c.ev('dw.leap()'); await c.until('dw.me.y>2.35', 4000); await c.ev("dw.keys.clear()"); await sleep(500); const z = await c.ev('dw.me.z'); assert(z > 3, `on the crate: ${z}`); await clear(); await c.until('dw.n===2&&dw.calm()<0', 20000); await sleep(2500); const p = await c.ev('({z:dw.me.z,y:dw.me.y})'); assert(Math.abs(p.z - z) < 0.1 && p.y > 1.9, `after the wave change: ${JSON.stringify(p)}`); await c.shot(`${dir}/crate.jpg`);
    for (let n = 3; n < 5; n++) { await clear(); await c.until(`dw.n===${n}&&dw.calm()<0`, 20000); assert(await c.ev('dw.asked()') <= 2 && await c.ev('dw.asked()') >= 0); }
  } else if (part === 'drop') {
    await sleep(2500); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); for (const n of [2, 3]) { await clear(); if (n === 2) { await c.until('dw.n===2&&dw.calm()<0', 20000); } } await sleep(11000); const stuck = await c.ev("({n:dw.n,calm:dw.calm(),e:document.getElementById('error').textContent})");
    await c.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await c.until('dw.n===3&&dw.calm()<0', 20000); await sleep(1500); assert.equal(await c.ev("document.getElementById('error').style.display"), 'none'); console.log('while offline', JSON.stringify(stuck));
  }
  assert(!c.logs.some((l) => /EXCEPTION/.test(l)), c.logs.join('\n')); console.log(part, 'ok');
} catch (e) { console.log(part, 'FAILED', e.message); await c.shot(`${dir}/${part}_fail.jpg`).catch(() => {}); process.exitCode = 1; } finally { await c.close(); } process.exit();
