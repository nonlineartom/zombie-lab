// Exercise the browser solver and the controls on the same four-way run.
import assert from 'node:assert/strict';
import {open} from './chrome.mjs';
const base=process.env.HUNT_URL||'http://127.0.0.1:4173';
async function inspect(w,h){
  const page=await open(base+'/contact.html?seed=69437&body=runner',{w,h});
  const {ev,until}=page;
  const click=s=>ev('document.querySelector('+JSON.stringify(s)+').click()');
  const key=code=>ev('document.dispatchEvent(new KeyboardEvent("keydown",{code:'+JSON.stringify(code)+'}))');
  const seek=t=>ev('document.querySelector("#time").value='+t+';document.querySelector("#time").dispatchEvent(new Event("input"))');
  const read=s=>ev('document.querySelector('+JSON.stringify(s)+').textContent');
  const ready=async()=>{
    await until('document.querySelector("#grid")?.getAttribute("aria-busy")==="false"',65000);
    assert.equal(await ev('document.querySelector("#wait").hidden'),true,await read('#wait'));
  };
  try{
    await ready();
    assert.equal(await ev('document.querySelector("#body").options.length'),26);
    assert.equal(await ev('document.querySelectorAll(".strip").length'),4);
    assert.equal(await ev('document.querySelectorAll(".bout:not([hidden])").length'),4);
    for(const [width,height] of w>900?[[320,520],[568,320],[w,h]]:[[w,h]]){
      await page.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      assert.ok(await ev('document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight'),
        'Four-way attack grid at '+width+'×'+height);
      assert.ok(await ev('[...document.querySelectorAll("header button,header select,#transport,#view")].every(e=>e.getBoundingClientRect().right<=innerWidth)'));
    }
    assert.equal(await ev('[...document.querySelectorAll(".bout")].every(b=>b.querySelector(".tag").getBoundingClientRect().right<=b.querySelector(".loss").getBoundingClientRect().left)'),true);
    const events=await ev('[...document.querySelectorAll(".strip button")].map(b=>b.title)');
    assert.ok(events.length>=8);
    assert.ok(events.includes('Aggressive · Bite −14 HP · 2.055 s'));
    await seek(4400);
    await until('document.querySelector("#clock").textContent==="4.400 s"');
    assert.deepEqual(await ev('[...document.querySelectorAll(".loss")].map(b=>b.textContent)'),['−18 HP','−15 HP','−9 HP','−16 HP']);
    await click('.strip:first-child .hit');
    await until('document.querySelector("#clock").textContent==="1.715 s"');
    assert.match(await read('.intent'),/hand −4 HP/);
    await click('#ahead');
    await until('document.querySelector("#clock").textContent==="1.720 s"');
    assert.equal(await read('.intent'),'Parry');
    await key('BracketLeft');
    await until('document.querySelector("#clock").textContent==="1.715 s"');
    await key('ArrowRight');
    await until('document.querySelector("#clock").textContent==="1.735 s"');
    await click('.bout');
    assert.equal(await ev('document.querySelectorAll(".bout:not([hidden])").length'),1);
    await click('.strip:nth-child(2) .hit');
    assert.equal(await read('.bout:not([hidden]) .tag'),'FFast');
    await key('Escape');await key('Digit4');
    assert.equal(await read('.bout:not([hidden]) .tag'),'CClever');
    await click('#reset');
    assert.equal(await ev('document.querySelectorAll(".bout:not([hidden])").length'),4);
    await click('#points');await click('#rate');
    assert.equal(await ev('document.querySelector("#points").getAttribute("aria-pressed")'),'false');
    assert.equal(await read('#rate'),'1×');
    await key('KeyR');
    await until('document.querySelector("#play").getAttribute("aria-label")==="Pause"');
    await key('KeyG');await ready();
    assert.equal(await ev('document.querySelector("#defend").getAttribute("aria-pressed")'),'false');
    assert.equal(await ev('document.querySelectorAll(".strip .guard").length'),0);
    await key('KeyG');await ready();
    assert.deepEqual(await ev('[...document.querySelectorAll(".strip button")].map(b=>b.title)'),events);
    await ev('const choose=(id,s)=>{const b=document.getElementById(id);b.value=s;b.dispatchEvent(new Event("change"))};choose("lead","left")');
    await ready();
    assert.ok(await ev('location.search.includes("lead=left")&&!document.querySelector("#lead").disabled'));
    await ev('choose("lead","")');await ready();
    assert.deepEqual(await ev('[...document.querySelectorAll(".strip button")].map(b=>b.title)'),events);
    assert.ok(await ev('!location.search.includes("lead=")'));
    // The illustrated Runner case. The same three roles change the
    // striking hand while Clever leads with the left both times.
    for(let j=0;j<3;j++){await key('KeyN');await ready()}
    await ev('choose("lead","left")');await ready();
    assert.match(await read('#start'),/69440 · Hand trial/);
    const hands=()=>ev('[...document.querySelectorAll(".strip")].map(e=>[...e.querySelectorAll("button")].map(b=>b.title).find(t=>t.includes("hand"))?.split(" · ")[1])');
    assert.deepEqual(await hands(),['Left hand −3 HP','Left hand −5 HP','Left hand −6 HP','Left hand −7 HP']);
    await ev('choose("lead","right")');await ready();
    assert.ok(await ev('location.search.includes("lead=right")'));
    assert.deepEqual(await hands(),['Right hand −5 HP','Right hand −6 HP','Right hand −4 HP','Left hand −7 HP']);
    await ev('choose("body","armless");choose("motion","weave")');
    await ready();
    assert.ok(await ev('document.querySelector("#lead").disabled&&!location.search.includes("lead=")'));
    assert.ok(await ev('document.title.startsWith("Armless man")&&location.search.includes("motion=weave")'));
    assert.equal(await ev('[...document.querySelectorAll(".strip button")].some(b=>/hand|grip/i.test(b.title))'),false);
    await key('KeyN');await ready();
    assert.match(await read('#start'),/69441/);
    assert.deepEqual(page.logs.filter(x=>/error|exception|invalid_operation/i.test(x)),[]);
    console.log(w+'×'+h,'four attacks,',events.length,'contacts, hand trials, guard, new start, armless and seeking OK');
  }finally{await page.close()}
}
await inspect(1280,740);
await inspect(390,844);
