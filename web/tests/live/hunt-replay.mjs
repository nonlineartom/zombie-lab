// The exported file runs offline. Check all recorded starts and use
// actual DOM controls to inspect a contact on desktop and mobile.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {open} from './chrome.mjs';
const [file='../evidence/hunt/Pack_replay.html',prefix]=process.argv.slice(2);
const url=pathToFileURL(file).href;
for(const [w,h] of [[1360,950],[390,844],[340,780]]){
  const page=await open(url,{w,h});
  const {ev,until}=page;
  try{
    await until('document.querySelectorAll("canvas").length===2&&document.querySelector("#counter").textContent.length>0',8000);
    assert.equal(await ev('document.body.scrollWidth<=innerWidth'),true);
    assert.equal(await ev('performance.getEntriesByType("resource").length'),0);
    if(prefix)await page.shot(prefix+w+'.jpg');
    assert.deepEqual(await ev('panels.map(p=>p.number.textContent)'),['82 HP','93 HP']);
    await ev('document.querySelector("#reset").click();document.querySelector("#play").click()');
    await until('Number(document.querySelector("#scrubber").value)>.19');
    await ev('document.querySelector("#play").click()');
    assert.equal(await ev('playing'),false);
    const r=await ev(`(()=>{
      const change=(s,v)=>{const el=document.querySelector(s);el.value=String(v);el.dispatchEvent(new Event('change'))};
      const click=s=>document.querySelector(s).click();
      const checks=[];
      for(let i=0;i<sets.length;i++){
        change('#set',i);
        const active=sets[i];
        const variants=active.modes.length;
        for(let j=0;j<active.entries.length;j++){
          change('#scene',j);
          if(!document.querySelector('#guard').disabled)click('#guard');
          change('#follow',j%active.n);
          change('#maps select',active.modes[(j+1)%variants]);
          click('#paths');
          const clock=document.querySelector('#scrubber');
          clock.value=String(scene.seconds);
          clock.dispatchEvent(new Event('input'));
          if(panels[0].key===panels[1].key)throw Error('Same run on both sides');
          for(const p of panels){
            const halfway=poses(p.data,.1);
            if(halfway.some((v,i)=>Math.abs(v-(scene.start[i]+p.data.xy[i])/200)>1e-8))throw Error('Midpoint drift');
            const expected=100-p.data.events.reduce((s,r)=>s+r[3],0);
            if(p.number.textContent!==Math.max(0,expected)+' HP')throw Error('Damage total');
            if(!p.pos.every(Number.isFinite)||p.pos.length!==active.n*2+2)throw Error('Missing pose');
            if(!p.hit.flat().every(Number.isFinite))throw Error('Missing markers');
          }
          const b=panels.find(p=>p.buttons.length)?.buttons[0];
          if(b){b.click();if(focus<0||t!==Number(b.firstChild.textContent.split(' ')[0]))throw Error('Event seek')}
          if(document.body.scrollWidth>innerWidth)throw Error('Overflow at '+i+'/'+j);
          checks.push(1);
        }
        click('#zoom');
      }
      return [checks.length,document.body.scrollWidth,innerWidth];
    })()`);
    assert.deepEqual(r,[60,w,w]);
    assert.deepEqual(page.logs,[]);
    console.log('Offline replay',w,'px',r[0],'layouts');
  }finally{if(page.logs.length)console.log(page.logs.slice(0,3));await page.close()}
}
