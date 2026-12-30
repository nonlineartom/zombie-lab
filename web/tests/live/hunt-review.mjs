// The first three attackers in this ambush land in quick succession.
// Check every resolved event in the history, including skipped renders.
import assert from 'node:assert/strict';
import {open} from './chrome.mjs';
import {ambushHunt} from '../../src/huntScenes.ts';
import {describe} from '../../src/huntReview.ts';
const base=process.env.HUNT_URL||'http://127.0.0.1:4173';
const before=`window.contactFrames=[];
const Standard=window.Worker;
window.Worker=class extends Standard{
  constructor(...args){
    super(...args);
    this.addEventListener('message',e=>{
      for(const f of e.data.frames||[]){
        if(f.t===0)window.contactFrames.length=0;
        for(const event of f.impacts||[])contactFrames.push({event,time:f.t});
      }
    });
  }
};`;
async function inspect(w,h){
  const q=new URLSearchParams(ambushHunt);
  q.set('team','1');q.set('seed','63133726');q.set('zoom','.72');
  const page=await open(base+'/horde.html?'+q,{w,h,before});
  const {ev,until}=page;
  const click=selector=>ev('document.querySelector('+JSON.stringify(selector)+').click()');
  try{
    await until('document.querySelector("#load").hidden&&document.querySelector("#time").textContent>="00:06"',65000);
    await click('#pause');
    const events=await ev('contactFrames');
    const list=await ev('[...document.querySelector("#contact-list").options].slice(1).map(o=>o.textContent)');
    assert.ok(list.length>=3);
    const recorded=events.slice(0,list.length);
    assert.deepEqual(list,recorded.map(({event:e})=>e.t.toFixed(3)+' s · '+describe(e)));
    assert.ok(recorded.every(({event,time})=>event.t<=time+1e-7&&time-event.t<.020001));
    const select='document.querySelector("#contact-list")';
    await click('#hunt-review button[aria-label="Previous contact"]');
    assert.equal(await ev(select+'.selectedIndex'),list.length);
    await ev(select+'.selectedIndex=1;'+select+'.dispatchEvent(new Event("change"))');
    assert.equal(await ev('document.querySelector("#hunt-review button").disabled'),true);
    await click('#hunt-review button[aria-label="Next contact"]');
    assert.equal(await ev(select+'.selectedIndex'),2);
    const k=recorded.findIndex(({event:e},i)=>e.damage&&recorded.slice(0,i).some(({event:p})=>
      p.damage&&p.i!==e.i&&Math.round((e.t-p.t)*1000000)<800000));
    assert.ok(k>=1);
    await ev(select+'.selectedIndex='+(k+1)+';'+select+'.dispatchEvent(new Event("change"))');
    await until('document.querySelector("#impact-detail span").textContent.includes("ms after")');
    await click('#impact-detail button');
    await until('new URL(location.href).searchParams.get("who")==="'+recorded[k].event.i+'"');
    await until('!document.querySelector("#assign").hidden');
    assert.ok(await ev('[...document.querySelectorAll("#hunt-review select,#hunt-review button")].every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})'));
    if(process.env.REVIEW_SHOTS)await page.shot(process.env.REVIEW_SHOTS+w+'.jpg');
    if(w>900)for(const [width,height] of [[884,515],[568,320],[320,520],[w,h]]){
      await page.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      assert.ok(await ev(`(()=>{
        const rect=q=>document.querySelector(q).getBoundingClientRect();
        const hunt=rect('#hunt'),bar=rect('#review'),health=rect('#defense');
        const member=document.querySelector('#assign a');
        return hunt.bottom<=bar.top&&(health.top<hunt.top||health.top>=hunt.bottom)&&
          member.scrollWidth<=member.clientWidth+1;
      })()`),'Contact review at '+width+'×'+height);
    }
    await ev('document.querySelector("#scrub").value=0;document.querySelector("#scrub").dispatchEvent(new Event("input"))');
    assert.equal(await ev(select+'.selectedIndex'),0);
    await click('#live');
    assert.equal(await ev('document.querySelector("#hunt-review").hidden&&document.querySelector("#impact-point").hidden'),true);
    assert.ok(!page.logs.some(s=>s.includes('EXCEPTION')),page.logs.join('\n'));
    console.log(w+'×'+h,list.length,'contacts, follow, timing and replay passed');
  }finally{await page.close()}
}
for(const size of [[1280,720],[390,844]])await inspect(...size);
