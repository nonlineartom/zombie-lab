// Observe the real worker. Keep the 200 ms movement snapshots separate
// from the quicker 5 ms contact events. Test the panel and keyboard reset.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {open} from './chrome.mjs';
import {fullHunt} from '../../src/huntScenes.ts';
import {huntLink} from '../../src/huntLink.ts';

const [fixture,prefix]=process.argv.slice(2);
const source=await readFile(fixture||new URL('../../../evidence/hunt/Pack_replay.html',import.meta.url),'utf8');
const group=fixture?JSON.parse(source):JSON.parse(source.split('id="trials">')[1].split('</script>')[0]).sets.find(s=>s.windowed);
const base=process.env.HUNT_URL||'http://127.0.0.1:4173';

function signals(r){
  if(!r)return null;
  const [mask,views]=r,pairs=[];
  for(const [i,v] of views.entries()){
    if(!(mask&(1<<i)))continue;
    const j=v[3];
    if(j>=0&&mask&(1<<j)&&(j>i||views[j][3]!==i))pairs.push(i,j);
  }
  return [mask,pairs];
}
const before=`window.runs=[];
const Standard=window.Worker;
window.Worker=class extends Standard{
  constructor(...args){
    super(...args);
    this.addEventListener('message',e=>{
      for(const f of e.data.frames||[]){
        const h=f.hunt;
        if(!h)continue;
        if(f.t===0)runs.push({roles:[...h.roles],pose:[...f.pos],strides:[],events:[],offers:h.paceChoice?Array.from(h.roles,()=>[]):null,t:0});
        const item=runs.at(-1);item.t=f.t;
        const j=Math.round(f.t*50),s=h.surges;
        if(h.paceChoice&&j%10===0){
          for(const [i,at] of h.paceChoice.ms.entries())if(at>=0&&at===j*20-200){
            item.offers[i].push([at,h.paceChoice.action[i]]);
          }
        }
        if(j%10===0)item.strides.push(s?[s.rising.reduce((v,b,i)=>v|(b<<i),0),s.pairs]:null);
        for(const h of f.impacts||[])item.events.push([Math.round(h.t*1000),h.i,h.kind,h.damage,Math.round(100*h.x),Math.round(100*h.y)]);
      }
    });
  }
};`;

