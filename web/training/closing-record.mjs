// Explain the full-yard test. Choose contrasting cases in both directions,
// reproduce all four complete strategies and preserve every decision time.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {nameOf} from '../src/roster.ts';
import {draw,letters} from '../src/persona.ts';
import {closingChoices} from '../src/closingStep.ts';
import {ClosingNet,closingPick,closingHeads} from '../src/closingNet.ts';
import {closingLab} from './closing-lab.mjs';
import {deal,damage,profiles,report,select} from './closing-match.mjs';
import {batch} from './pack-search.mjs';
import {rounded} from './matched.mjs';

const load=path=>readFile(path,'utf8').then(JSON.parse);
const cm=v=>Math.round(v*100);
const ms=t=>Math.round(t*1000);
const modes=['usual','learned','fixed','random'];
const bits=mask=>Array.from({length:26},(_,j)=>j).filter(j=>mask&(1<<j));

export function candidates(rows,learned,mode,scatter,gain){
  return rows.filter(t=>t.guard&&!t.pattern&&t.mode===mode&&t.scatter===scatter).flatMap(t=>{
    const a=t.outcomes.hold.mask,b=t.outcomes[learned].mask;
    const ids=bits(gain?b&~a:a&~b);
    return ids.length?[{t,ids,gain}]:[];
  }).sort((a,b)=>a.t.seed-b.t.seed);
}

// Keep the model's alternatives as well as the actual choice. On a control
// run these are passive forecasts from the state in that run.
export function forecastOptions(y){
  return closingChoices.map((_,a)=>{
    const k=a*closingHeads.length;
    return [cm(y[k+1]),...[3,5,6].map(j=>Math.round(1000*y[k+j]))];
  });
}

export function recorder(lab,model,choice){
  const net=new ClosingNet(model.weights);
  const {learned,fixed,frequency}=choice;
  return function record({t,ids,gain}){
    const {mode,guard,seed,scatter,seconds,roles,outcomes}=t;
    assert.ok(guard&&!t.pattern);
    const members=new Set([...roles].flatMap((c,j)=>c==='c'?[j]:[]));
    const table={};
    let pose,names,start,traits;
    for(const [j,key] of [learned,'hold',fixed,'random'].entries()){
      const steps=Array.from({length:26},()=>[]),chosen=[0,0,0,0];
      const choose=(i,v,h)=>{
        assert.ok(members.has(i));
        const list=steps[i];
        const y=net.predict(v),preferred=closingPick(y,profiles[learned]);
        const action=profiles[key]?preferred:
          key==='random'?deal(frequency,draw(seed^0x4517a19,i,list.length)):closingChoices.indexOf(key);
        chosen[action]++;
        const a=h.hunt.aim;
        list.push([20*h.ticks,action,cm(a[i*3]),cm(a[i*3+1]),ms(a[i*3+2]),preferred,forecastOptions(y)]);
        return action;
      };
      const beforeTick=h=>{
        const values=h.traits.map(t=>({...t.values}));
        traits??=values;assert.deepEqual(values,traits);
      };
      const {row:r,initial,startXY}=lab.play({...t,choose,beforeTick});
      assert.equal(r.identities.map(j=>letters[j]).join(''),roles);
      pose??=initial;assert.deepEqual(initial,pose);
      const titles=r.bodies.map(b=>nameOf(b.id));
      names??=titles;assert.deepEqual(titles,names);
      start??=startXY.map(cm);assert.deepEqual(startXY.map(cm),start);
      if(outcomes){
        assert.deepEqual(chosen,outcomes[key].chosen);
        for(const [k,value] of Object.entries(damage(r.events,members))){
          assert.ok(Math.abs(outcomes[key][k]-value)<.000001,seed+' '+key+' '+k);
        }
      }
      // Only follow a pursuer that received a different instruction.
      if(!j&&!ids.some(i=>steps[i].some(s=>s[1]!==0)))return null;
      table[['learned','usual','fixed','random'][j]]={
        roles:r.identities,xy:r.route.flat().map(cm),steps,
        events:r.events.map(e=>[ms(e.t),e.i,e.kind,e.damage,cm(e.x),cm(e.y)])};
    }
    const show=ids.flatMap(i=>{
      const step=table.learned.steps[i].find(s=>s[1]!==0);
      return step?[{i,at:step[0]}]:[];
    }).sort((a,b)=>a.at-b.at||a.i-b.i)[0];
    return {mode,seed,scatter,seconds,who:show.i,at:show.at,gain,start,names,routes:{1:table}};
  };
}
if(workerData?.type==='closing-record'){
  const {model,selection}=workerData.options;
  const lab=await closingLab();
  const record=recorder(lab,model,selection);
  parentPort.on('message',sets=>{
    if(!sets){lab.close();parentPort.close();return}
    parentPort.postMessage(sets.map(cases=>{
      for(const c of cases){const scene=record(c);if(scene)return scene}
      throw Error('No changed attack with an active decision');
    }));
  });
}

