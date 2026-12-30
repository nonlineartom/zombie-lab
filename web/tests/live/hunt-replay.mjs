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
    assert.deepEqual(r,[130,w,w]);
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
    for(const split of [false,true]){
      const closing=await ev(`(()=>{
        const split=${split};
        const compare=sets.findIndex(s=>s.closing&&!!s.split===split);
        change(compare);
        $('forecasts').querySelector('summary').click();
        if($('forecasts').hidden||!$('forecasts').open)throw Error('Missing forecasts');
        let jumps=0,gains=0,switches=0;
        for(let j=0;j<set.entries.length;j++){
          layout(j);gains+=+scene.gain;
          if(focus!==scene.who||!$('guard').disabled||!guarded)throw Error('Wrong Clever setup');
          if(panels[0].key!==(split?'previous':'usual')||panels[1].key!=='learned')throw Error('Wrong pair');
          if(split&&!panels[1].data.steps[focus].some(a=>a[0]===scene.at&&a[1]>=4))throw Error('Missing new move');
          if($('forecastTip').hidden||!$('take').hidden||!$('allDraws').hidden)throw Error('Wrong trial controls');
          if(!panels[1].mark||Math.round(t*1000)!==scene.at)throw Error('Opening decision');
          for(const key of set.modes){
            const p=panels[1];
            if(p.key!==key){p.select.value=key;p.select.onchange()}
            if(p.key!==key||p.key===panels[0].key||p.strip.hidden)throw Error('Policy swap');
            let left=100,first;
            for(const [at,i,,dmg] of p.data.events){
              if(left<=0)break;
              if(i===focus&&dmg){first=at;break}
              left-=dmg;
            }
            if(p.strike.hidden||p.strike.disabled!==(first==null))throw Error('Wrong first hit');
            if(first!=null){
              const before=focus;
              p.strike.click();
              if(t!==first/1000||focus!==before||!p.credit[focus])throw Error('First hit jump');
            }
            switches++;
            t=0;paint();
            const steps=p.data.steps[focus];
            for(const [ms,k,x,y,,best,values] of steps){
              if(ms)(j%2?p.next:p.nextEstimate).click();
              if(Math.round(t*1000)!==ms||!p.choice.textContent.includes(tactics[k]))throw Error('Decision seek');
              if(!p.mark||Math.abs(p.mark[0]*100-x)>.001||Math.abs(p.mark[1]*100-y)>.001)throw Error('Wrong target');
              const info=$('optionsB'),tried=info.querySelector('.tried');
              if(!tried||+tried.dataset.action!==k||!info.textContent.includes((split?'Split pick':'Network pick')+' · '+tactics[best]))throw Error('Advice mismatch');
              const order=[...info.querySelectorAll('tbody tr')].map(tr=>+tr.dataset.action);
              if(order.join()!==(split?'0,4,5,6,7,8,1,2,3':'0,1,2,3'))throw Error('Wrong pace order');
              const value=values[k][3];
              const shown=value===0?'<0.1%':value===1000?'>99.9%':(value/10).toFixed(1)+'%';
              if(tried.cells[4].textContent!==shown)throw Error('Hit prediction');
              if(info.scrollWidth>info.clientWidth)throw Error('Forecast width');
              if(document.body.scrollWidth>innerWidth)throw Error('Prediction panel too wide');
              jumps++;
            }
            if(!p.next.disabled)throw Error('Past last decision');
            t=scene.seconds;paint();
            for(const [ms] of steps.slice().reverse()){
              (j%2?p.prevEstimate:p.prev).click();
              if(Math.round(t*1000)!==ms)throw Error('Back through choices');
            }
            if(!p.prev.disabled)throw Error('Before first decision');
          }
          follow(-1);
          if(panels.some(p=>p.mark||!p.strike.hidden||p.count.hidden||!p.prev.disabled||!p.next.disabled))throw Error('Stale choice');
          if($('forecasts').querySelector('table'))throw Error('Stale forecast');
          $('backTo').click();
          if(focus!==scene.who||Math.round(t*1000)!==scene.at)throw Error('Lost featured body');
          if(document.body.scrollWidth>innerWidth)throw Error('Decision panel too wide');
        }
        change(0);
        if(!$('forecasts').hidden||$('forecasts').open)throw Error('Forecasts stayed open');
        if(!$('forecastTip').hidden||panels.some(p=>p.mark||!p.strip.hidden))throw Error('Choice persisted outside experiment');
        change(compare);document.documentElement.scrollTop=0;
        return [set.entries.length,gains,switches,jumps];
      })()`);
      assert.deepEqual(closing.slice(0,3),[8,4,split?40:32]);assert.ok(closing[3]>0);
      if(prefix)await page.shot(prefix+(split?'pace':'closing')+w+'.jpg');
    }
    const rush=await ev(`(()=>{
      change(sets.findIndex(s=>s.surge));
      const [a,b]=panels;
      const link=(p,i)=>linkedTo(p.rise,i);
      const stable=()=>{
        if(document.body.scrollWidth>innerWidth)throw Error('Wide surge panel');
        if($('surgeTip').hidden||!$('forecasts').hidden||!$('take').hidden)throw Error('Unexpected panel');
        for(const p of panels){
          if(!p.chart.isConnected||p.chart.hidden||!p.chart.width||p.strip.hidden)throw Error('Missing speed bars');
          if(p.chart.getAttribute('aria-valuenow')!==t.toFixed(3))throw Error('Speed cursor');
        }
      };
      let links=0,hits=0;
      for(let j=0;j<set.entries.length;j++){
        layout(j);stable();
        const at=scene.at/1000;
        const check=()=>{
          if(a.key!==set.modes[0]||b.key!==set.modes[1]||t!==at||focus!==scene.who)throw Error('Opening pair');
          if(b.mate!==scene.other||link(a,focus)===scene.other)throw Error('Unmatched rush');
          if(!b.forecast.textContent.includes(scene.names[scene.other]))throw Error('Wrong partner');
        };
        check();
        if($('afterPair').hidden)throw Error('Missing paired attack check');
        $('afterPair').open=true;
        const inspect=()=>{
          if($('pairPick').value!==stamp(...marked))throw Error('Unsynchronised pair');
          const [ms,x,y]=marked;
          for(const [z,p] of panels.entries()){
            const box=$('pairResults').children[z];
            if(!box||box.querySelectorAll('.track').length!==2)throw Error('Missing names');
            const rows=box.querySelectorAll('.track');
            const entries=p.data.events;
            for(const [k,i] of [x,y].entries()){
              const row=rows[k],go=row.querySelector('button');
              if(!row.textContent.includes(scene.names[i]))throw Error('Wrong identity');
              let hp=0,amount=0,when;
              for(const [at,who,,loss] of entries){
                if(who===i&&at>ms&&at<=ms+4000&&hp<100&&loss){amount+=Math.min(100-hp,loss);when??=at}
                hp+=loss;
              }
              if(!!go!==!!amount)throw Error('Missing hit');
              if(go){
                if(!go.textContent.endsWith('−'+amount+' HP'))throw Error('Damage mismatch');
                go.click();
                if(focus!==i||Math.round(t*1000)!==when)throw Error('Wrong contact');
              }
            }
          }
          $('pairReturn').click();
          if(Math.round(t*1000)!==ms||focus!==x)throw Error('Lost start of rush');
          stable();
        };
        inspect();
        const pick=$('pairPick');
        for(const n of [0,Math.floor(pick.length/2),pick.length-1]){
          pick.selectedIndex=n;pick.dispatchEvent(new Event('change'));
          inspect();
        }
        $('findPair').click();check();
        const credit=p=>Math.min(100,p.data.events.reduce((s,e)=>s+e[3],0));
        if(((credit(b)>credit(a))!==(j%2===0)))throw Error('Outcome balance');
        for(const key of set.modes){
          b.select.value=key;b.select.onchange();
          stable();
          const r=b.chart.getBoundingClientRect();
          b.chart.dispatchEvent(new MouseEvent('click',{clientX:r.left+r.width/2}));
          if(t!==scene.seconds/2)throw Error('Seek to speed');
          b.chart.dispatchEvent(new KeyboardEvent('keydown',{code:'Home'}));
          if(t!==0||b.choice.textContent!=='Measuring motion')throw Error('Warmup');
          if(b.times.length){
            b.next.click();
            if(Math.round(t*1000)!==b.times[0][0]||b.mate<0)throw Error('Next pair');
            inspect();
            links++;
            b.chart.dispatchEvent(new KeyboardEvent('keydown',{code:'End'}));
            if(t!==scene.seconds)throw Error('End of speed bars');
            if(b.times.some(([ms])=>ms<t*1000)){
              b.prev.click();if(b.mate<0||t===scene.seconds)throw Error('Previous pair');
            }
          }
          if(b.first.size){
            const [i,when]=b.first.entries().next().value;
            follow(i);b.strike.click();if(when!==Math.round(t*1000))throw Error('Hit after surge');
            hits++;
          }
          $('findPair').click();check();
        }
        follow(-1);
        if(!a.chart.hidden||!b.chart.hidden||a.count.hidden||!a.strike.hidden)throw Error('Pack summary');
        $('findPair').click();check();stable();
      }
      change(0);
      if(!$('afterPair').hidden||!$('surgeTip').hidden||document.querySelector('.runChart')||panels.some(p=>p.rise))throw Error('Surge markers leaked');
      change(sets.findIndex(s=>s.surge));window.scrollTo(0,0);
      return [set.entries.length,links,hits];
    })()`);
    assert.equal(rush[0],8);assert.ok(rush[1]>=rush[0]&&rush[2]>=rush[0]);
    if(prefix)await page.shot(prefix+'surge'+w+'.jpg');
    const offers=await ev(`(()=>{
      change(sets.findIndex(s=>s.windowed));
      $('forecasts').open=true;
      $('guardReview').open=true;
      const [a,b]=panels;
      const spot=()=>{
        if(document.body.scrollWidth>innerWidth)throw Error('Decision display overflow');
        if($('forecasts').hidden||$('windowIntro').hidden||$('windowGloss').hidden||!$('leadGloss').hidden||
          !$('leadIntro').hidden||$('afterPair').hidden||!$('forecastTip').hidden)throw Error('Rush forecasts');
        if($('windowVerdict').textContent.includes('optional')!==!!set.release)throw Error('Wrong verdict');
      };
      const pick=(p,k)=>{p.select.value=k;p.select.dispatchEvent(new Event('change'))};
      let inspected=0;
      for(let j=0;j<set.entries.length;j++){
        layout(j);
        if(a.key!==set.modes[0]||b.key!==set.modes[1])throw Error('Wrong default rhythm');
        spot();
        for(const k of ['model','private','simple','individual']){
          pick(b,k);
          if($('guardReview').hidden||b.defences.length!==b.data.blocks.length)throw Error('Missing defences');
          for(const [index,defence] of b.defences.entries()){
            const {ms,i,until,losses}=b.data.blocks[index];
            const row=defence.row;
            row.querySelector('.caught').click();
            if(focus!==i||Math.round(t*1000)!==ms||!row.classList.contains('active'))throw Error('Defence jump');
            const list=row.querySelectorAll('.passed');
            if(list.length!==losses.length)throw Error('Missing follow-ups');
            for(const [pos,hit] of losses.entries()){
              list[pos].click();
              if(focus!==hit[1]||Math.round(t*1000)!==hit[0]||!row.classList.contains('active'))throw Error('Opening jump');
            }
            t=until/1000;paint();
            if(row.classList.contains('active'))throw Error('Guard still committed');
            spot();
          }
          const i=b.data.offers.findIndex(rs=>rs.length>1);
          if(i<0)throw Error('No example pair of decisions');
          follow(i);
          const rows=b.data.offers[i],box=$('optionsB');
          t=0;paint();
          if(!b.prevEstimate.disabled||b.nextEstimate.disabled||box.querySelector('table'))throw Error('Future leak');
          b.nextEstimate.click();
          const check=(n,extra)=>{
            const row=rows[n],body=box.querySelector('tbody'),tr=body.querySelector('tr.tried');
            if(Math.round(t*1000)!==row[0]||body.rows.length!==3||+tr.dataset.action!==row[1])throw Error('Wrong action');
            for(let q=0;q<3;q++){
              const jump=4+q*7,cells=body.rows[q].cells;
              const texts=extra?[(row[jump+6]/1000).toFixed(2)+' m',percent(row[jump+1]),percent(row[jump+5])]:
                [percent(row[jump+2]),percent(row[jump+3]),percent(row[jump+4])];
              if(cells.length!==5||[...texts,percent(row[jump])].some((v,u)=>cells[u+1].textContent!==v))throw Error('Wrong prediction');
            }
            if(!box.querySelector('.offerLine').textContent.includes(scene.names[i]))throw Error('Wrong body');
            spot();
            inspected++;
          };
          check(0,false);
          t+=.33;paint();
          box.querySelector('.when').click();check(0,false);
          b.nextEstimate.click();check(1,false);
          $('extraStats').click();check(1,true);
          $('extraStats').click();b.prevEstimate.click();check(0,false);
          t=16;paint();if(!b.nextEstimate.disabled)throw Error('Past the last choice');
        }
        for(const k of ['usual','previous']){
          pick(b,k);
          if($('optionsB').querySelector('table')||!b.prevEstimate.disabled||!b.nextEstimate.disabled)throw Error('Phantom choice');
          spot();
        }
        pick(b,'model');
        follow(-1);if($('forecasts').querySelector('table'))throw Error('Unfocused choices');
        $('findPair').click();spot();
      }
      const total=set.entries.length;
      change(sets.findIndex(s=>s.split));
      if($('guardReview').open||!$('guardReview').hidden)throw Error('Guard review stayed visible');
      if(!$('windowIntro').hidden||$('leadGloss').hidden||methods.previous[0]!=='Earlier timing')throw Error('Stale forecasts');
      change(sets.findIndex(s=>s.surge));
      if(!$('forecasts').hidden||$('forecasts').open||methods.model[0]!=='Shared timing')throw Error('Stale mode');
      change(sets.findIndex(s=>s.windowed));$('forecasts').open=true;
      window.scrollTo(0,0);
      return [total,inspected];
    })()`);
    assert.equal(offers[0],8);assert.equal(offers[1],offers[0]*20);
    if(prefix)await page.shot(prefix+'windows'+w+'.jpg');
    if(w===340){
      for(const width of [320,340,351,390,391,400,410,411,425]){
        await page.send('Emulation.setDeviceMetricsOverride',{width,height:h,deviceScaleFactor:1,mobile:false});
        const steady=await ev(`(()=>{
          const state=ms=>{
            t=ms/1000;paint();
            if(!playing)toggle();
            const play=$('play'),paths=$('paths');
            const same=paths.offsetTop===play.offsetTop&&play.offsetHeight===paths.offsetHeight;
            pause();
            return same&&document.body.scrollWidth<=innerWidth;
          };
          $('afterPair').open=true;
          return state(9995)&&state(10000)&&state(15900);
        })()`);
        assert.ok(steady,'Playback controls moved at '+width+' px');
      }
    }
    assert.deepEqual(page.logs,[]);
    console.log('Offline replay',w,'px',r[0],'layouts');
  }finally{if(page.logs.length)console.log(page.logs.slice(0,3));await page.close()}
}
