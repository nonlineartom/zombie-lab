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
    assert.deepEqual(r,[98,w,w]);
    const review=await ev(`(()=>{
      change(sets.findIndex(s=>s.edit));
      const click=s=>document.querySelector(s).click();
      const list=()=>[...document.querySelectorAll('#combos .deal')];
      const swap=panels[0].members[0].picker;
      const before=panels[0].data.roles.slice(),other=panels[1].key;
      swap.value=String(before[1]);swap.dispatchEvent(new Event('change'));
      if(panels[0].data.roles[0]!==before[1]||panels[0].data.roles[1]!==before[0]||panels[1].key!==other)throw Error('Role exchange');
      click('#allDraws summary');
      const sorted=list().map(row=>parseInt(row.querySelector('span').textContent));
      if(sorted.length!==24||sorted.some((v,i)=>i>0&&v>sorted[i-1]))throw Error('Wrong ordering');
      const by=document.querySelectorAll('#breakdown section');
      if(by.length!==2)throw Error('Missing first-hit breakdown');
      for(const group of by){
        const counts=[...group.querySelectorAll('.tally b')].map(b=>+b.textContent);
        if(counts.length!==4||counts.reduce((a,b)=>a+b,0)!==sorted.filter(v=>v>0).length)throw Error('Wrong totals');
      }
      if(document.body.scrollWidth>innerWidth)throw Error('Assignment list overflow');
      list()[0].querySelector('button:last-of-type').click();
      if(document.querySelector('#allDraws').open)throw Error('List stayed open');
      if(!list()[0].querySelector('button:last-of-type[aria-pressed=true]'))throw Error('Wrong choice loaded');
      if(panels[1].key===panels[0].key)throw Error('Choice collision');
      for(const scene of set.entries)for(const guard of [0,1])for(const code of set.modes){
        const r=scene.routes[guard][code];
        if(r.xy.length!==500||r.roles.map(i=>'afbc'[i]).join('')!==code)throw Error('Missing assignment');
      }
      document.documentElement.scrollTop=0;
      return [set.entries.length,list().length,document.querySelectorAll('.editbar:not([hidden]) select').length];
    })()`);
    assert.deepEqual(review,[12,24,8]);
    if(prefix){
      await page.shot(prefix+'swap'+w+'.jpg');
      await ev("document.querySelector('#allDraws summary').click();document.querySelector('#allDraws').scrollIntoView()");
      await page.shot(prefix+'hitters'+w+'.jpg');
    }
    const single=await ev(`(()=>{
      const which=sets.findIndex(s=>s.single);
      change(which);
      for(const id of ['sceneType','follow']){
        const span=$(id).closest('label').querySelector('span');
        if(span.offsetWidth===0)throw Error('Missing label for '+id);
      }
      const size=()=>document.querySelectorAll('#credit button:not([hidden])').length;
      if($('set').selectedIndex!==which||$('singleTip').hidden||!$('tip').hidden)throw Error('Wrong selector');
      if(!$('allDraws').hidden||$('take').hidden)throw Error('Wrong comparison');
      let runs=0,different=0;
      for(let j=0;j<set.entries.length;j++){
        layout(j);
        if($('scene').selectedIndex!==j||focus!==scene.who||scene.who!==j)throw Error('Wrong body selected');
        if(panels.map(p=>p.key).join('')!==scene.focus.join(''))throw Error('Wrong opening comparison');
        t=0;paint();
        if(size()!==1||panels.some(p=>p.credit.some(Boolean)))throw Error('Dirty damage counts');
        for(const g of [0,1]){
          if(+guarded!==g)$('guard').click();
          for(const [r,k] of set.modes.entries()){
            const run=record[k],base=scene.base;
            if(run.roles.some((role,i)=>i===j?role!==r:'afbc'[role]!==base[i]))throw Error('A teammate changed roles');
            if(run.xy.length!==scene.start.length*scene.seconds*5)throw Error('Short recording');
            runs++;
          }
          t=scene.seconds;paint();
          for(const p of panels){
            const sum=p.credit.reduce((s,v)=>s+v,0);
            if(p.number.textContent!==100-sum+' HP')throw Error('Attribution mismatch');
            let lost=0;
            for(const v of p.data.events)lost+=v[3];
            if(Math.min(lost,100)!==sum)throw Error('Damage cap');
          }
          const ids=panels[0].data.roles.map((_,i)=>i).filter(i=>i!==j&&panels[0].credit[i]!==panels[1].credit[i]);
          if(size()!==1+ids.length)throw Error('Incorrect comparison list');
          if(ids.length){
            different++;
            buttons[ids[0]].button.click();
            if(focus!==ids[0]||+$('follow').value!==focus)throw Error('Follow changed attacker');
            buttons[j].button.click();
            if(focus!==j)throw Error('Return to edited body');
          }
          if(document.body.scrollWidth>innerWidth)throw Error('Single edit overflow');
        }
        const [a,b]=panels.map(p=>p.key);
        panels[0].select.value=b;panels[0].select.onchange();
        if(panels[1].key!==a||panels[0].key!==b)throw Error('Swap single edit');
      }
      layout(0);t=12;paint();document.documentElement.scrollTop=0;
      return [set.entries.length,runs,different];
    })()`);
    assert.equal(single[0],26);assert.equal(single[1],208);assert.ok(single[2]>0);
    if(prefix)await page.shot(prefix+'one'+w+'.jpg');
    assert.deepEqual(page.logs,[]);
    console.log('Offline replay',w,'px',r[0],'layouts');
  }finally{if(page.logs.length)console.log(page.logs.slice(0,3));await page.close()}
}
