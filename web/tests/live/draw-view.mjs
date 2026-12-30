// This view never runs physics or fetches content. Check every run
// against the saved contacts and check which exact game link it builds.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {open} from './chrome.mjs';
const [file='../evidence/hunt/Eight_draws.html',prefix]=process.argv.slice(2);
for(const [w,h] of [[1360,920],[1024,768],[390,844],[320,800]]){
  const page=await open(pathToFileURL(file).href,{w,h});
  const {ev,until}=page;
  try{
    await until('document.querySelectorAll("#rows button").length===8',8000);
    assert.deepEqual(await ev('[start,active,trace,setting,pace,$("first").textContent,document.body.scrollWidth]'),
      [1,0,-1,'fixed','surges','Bride',w]);
    if(prefix)await page.shot(prefix+w+'.jpg');
    if(w===1360){
      const featured=await ev(`(()=>{
        const go=i=>{$('start').value=i;$('start').dispatchEvent(new Event('change'))};
        go(43);shown[7].click();
        return [current.task.seed,$('opening').textContent,$('first').textContent,$('lost').textContent,
          Array.from($('log').querySelectorAll('.event time'),t=>t.textContent)];
      })()`);
      assert.deepEqual(featured,[933273844,'7 different opening attackers','Armless man','Player −41 HP',
        ['11.490','11.565','11.730','12.080','12.095','12.430']]);
      if(prefix)await page.shot(prefix+'wild.jpg');
      await ev("$('start').value=1;$('start').dispatchEvent(new Event('change'));shown[0].click()");
    }
    await ev('shown[5].click()');
    assert.deepEqual(await ev('[$("first").textContent,$("log").children.length,$("lost").textContent]'),['Stalker',4,'Player −38 HP']);
    if(w<=900){
      await until('$("return").getBoundingClientRect().top<innerHeight');
      await ev('$("return").click()');
      assert.ok(await ev('$("summary").getBoundingClientRect().top<innerHeight'));
    }
    await ev('$("log").children[1].click()');
    assert.deepEqual(await ev('[trace,active,Number(shown[5].querySelector(".hp").textContent),document.querySelectorAll(".mark:not(.dim)").length]'),[8,5,19,2]);
    await until('location.hash.includes("draw=6")&&location.hash.includes("body=8")');
    const link=await ev('document.querySelector("#jump a").href');
    await page.send('Page.reload',{});
    await until('document.querySelector("#jump a")?.href==='+JSON.stringify(link));
    assert.deepEqual(await ev('[trace,active,setting,pace]'),[8,5,'fixed','surges']);
    await ev('shown[5].dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown"}));$("whole").open=true');
    assert.equal(await ev('active'),6);
    for(const k of ['automatic','commands','wild','mixed','all']){
      assert.deepEqual(await ev(`(()=>{const q=$("slice");q.value="${k}";q.dispatchEvent(new Event("change"));
        return [$("stats").rows.length,$("stats").querySelectorAll(".active").length,document.body.scrollWidth]})()`),[4,1,w]);
    }
    if(prefix){
      await ev('window.scrollTo(0,document.body.scrollHeight)');
      await page.shot(prefix+'data'+w+'.jpg');
    }
    // Sweep all 2,400 unique chases on the desktop. On each smaller
    // viewport exercise all the controls and every role in a subset.
    const counts=await ev(`(()=>{
      let draws=0,hits=0,links=0;
      const change=(id,v)=>{$(id).value=v;$(id).dispatchEvent(new Event('change'))};
      const require=(cond,why)=>{if(!cond)throw Error(why+' on '+[start,setting,pace,active].join('/'))};
      for(let i=0;i<names.length;i++){
        change('trace',i);
        require(shown.every(b=>b.querySelector('.who').textContent===names[i]),'Tracking');
        require(document.body.scrollWidth<=innerWidth,'Width while tracking');
      }
      change('trace',-1);
      $('next').click();$('back').click();
      require(start===1,'Previous or next');
      // From a specific body, find each role as an actual first hitter.
      // Never switch the requested pace or the role assignment rule.
      for(const k of ['usual','surges'])for(const d of ['fixed','shuffled']){
        $(k).click();$(d).click();
        for(const key of 'afbc'){
          change('trace',7);
          document.querySelector('.legend button.'+key).click();
          const selected=data[start][k];
          const r=active===0?selected.initial:selected[d][active-1];
          require(pace===k&&setting===d&&trace===-1,'Role filter changed settings');
          require(r.hits.length&&r.roles[r.hits[0][1]]===key,'Role filter');
          require($('first').textContent===names[r.hits[0][1]],'Filter target');
          require(document.body.scrollWidth<=innerWidth,'Width after filter');
        }
      }
      const n=innerWidth===1360?data.length:Math.min(8,data.length);
      for(let i=0;i<n;i++){
        change('start',i);
        const {task:t}=data[i];
        for(const k of ['usual','surges'])for(const d of ['fixed','shuffled']){
          $(k).click();$(d).click();
          const s=data[i][k],rows=[s.initial,...s[d]];
          require(shown.length===8&&trace===-1&&setting===d&&pace===k,'Settings');
          for(const [j,r] of rows.entries()){
            const button=shown[j],id=r.hits[0]?.[1],first=id==null?'No hit':names[id];
            if(innerWidth===1360||j===0||j===7)button.click();else inspect(j);
            const hp=r.hits.reduce((s,v)=>s+v[3],0);
            require($('first').textContent===first&&button.querySelector('.who').textContent===first,'Wrong opener');
            require(Number(button.querySelector('.hp').textContent)===hp,'Health');
            require(button.querySelectorAll('.mark').length===r.hits.length,'Timeline');
            const log=$('log').querySelectorAll('button');
            require(log.length===r.hits.length,'Contact count');
            for(const [a,[ms,z,kind,loss]] of r.hits.entries()){
              const el=log[a];
              require(el.querySelector('time').textContent===(ms/1000).toFixed(3),'Time');
              require(el.querySelector('.who').textContent===names[z]&&el.querySelector('.badge').textContent===r.roles[z].toUpperCase(),'Identity');
              require(el.querySelector('.value').textContent==='−'+loss&&el.textContent.includes(kind==='mouth'?'Bite':'Hand'),'Event');
            }
            const a=$('jump').querySelector('a');
            require(!!a===!t.pattern,'Only automatic play has a live link');
            if(a){
              const q=new URL(a.href).searchParams;
              require(q.get('scene')==='full-hunt'&&+q.get('seed')===t.seed&&q.get('hunt')===(t.mode==='wild'?'wild':'mixed'),'Layout');
              require(+q.get('shuffle')===j&&q.get('roles')===(d==='fixed'&&j?r.roles:null),'Role draw');
              require(q.has('scatter')===t.scatter&&q.has('surges')===(k==='surges'),'Pace or scatter');
              require(id==null?!q.has('who'):+q.get('who')===id,'Follow');
              links++;
            }
            if(d==='fixed'||j){draws++;hits+=log.length}
          }
        }
      }
      return [draws,hits,links,n,document.body.scrollWidth,performance.getEntriesByType('resource').length];
    })()`);
    const [draws,hits,links,n,width,requests]=counts;
    assert.equal(draws,n*30);assert.ok(hits>0&&links>0);
    assert.equal(width,w);assert.equal(requests,0);
    assert.deepEqual(page.logs.filter(s=>/EXCEPTION|error:/.test(s)),[]);
    console.log(w,'px',n,'layouts,',draws,'chases,',hits,'hits,',links,'game links and no external requests.');
  }finally{await page.close()}
}