async function check(scene,w,h){
  const q=new URLSearchParams('view=close&who='+scene.who+'&seed='+scene.seed+'&surges=1');
  if(scene.scatter)q.set('scatter','1');
  if(scene.mode==='wild')q.set('hunt','wild');
  const link=huntLink(fullHunt,q);
  assert.deepEqual(huntLink(fullHunt,new URLSearchParams(link.suffix)),link);
  assert.ok(link.suffix.includes('surges=1'));
  const page=await open(base+'/horde.html?'+link.query,{before,w,h});
  const {ev,until}=page;
  const expected=scene.routes[1][group.primary],ms=scene.at;
  const button=id=>ev('document.getElementById('+JSON.stringify(id)+').click()');
  try{
    await until('document.querySelector("#load").hidden&&runs[0]?.t>'+((ms+4300)/1000),120000);
    assert.equal(await ev('document.querySelector("#surges").getAttribute("aria-pressed")'),'true');
    await button('pause');
    const choices=await ev("Array.from(document.querySelector('#pair-list').options,o=>o.value)");
    const id=[ms+'-'+scene.who+'-'+scene.other,ms+'-'+scene.other+'-'+scene.who].find(k=>choices.includes(k));
    assert.ok(id,'Expected paired rush in review at '+ms+' ms');
    const change=async key=>ev(`(()=>{
      const select=document.querySelector('#pair-list');
      select.value=${JSON.stringify(key)};select.dispatchEvent(new Event('change'));
      const slider=document.querySelector('#scrub');
      return [+slider.value,+slider.max];
    })()`);
    const k=await change(id);
    assert.ok(k[0]<k[1]&&k[0]>0);
    const [mask,pairs]=signals(expected.strides[ms/200]);
    const count=mask.toString(2).replaceAll('0','').length;
    const number=pairs.length/2;
    const label=count+' rushing · '+number+(number===1?' pair':' pairs');
    await until('document.querySelector("#rushing").textContent==='+JSON.stringify(label),12000);
    assert.equal(await ev('document.body.scrollWidth<=innerWidth'),true);
    const counted=[];
    let remaining=100;
    for(const e of expected.events){
      if(!remaining)break;
      if(e[3])counted.push(e);
      remaining=Math.max(0,remaining-e[3]);
    }
    const pairsAt=key=>{
      const [t,i,j]=key.split('-').map(Number);
      return counted.find(e=>e[0]>t&&e[0]<=t+4000&&(e[1]===i||e[1]===j));
    };
    let checkedHit=false;
    const jump=async key=>{
      const e=pairsAt(key);
      assert.equal(await ev('document.querySelector("#pair-hit").disabled'),!e);
      if(!e)return;
      const index=await ev('document.querySelector("#scrub").value');
      await button('pair-hit');
      assert.equal(await ev('document.querySelector("#contact-list").selectedOptions[0].textContent.split(" ")[0]'),
        (e[0]/1000).toFixed(3));
      assert.equal(await ev('document.querySelector("#pair-hit").textContent'),'Back to pair');
      if(!checkedHit){
        checkedHit=true;
        if(prefix)await page.shot(prefix+'hit'+w+'.jpg');
        for(const [width,height] of [[884,515],[568,320],[320,520],[w,h]]){
          await page.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
          assert.ok(await ev(`(()=>{
            const rect=q=>document.querySelector(q).getBoundingClientRect();
            const hunt=rect('#hunt'),bar=rect('#review'),health=rect('#defense');
            return hunt.bottom<=bar.top&&(health.top<hunt.top||health.top>=hunt.bottom)&&
              rect('#pair-list').width>=140&&rect('#pair-hit').right<=hunt.right;
          })()`),'Pair review at '+width+'×'+height);
        }
      }
      await button('pair-hit');
      assert.equal(await ev('document.querySelector("#scrub").value'),index);
    };
    await jump(id);
    if(prefix)await page.shot(prefix+w+'.jpg');
    for(const key of choices.slice(1)){
      if(Number(key.split('-')[0])>ms)continue;
      await change(key);
      await jump(key);
    }
    if(prefix)await page.shot(prefix+'last'+w+'.jpg');
    await button('pause');
    await until('runs[0].t>='+scene.seconds,180000);
    const data=await ev('runs[0]');
    function verifyOffers(fight,source){
      const observed=fight.offers.map(rows=>rows.filter(r=>r[0]<scene.seconds*1000));
      assert.deepEqual(observed,source.offers.map(list=>list.map(a=>a.slice(0,2))));
      return observed.flat().length;
    }
    let total=verifyOffers(data,expected);
    assert.deepEqual(data.roles,expected.roles);
    assert.deepEqual(data.strides.slice(0,expected.strides.length),expected.strides.map(signals));
    assert.deepEqual(data.events.filter(e=>e[0]<=scene.seconds*1000),expected.events);
    await ev('window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyZ",key:"z"}))');
    await until('runs.length===2&&runs[1].t>=3.4&&!location.search.includes("surges")',90000);
    const plain=await ev('runs[1]');
    assert.deepEqual(plain.roles,data.roles);assert.deepEqual(plain.pose,data.pose);
    assert.ok(plain.strides.every(x=>x===null));assert.equal(plain.offers,null);
    assert.equal(await ev('document.querySelector("#surges").getAttribute("aria-pressed")'),'false');
    await button('surges');
    await until('runs.length===3&&runs[2].t>='+ms/1000+'&&location.search.includes("surges=1")',120000);
    const again=await ev('runs[2]');
    assert.deepEqual(again.pose,data.pose);
    assert.deepEqual(again.strides.slice(0,ms/200+1),data.strides.slice(0,ms/200+1));
    await button('phase-share');
    await until('runs.length===4&&runs[3].t>='+scene.seconds+'&&location.search.includes("soloTiming=1")',180000);
    assert.equal(await ev('document.querySelector("#phase-share").textContent'),'Solo');
    assert.equal(await ev('document.querySelector("#relay").getAttribute("aria-pressed")'),'true');
    const solo=await ev('runs[3]'),privateData=scene.routes[1][group.modes[0]];
    total+=verifyOffers(solo,privateData);
    assert.deepEqual(solo.pose,data.pose);assert.deepEqual(solo.roles,data.roles);
    assert.deepEqual(solo.strides.slice(0,privateData.strides.length),privateData.strides.map(signals));
    assert.deepEqual(solo.events.filter(e=>e[0]<=scene.seconds*1000),privateData.events);
    const saved=new URLSearchParams((new URL(await ev('location.href'))).search);
    assert.equal(new URLSearchParams(huntLink(fullHunt,saved).query).get('soloTiming'),'1');
    await button('phase-share');
    await until('runs.length===5&&!location.search.includes("soloTiming")',90000);
    assert.equal(await ev('document.querySelector("#phase-share").textContent'),'Shared');
    await button('relay');
    await until('runs.length===6&&document.querySelector("#phase-share").disabled',90000);
    assert.equal(await ev('document.querySelector("#phase-share").textContent'),'Solo');
    assert.deepEqual(page.logs.filter(s=>/EXCEPTION|error:/.test(s)),[]);
    console.log(scene.seed,w+' px',choices.length-1,'linked observations and',+checkedHit,'hit link checks,',expected.strides.length*2,'movement readings,',expected.events.length+privateData.events.length,'contacts,',total,'pace decisions, both timings and reset passed.');
  }catch(error){
    console.error(await ev('[location.search,document.querySelector("#rushing")?.textContent,document.querySelector("#back")?.textContent,runs.map(r=>r.t)]'));
    if(prefix)await page.shot(prefix+'problem'+w+'.jpg');
    throw error;
  }finally{await page.close()}
}

await check(group.entries[0],1360,810);
await check(group.entries.find(s=>s.mode==='wild'),390,844);
