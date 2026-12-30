import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {open} from './chrome.mjs';
const [file='../evidence/hunt/Pack_rush.html',prefix]=process.argv.slice(2);
const url=pathToFileURL(file).href;
for(const [w,h] of [[1360,940],[1024,768],[390,844],[340,780]]){
  const page=await open(url,{w,h});
  const {ev,until}=page;
  try{
    await until('document.querySelector("#app")&&!document.querySelector("#app").hidden',15000);
    assert.equal(await ev('n'),977);
    assert.equal(await ev('performance.getEntriesByType("resource").length'),0);
    assert.equal(await ev('document.body.scrollWidth'),w);
    const seed=await ev('scene.seed');
    assert.ok(seed===256404584||seed===216913526);
    assert.deepEqual(await ev('panels.map(p=>p.percent.textContent)'),
      seed===256404584?['21.4%','32.0%']:['16.7%','26.0%']);
    assert.ok(await ev('panels.every(p=>p.chance.textContent.includes("points above"))'));
    if(prefix)await page.shot(prefix+w+'.jpg');
    await ev("document.querySelector('#play').click()");
    await until("Number(document.querySelector('#seek').value)>5.39");
    await ev("document.querySelector('#play').click()");
    assert.equal(await ev('playing'),false);
    for(const index of [0,1,0]){
      const r=await ev(`(async()=>{
        $('group').value=String(${index});await change();seek(5.2);
        if(document.body.scrollWidth>innerWidth)throw Error('Map overflow');
        for(const key of modes){
          panels[0].select.value=key;panels[0].select.dispatchEvent(new Event('change'));
          if(panels[0].key===panels[1].key||panels[0].key!==key)throw Error('Wrong trial');
          for(const t of [0,.1,6.17,13.99,14]){
            seek(t);
            for(const p of panels)if(p.x.length!==n||!p.x.every(Number.isFinite)||!p.y.every(Number.isFinite))throw Error('Lost pose');
          }
          const data=scene.runs[key];
          const numerator=data.paired.reduce((a,b)=>a+b,0);
          const linked=data.flags.reduce((a,b)=>a+ +!!((b&8192)&&(b&8191)),0);
          if(Math.abs(numerator/linked-data.stats.conditional)>1e-12)throw Error('Wrong paired count');
        }
        panels[0].select.value='rally';panels[0].select.onchange();
        panels[1].select.value='coupled';panels[1].select.onchange();
        if(colours)$('roles').click();
        if(!tails)$('tails').click();
        const p=panels[1],area=p.plot.getBoundingClientRect();
        p.plot.dispatchEvent(new MouseEvent('click',{clientX:area.left+.37*area.width}));
        if(Math.abs(now-5.18)>.08)throw Error('Seeking failed');
        seek(5.2);
        const rect=p.canvas.getBoundingClientRect();
        const frame=Math.round(now*5)*n,mask=scene.runs[p.key].flags;
        let chosen=-1;
        for(let i=0;i<n;i++){
          const v=mask[frame+i],other=(v&8191)-1;
          if(v&8192&&other>=0&&mask[frame+other]&8192){chosen=i;break}
        }
        if(chosen<0)throw Error('Missing neighbour');
        p.canvas.dispatchEvent(new MouseEvent('click',{clientX:rect.left+p.x[chosen],clientY:rect.top+1+p.y[chosen]}));
        if(id<0||!panels.every(p=>p.who.textContent.startsWith('Walker '+(id+1)+' ')))throw Error('Selection failed');
        $('roles').click();$('tails').click();
        if(!colours||tails||document.querySelectorAll('.chips').length!==4)throw Error('Legend controls');
        if(document.body.scrollWidth>innerWidth)throw Error('Legend overflow');
        $('tails').click();
        return [n,panels.length,id,panels.map(p=>p.percent.textContent)];
      })()`);
      assert.equal(r[0],index?5977:977);assert.equal(r[1],2);assert.ok(r[2]>=0);
      const expected=seed===256404584?[['21.4%','32.0%'],['15.8%','25.4%']]:[['16.7%','26.0%'],['16.9%','23.1%']];
      assert.deepEqual(r[3],expected[index]);
      if(prefix&&index===1)await page.shot(prefix+'detail'+w+'.jpg');
      await ev("$('wide').click();$('roles').click()");
      assert.equal(await ev('id'),-1);
      if(prefix&&index===1)await page.shot(prefix+'crowd'+w+'.jpg');
    }
    await ev("seek(13.9);$('rate').value='2';$('play').click()");
    await until('!playing&&now===14');
    await ev("$('restart').click()");assert.equal(await ev('now'),0);
    assert.deepEqual(page.logs,[]);
    console.log('Offline crowd replay passed',w,'px, both crowds, 8 recordings');
  }finally{if(page.logs.length)console.log(page.logs.slice(0,2));await page.close()}
}