export function verifyReplay(group,rows,selection){
  const {entries}=group;
  assert.equal(group.n,26);assert.equal(group.fixed,selection.fixed);
  assert.equal(group.closing,true);assert.deepEqual(group.modes,modes);
  assert.equal(entries.length,8);assert.equal(new Set(entries.map(c=>c.seed)).size,8);
  const settings=new Set();
  for(const scene of entries){
    const {mode,seed,scatter,seconds,who,at,gain,routes,start}=scene;
    settings.add([mode,scatter,gain].join('/'));
    const src=rows.find(c=>c.seed===seed);
    assert.ok(src.guard&&!src.pattern&&src.scatter===scatter&&src.mode===mode&&seconds===src.seconds);
    assert.equal(start.length,54);assert.equal(src.roles[who],'c');
    assert.deepEqual(Object.keys(routes),['1']);
    const table=routes[1];
    assert.ok(table.learned.steps[who].some(t=>t[0]===at&&t[1]!==0));
    for(const [j,key] of modes.entries()){
      const r=table[key],which=['hold',selection.learned,selection.fixed,'random'][j];
      assert.equal(r.roles.map(j=>letters[j]).join(''),src.roles);
      assert.equal(r.xy.length,54*5*seconds);assert.ok(r.xy.every(Number.isFinite));
      const hist=[0,0,0,0];
      assert.equal(r.steps.length,26);
      for(const [i,series] of r.steps.entries()){
        let last=-1;
        if(series.length)assert.equal(src.roles[i],'c');
        for(const [when,k,x,y,lead,best,values] of series){
          assert.ok(Number.isInteger(best)&&best>=0&&best<4);
          assert.equal(values.length,4);
          for(const v of values){
            assert.ok(v.length===4&&v.every(Number.isInteger));
            assert.ok(v.slice(1).every(p=>p>=0&&p<=1000));
          }
          if(key==='learned')assert.equal(k,best);
          if(key==='usual')assert.equal(k,0);
          if(key==='fixed')assert.equal(k,closingChoices.indexOf(selection.fixed));
          assert.ok(Number.isInteger(k)&&k>=0&&k<4);
          assert.ok(when>last&&when%200===0&&when<1000*seconds);
          assert.ok(Number.isInteger(x)&&Number.isInteger(y)&&lead>=800&&lead<=2400);
          last=when;hist[k]++;
        }
      }
      const expected=src.outcomes[which];
      assert.deepEqual(hist,expected.chosen);
      const hits=r.events.map(([time,i,kind,damage])=>({t:time/1000,i,kind,damage}));
      const mask=new Set(r.roles.flatMap((v,i)=>v===3?[i]:[]));
      const actual=damage(hits,mask);
      assert.equal(actual.pack,expected.pack);assert.equal(actual.mask,expected.mask);
      if(j<2)assert.equal(!!(actual.mask&(1<<who)),j===1?gain:!gain);
    }
  }
  assert.equal(settings.size,8);
}

if(isMainThread&&import.meta.main){
  const [path,tune,test,out='results/closing-record.json']=process.argv.slice(2);
  const model=await load(path),fit=await load(tune);
  const {rows,...summary}=await load(test);
  const selection=select(fit.rows);
  assert.deepEqual(JSON.parse(JSON.stringify(report(rows,false,selection),rounded)),summary);
  const pool=batch(import.meta.url,'closing-record',+(process.env.JOBS||4),{model,selection});
  let entries;
  try{
    const settings=['hunt','wild'].flatMap(mode=>[false,true].map(scatter=>[mode,scatter]));
    const examples=gain=>settings.map(([mode,scatter])=>candidates(rows,selection.learned,mode,scatter,gain));
    const gains=await pool.run(examples(true));
    const misses=await pool.run(examples(false).map(cases=>cases.filter(c=>!gains.some(g=>g.seed===c.t.seed))));
    entries=gains.flatMap((scene,j)=>[scene,misses[j]]);
  }finally{await pool.close()}
  const group={closing:true,title:'Clever choices',n:26,fixed:selection.fixed,modes,entries};
  verifyReplay(group,rows,selection);
  await writeFile(out+'.tmp',JSON.stringify(group)+'\n');await rename(out+'.tmp',out);
  for(const c of entries)console.log(c.seed,c.gain?'gain':'miss',c.names[c.who],c.at);
}
