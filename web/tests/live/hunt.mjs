// Run against npm run preview. Uses a private headless profile on loopback.
// CHROME=... HUNT_URL=http://127.0.0.1:4173 node tests/live/hunt.mjs
import assert from 'node:assert/strict';
import {open} from './chrome.mjs';
import {yardHunt,districtHunt,fullHunt,ambushHunt} from '../../src/huntScenes.ts';
const base=process.env.HUNT_URL||'http://127.0.0.1:4173';
const events=`
window.samples=[];
const StandardWorker=window.Worker;
window.Worker=class extends StandardWorker {
  constructor(...args){
    super(...args);
    this.addEventListener('message',e=>{
      for(const f of e.data.frames||[]){
        const h=f.hunt;
        if(!h)continue;
        if(f.t===0)window.samples.push({roles:[...h.roles],pos:[...f.pos]});
        if(f.t===0){window.maxHeard=0;window.hasRush=false}
        if(f.handoff?.traces?.some(x=>x&16))window.hasRush=true;
        window.maxHeard=Math.max(window.maxHeard,Math.max(...h.heard));
        window.recentHunt={t:f.t,heard:Math.max(...h.heard),call:Math.max(...h.call)};
        window.highCall=Math.max(window.highCall||0,window.recentHunt.call);
      }
    });
  }
};`;
async function trial(q,w,h,count){
  const page=await open(base+'/horde.html?'+q,{w,h,before:events});
  const {ev,until,send}=page;
  const click=async selector=>{
    const pt=await ev('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:r.x+r.width*.5,y:r.y+r.height*.5}})()');
    for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...pt,button:'left',clickCount:1});
  };
  const tap=async (code,key,modifiers=0)=>{
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key,modifiers});
  };
  async function vary(){
    const initial=await ev('samples.at(-1)'),index=await ev('samples.length');
    const address=()=>ev('Object.fromEntries(new URL(location.href).searchParams)');
    const start=+(await address()).shuffle||0;
    for(let j=1;j<=2;j++){
      if(j===1)await tap('KeyU','U',8);
      else await ev('document.querySelector("#mix").value="vary";document.querySelector("#mix").dispatchEvent(new Event("change"))');
      await until('samples.length==='+String(index+j)+'&&recentHunt.t>.4');
      assert.deepEqual(await ev('samples.at(-1)'),initial,'Vary moved a spawn or reassigned a role');
      const q=await address();
      assert.equal(q.roles,initial.roles.map(i=>'afbc'[i]).join(''));
      assert.equal(+q.shuffle,start+j);
      assert.equal(await ev('document.querySelector("#mix").value'),'custom');
    }
    await tap('KeyR','r');
    await until('samples.length==='+String(index+3)+'&&recentHunt.t>.2');
    assert.deepEqual(await ev('samples.at(-1)'),initial);
    assert.equal(+(await address()).shuffle,start+2);
    await tap('KeyU','u');
    await until('samples.length==='+String(index+4)+'&&!location.search.includes("roles=")&&recentHunt.t>.2');
    if(count===4)assert.ok((await ev('samples.at(-1).roles')).every((k,i)=>k!==initial.roles[i]));
  }
  async function edit(){
    if(count===23){assert.equal(await ev('!!document.querySelector("#assign")'),false);return}
    await click('#roles button:first-child');
    await until('!document.querySelector("#assign").hidden&&document.querySelector("#assign button").getAttribute("aria-pressed")==="true"');
    const old=await ev('samples.at(-1)'),n=await ev('samples.length');
    const i=+await ev('new URL(location.href).searchParams.get("who")');
    assert.equal(old.roles[i],0);
    const link=new URL(await ev('document.querySelector("#assign a").href'));
    assert.ok(link.pathname.endsWith('/contact.html')&&link.searchParams.has('body')&&link.searchParams.has('seed'));
    await click('#assign button:nth-of-type(2)');
    await until('samples.length==='+String(n+1)+'&&location.search.includes("roles=")&&recentHunt.t>.25');
    const next=await ev('samples.at(-1)');
    assert.deepEqual(next.pos,old.pos);
    assert.equal(next.roles[i],1);
    assert.equal(next.roles.filter((a,j)=>old.roles[j]!==a).length,count===4?2:1);
    assert.equal(await ev('document.querySelector("#mix").value'),'custom');
    const encoded=await ev('new URL(location.href).searchParams.get("roles")');
    assert.equal(encoded,next.roles.map(j=>'afbc'[j]).join(''));
    await tap('KeyR','r');
    await until('samples.length==='+String(n+2)+'&&recentHunt.t>.25');
    assert.deepEqual(await ev('samples.at(-1)'),next);
    await ev('document.querySelector("#mix").value="mixed";document.querySelector("#mix").dispatchEvent(new Event("change"))');
    await until('samples.length==='+String(n+3)+'&&!location.search.includes("roles=")&&recentHunt.t>.2');
    if(count===4)assert.deepEqual(await ev('samples.at(-1)'),old);
    else assert.equal(new Set(await ev('samples.at(-1).roles')).size,4);
  }
  try{
    await until('document.getElementById("load")?.hidden && window.recentHunt?.t>.5',60000);
    const start=await ev('samples.at(-1)');
    assert.equal(start.roles.length,count);
    assert.equal(new Set(start.roles).size,4);
    assert.ok(await ev('document.querySelectorAll("#hunt-tags span:not([hidden])").length>0'));
    assert.equal(await ev('Array.from(document.querySelectorAll("#roles output"),e=>+e.value).reduce((a,b)=>a+b,0)'),count);
    const clear=await ev(`(()=>{const ids=['#hunt','#defense','#scale','#variants','#map','#experiment'];
      const boxes=ids.map(id=>[id,document.querySelector(id).getBoundingClientRect()]).filter(([,b])=>b.width*b.height>0);
      const a=boxes[0][1];
      return boxes.slice(1).filter(([,b])=>a.right>b.x&&a.x<b.right&&a.bottom>b.y&&a.y<b.bottom).map(e=>e[0])})()`);
    assert.deepEqual(clear,[],'Pack controls overlap '+clear);
    await click('#roles button:last-child');
    await until('document.querySelector("[data-view=close]").getAttribute("aria-pressed")==="true"');
    await until('document.querySelector("#readout").textContent.length>0');
    if(count===23&&w<470){
      await until('document.getElementById("notice").textContent!==""');
      assert.ok(await ev('document.getElementById("notice").getBoundingClientRect().bottom<=document.getElementById("defense").getBoundingClientRect().top'));
      await click('#pause');
      await until('document.querySelector("#pause").getAttribute("aria-label")==="Play"');
      assert.equal(await ev('document.querySelector("#review").getClientRects().length'),0);
      await click('#pause');
      await until('document.querySelector("#pause").getAttribute("aria-label")==="Pause"');
    }
    await tap('KeyY','y');
    assert.equal(await ev('document.querySelector("#tags").getAttribute("aria-pressed")'),'false');
    await click('#tags');
    assert.equal(await ev('document.querySelector("#tags").getAttribute("aria-pressed")'),'true');
    await click('#calls');
    assert.equal(await ev('document.querySelector("#calls").getAttribute("aria-pressed")'),'true');
    await ev('document.querySelector("#mix").value="boisterous";document.querySelector("#mix").dispatchEvent(new Event("change"))');
    await until('samples.length===2&&samples[1].roles.every(r=>r===2)&&recentHunt.t>.4&&highCall>.55');
    assert.deepEqual(await ev('samples[1].pos'),start.pos);
    await click('#calls');
    assert.equal(await ev('document.querySelector("#calls").getAttribute("aria-pressed")'),'false');
    await tap('KeyU','u');
    await until('samples.length===3&&recentHunt.t>.3&&location.search.includes("shuffle=")');
    if(count!==4)assert.equal(await ev('new URL(location.href).searchParams.get("shuffle")'),'1');
    const next=await ev('samples.at(-1)');
    assert.deepEqual(start.pos,next.pos,'shuffling roles changed spawn');
    assert.notDeepEqual(start.roles,next.roles);
    await tap('KeyR','r');
    await until('samples.length===4&&recentHunt.t>.2');
    assert.deepEqual(await ev('samples.at(-1)'),next,'repeat should lock the current draw');
    await tap('KeyO','o');
    await until('samples.length===5&&recentHunt.t>1&&location.search.includes("quiet=1")');
    assert.deepEqual(await ev('samples.at(-1)'),next,'blocking reception changed the start');
    assert.equal(await ev('maxHeard'),0,'muted relay still active');
    assert.equal(await ev('document.querySelector("#relay").getAttribute("aria-pressed")'),'false');
    if(count===23){
      const href=await ev('const a=document.querySelector("#scale a:last-child");a.addEventListener("click",e=>e.preventDefault());a.click();a.href');
      const q=new URL(href).searchParams;
      assert.equal(q.get('crowd'),'6000');assert.equal(q.get('shuffle'),'1');assert.ok(q.has('quiet'));
    }
    await click('#relay');
    await until('samples.length===6&&recentHunt.t>.3&&!location.search.includes("quiet")');
    assert.deepEqual(await ev('samples.at(-1)'),next,'re-enabling reception changed the start');
    assert.equal(await ev('document.querySelector("#relay").getAttribute("aria-pressed")'),'true');
    if(count===4){
      assert.ok(start.roles.every((v,i)=>next.roles[i]!==v));
      await edit();
      assert.equal(await ev('document.querySelector("#mix").options.length'),7);
      const shuffle=await ev('new URL(location.href).searchParams.get("shuffle")');
      await click('#ambush button:last-child');
      await until('location.search.includes("team=2")&&document.querySelector("#load")?.hidden&&window.recentHunt?.t>.2',60000);
      assert.equal(await ev('new URL(location.href).searchParams.get("shuffle")'),shuffle);
      assert.equal(await ev('document.querySelector("#ambush [aria-pressed=true]").textContent'),'Giant');
      assert.deepEqual(await ev('samples[0].roles'),next.roles);
      const base=await ev('samples[0]');
      await ev('document.querySelector("#mix").value="adaptive";document.querySelector("#mix").dispatchEvent(new Event("change"))');
      await until('location.search.includes("hunt=adaptive")&&samples.length===2&&recentHunt.t>.5');
      const a=await ev('samples.at(-1)');
      assert.deepEqual(a.pos,base.pos);assert.equal(new Set(a.roles).size,4);
      await tap('KeyU','u');
      await until('samples.length===3&&recentHunt.t>.4');
      const b=await ev('samples.at(-1)');
      assert.ok(a.roles.every((k,i)=>b.roles[i]!==k));
      assert.deepEqual(b.pos,a.pos);
      await tap('KeyR','r');
      await until('samples.length===4&&recentHunt.t>.4');
      assert.deepEqual(await ev('samples.at(-1)'),b);
      assert.equal(await ev('document.querySelector("#mix").value'),'adaptive');
      await vary();
      assert.deepEqual(page.logs.filter(s=>/EXCEPTION|error:|No sound:/.test(s)),[]);
      console.log(w+'×'+h,'ambush, full redraw, replay and team switching passed');
      return;
    }
    await ev('document.querySelector("#mix").value="wild";document.querySelector("#mix").dispatchEvent(new Event("change"))');
    await until('samples.length===7&&recentHunt.t>.3&&location.search.includes("hunt=wild")');
    const wild=await ev('samples.at(-1)');
    assert.deepEqual(start.pos,wild.pos);
    assert.equal(new Set(wild.roles).size,4);
    await tap('KeyU','u');
    await until('samples.length===8&&recentHunt.t>.3&&location.search.includes("shuffle=2")');
    assert.equal(await ev('document.querySelector("#mix").value'),'wild');
    assert.notDeepEqual(await ev('samples.at(-1).roles'),wild.roles);
    await ev('document.querySelector("#mix").value="mostly-fast";document.querySelector("#mix").dispatchEvent(new Event("change"))');
    await until('samples.length===9&&recentHunt.t>.2&&location.search.includes("hunt=mostly-fast")');
    const fast=await ev('samples.at(-1)');
    assert.deepEqual(fast.pos,start.pos);
    assert.equal(new Set(fast.roles).size,4);
    assert.ok(fast.roles.filter(i=>i===1).length>count/2);
    for(const [name,id] of [['aggressive',0],['boisterous',2],['clever',3]]){
      const total=await ev('samples.length');
      await ev('document.querySelector("#mix").value="mostly-'+name+'";document.querySelector("#mix").dispatchEvent(new Event("change"))');
      await until('samples.length==='+String(total+1)+'&&recentHunt.t>.12');
      const more=await ev('samples.at(-1)');
      assert.equal(new Set(more.roles).size,4);
      assert.deepEqual(more.pos,start.pos);
      assert.ok(more.roles.filter(i=>i===id).length>count/2);
    }
    await edit();
    if(count!==23)await vary();
    if(count===23){
      assert.equal(await ev('!!document.querySelector("#mix option[value=vary]")'),false);
      // The crowd inspector and the pack's line-of-sight toggle coexist.
      assert.equal(await ev('document.querySelectorAll("#sight").length'),1);
      await tap('KeyL','l');
      await until('location.search.includes("sight=1")&&samples.length===13&&recentHunt.t>.25');
      assert.equal(await ev('document.querySelector("#cover-toggle").getAttribute("aria-pressed")'),'true');
      await ev('document.querySelector("#pulse").click()');
      await until('!document.querySelector("#sight").hidden&&document.querySelector("#sight").textContent.length>0');
      assert.equal(await ev('document.querySelector("#cover-toggle").textContent'),'Cover');
      await ev('document.querySelector("#pulse").click()');
      await click('#cover-toggle');
      await until('!location.search.includes("sight=")&&samples.length===14&&recentHunt.t>.25');
      assert.equal(await ev('document.querySelector("#cover-toggle").getAttribute("aria-pressed")'),'false');
      await tap('Digit4','4');
      await until('!document.querySelector("#district-calls").hidden&&document.querySelector("#readout").textContent.includes("calls")');
      assert.equal(await ev('document.querySelectorAll("#hunt-tags span:not([hidden])").length'),0);
      assert.equal(await ev('hasRush'),false);
      assert.equal(await ev('document.querySelector("#surges").getAttribute("aria-pressed")'),'false');
      const before=await ev('samples.at(-1)');
      await tap('KeyZ','z');
      await until('location.search.includes("surges=1")&&samples.length===15&&hasRush&&document.querySelector("#rushing").textContent.includes("distant walkers")',60000);
      assert.deepEqual(await ev('samples.at(-1)'),before);
      assert.equal(await ev('document.querySelector("#surges").getAttribute("aria-pressed")'),'true');
      await click('#surges');
      await until('!location.search.includes("surges")&&samples.length===16&&recentHunt.t>1.5',60000);
      assert.deepEqual(await ev('samples.at(-1)'),before);
      assert.equal(await ev('hasRush'),false);
      await tap('KeyY','y');
      await until('document.querySelector("#hunt-tags").hidden');
      await tap('KeyY','y');
      await tap('Digit1','1');
      await until('document.querySelector("#district-calls").hidden&&document.querySelectorAll("#hunt-tags span:not([hidden])").length>0');
    }
    assert.ok(await ev('document.getElementById("load").hidden'));
    assert.deepEqual(page.logs.filter(s=>/EXCEPTION|error:|No sound:/.test(s)),[]);
    console.log(w+'×'+h,count,'rigs, role selection, markers, calls, relay, shuffle and replay passed');
  }catch(error){
    console.log('Browser',await ev('document.getElementById("status")?.textContent'),page.logs.slice(-5));
    if(process.env.FAIL_SHOT)await page.shot(process.env.FAIL_SHOT);
    throw error;
  }finally{await page.close()}
}
await trial(ambushHunt,1280,720,4);
await trial(ambushHunt,390,844,4);
await trial(yardHunt,1280,720,11);
await trial(districtHunt,1440,900,23);
await trial(fullHunt,1366,768,26);
await trial(yardHunt,390,844,11);
await trial(districtHunt,390,844,23);
if(process.env.HUNT_SCALE)await trial(districtHunt.replace('crowd=1000','crowd=6000'),1440,900,23);
