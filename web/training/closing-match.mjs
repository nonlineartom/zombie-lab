// Calibrate a decision rule, then freeze it before testing on other starts.
// Keep the unit of comparison a complete pack, including any knock-on hits.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {closingLab} from './closing-lab.mjs';
import {closingChoices} from '../src/closingStep.ts';
import {ClosingNet,closingPick} from '../src/closingNet.ts';
import {cutChoices,cutMoves} from '../src/cutMoves.ts';
import {CutNet,cutPick} from '../src/cutNet.ts';
import {draw,letters} from '../src/persona.ts';
import {batch} from './pack-search.mjs';
import {patterns} from './yard-input.mjs';
import {differences,mean,rounded} from './matched.mjs';

export const profiles={
  early:{fall:1.4,cost:.016,caution:.45},
  steady:{fall:2.8,cost:.055,caution:1.2},
  wait:{fall:5,cost:.07,caution:2.4},
  alert:{fall:3.8,cost:.017,caution:2.5},
};
export const cutProfiles={
  balanced:{fall:5,change:.07,caution:2.4,turn:.013,far:.06},
  steer:{fall:5.4,change:.08,caution:2.4,turn:.001,far:.04},
  burst:{fall:3.8,change:.048,caution:1.6,turn:.012,far:.086},
  careful:{fall:6.2,change:.096,caution:3.2,turn:.007,far:.05},
  near:{fall:4.6,change:.06,caution:1.5,turn:.002,far:.11},
};
const ordinary={rules:profiles,choices:closingChoices,count:[160,800],first:[351617513,366128753]};
export const splitStudy={rules:cutProfiles,choices:cutChoices,moves:cutMoves,count:[240,1600],
  first:[437211891,478815941],previous:'wait'};

function methods(study,selection){
  if(!selection)return [...study.choices,...Object.keys(study.rules)];
  const list=['hold',selection.learned,selection.fixed,'random'];
  if(study.previous)list.push('previous');
  return list;
}
const load=path=>readFile(path,'utf8').then(JSON.parse);
const obj=(items,fn)=>Object.fromEntries(items.map((a,j)=>[a,fn(a,j)]));
const average=(a,fn)=>mean(a.map(fn));
const sum=a=>a.reduce((x,y)=>x+y,0);
const copy=x=>JSON.parse(JSON.stringify(x,rounded));
const bits=x=>x.toString(2).replaceAll('0','').length;
const fields=['hit','hp','first','near','fall','turn','speed','advance','pack','teamFalls','rush','score'];

export function schedule(test,smoke=false,study=ordinary){
  const count=smoke?8:study.count[+test];
  return Array.from({length:count},(_,j)=>{
    const command=Math.floor(j/16)%5===4;
    const offset=study===ordinary?0:2000000;
    const first=smoke?(test?337612891:337410673)+offset:study.first[+test];
    return {seed:first+j*(study===ordinary?53:67),mode:j&1?'wild':'hunt',scatter:!!(j&2),guard:!!(j&12),
      pattern:command?patterns[(Math.floor(j/80)+j%16)%patterns.length]:null,seconds:smoke?4:16};
  });
}

// A point is 1 pp of Clever hit rate. A second close earns 2.5 points.
// A fall costs 25 points. Report all three separately as well.
export const score=t=>100*t.hit+2.5*t.near-25*t.fall;
export function damage(events,set){
  let pack=0,hp=0,mask=0,first=0,rush=0;
  const last=new Map();
  for(const e of events){
    if(!e.damage)continue;
    const loss=Math.min(100-pack,e.damage);
    if(set.has(e.i)){
      for(const [id,t] of last)if(id!==e.i&&e.t-t<.8-1e-7)rush=1;
      hp+=loss;mask|=1<<e.i;
      if(pack===0)first=1;
    }
    last.set(e.i,e.t);pack+=loss;
    if(pack===100)break;
  }
  return {pack,hp:hp/set.size,hit:bits(mask)/set.size,mask,first,rush};
}
export function deal(frequency,u){
  for(let j=0;j<frequency.length-1;j++){
    u-=frequency[j];
    if(u<0)return j;
  }
  return frequency.length-1;
}

if(workerData?.type==='closing-match'){
  const {weights,options,selection,first,split,prior}=workerData.options;
  const {moves,choices,rules,previous}=split?splitStudy:ordinary;
  const net=split?new CutNet(weights):new ClosingNet(weights);
  const old=prior?new ClosingNet(prior):null;
  const lab=await closingLab(moves);
  function compare(t){
    let initial,roles,traits,ids;
    const outcomes={};
    function play(key){
      const profile=rules[key];
      let turn=0,speed=0,advance=0,px=0,py=0;
      const x=new Float64Array(26),y=new Float64Array(26);
      const chosen=choices.map(()=>0),sequence=new Uint32Array(26);
      const choose=(i,v)=>{
        let action;
        if(profile)action=split?cutPick(net.predict(v),v,profile):closingPick(net.predict(v),profile);
        else if(key==='previous')action=closingPick(old.predict(v),profiles[previous]);
        else if(key==='random')action=deal(selection.frequency,draw(t.seed^0x4517a19,i,sequence[i]++));
        else action=choices.indexOf(key);
        chosen[action]++;return action;
      };
      const beforeTick=h=>{
        const state=h.traits.map(k=>({...k.values}));
        traits??=state;assert.deepEqual(traits,state);
        const text=h.hunt.roles.reduce((s,v)=>s+letters[v],'');
        roles??=text;assert.equal(roles,text);
        ids??=h.actors.map((_,i)=>i).filter(i=>roles[i]==='c');
        assert.ok(ids.length);
        for(const i of ids){x[i]=h.actors[i].x;y[i]=h.actors[i].y}
        px=h.player.x;py=h.player.y;
      };
      const afterTick=(h,k)=>{
        if(k>=200)return;
        for(const i of ids){
          const a=h.actors[i],dx=a.x-x[i],dy=a.y-y[i];
          turn+=Math.abs(h.hunt.angle[i]);
          speed+=Math.hypot(dx,dy);
          advance+=((px-x[i])*dx+(py-y[i])*dy)/Math.max(.00001,Math.hypot(px-x[i],py-y[i]));
          x[i]=a.x;y[i]=a.y;
        }
        px=h.player.x;py=h.player.y;
      };
      const run=lab.play({...t,beforeTick,afterTick,choose}),r=run.row;
      initial??=run.initial;assert.deepEqual(initial,run.initial);
      const data={...damage(r.events,new Set(ids)),near:average(ids,i=>r.bodies[i].pressure/50),
        fall:average(ids,i=>r.bodies[i].falls),teamFalls:r.falls,
        turn:turn/(200*ids.length),speed:speed/(4*ids.length),advance:advance/(4*ids.length),chosen};
      assert.equal(data.pack,Math.min(100,r.damage));
      return {result:{...data,score:score(data)},run};
    }
    let check;
    for(const k of options){
      const {run,result}=play(k);
      outcomes[k]=result;
      if(t.seed===first&&rules[k])check={k,run,result};
    }
    if(check){
      const {run,result}=play(check.k);
      assert.deepEqual(run.row,check.run.row);assert.deepEqual(run.pose,check.run.pose);
      assert.deepEqual(result,check.result);
    }
    return {...t,roles,outcomes};
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(compare));
  });
}

function summarize(rows,options){
  const totals=obj(options,k=>{
    const cases=rows.map(r=>r.outcomes[k]);
    const chosen=cases[0].chosen.map((_,i)=>sum(cases.map(t=>t.chosen[i])));
    return {...obj(fields,f=>average(cases,t=>t[f])),chosen,
      changed:cases.filter(t=>sum(t.chosen)>t.chosen[0]).length};
  });
  return {n:rows.length,totals};
}
export function select(rows,study=ordinary){
  const names=Object.keys(study.rules),controls=study.choices.slice(1);
  const {totals}=summarize(rows,methods(study,null));
  const base=totals.hold;
  const utility=k=>{
    const t=totals[k];
    return t.score+.2*t.pack-.45*t.teamFalls-
      40*Math.max(0,t.fall-base.fall-.07)-30*Math.max(0,.85*base.turn-t.turn);
  };
  const best=items=>items.slice().sort((a,b)=>utility(b)-utility(a))[0];
  const learned=best(names),fixed=best(controls),hist=totals[learned].chosen;
  assert.ok(sum(hist)>0);
  return {learned,fixed,frequency:hist.map(k=>k/sum(hist)),utility:obj([...controls,...names],utility)};
}
const contrast=(rows,a,b)=>differences(rows,obj(fields,k=>t=>t.outcomes[a][k]-t.outcomes[b][k]));
function evaluate(rows,selection,options){
  const {learned}=selection;
  const compared=options.filter(s=>s!==learned);
  return {...summarize(rows,options),advantage:obj(compared,b=>contrast(rows,learned,b))};
}
export function gate(all,pilot,selection){
  const change=all.advantage.hold,t=all.totals;
  const primary=pilot.advantage.hold.hit;
  return {
    hit:primary.delta>=.02&&primary.lo>0,
    balance:change.fall.delta<=.07&&change.teamFalls.delta<=.55,
    turns:t[selection.learned].turn>=.85*t.hold.turn,
    pressure:change.near.delta>0,
    damage:change.pack.delta>=0,
    timing:all.advantage.random.score.delta>0,
    fixed:all.advantage[selection.fixed].score.delta>0,
  };
}
export function report(rows,smoke,selection=null,study=ordinary){
  const test=!!selection,{choices,rules}=study;
  const options=methods(study,selection);
  const tasks=schedule(test,smoke,study);
  assert.equal(rows.length,tasks.length);
  for(const [j,r] of rows.entries()){
    const {roles,outcomes,...layout}=r;
    assert.deepEqual(layout,tasks[j]);assert.match(roles,/^[afbc]{26}$/);
    const mask=[...roles].reduce((s,k,i)=>k==='c'?s|(1<<i):s,0);
    assert.ok(mask>0);assert.deepEqual(Object.keys(outcomes),options);
    for(const [k,t] of Object.entries(outcomes)){
      assert.ok(fields.every(f=>Number.isFinite(t[f])));
      assert.ok(t.mask>=0&&(t.mask&mask)===t.mask);
      assert.ok(Math.abs(bits(t.mask)/bits(mask)-t.hit)<1e-6);
      assert.ok(t.pack<=100&&t.hp*bits(mask)<=t.pack+.00002&&t.hp>=0);
      assert.ok(Math.abs(t.score-score(t))<.0001&&Math.abs(t.advance)<=t.speed+.00001);
      assert.ok(t.chosen.length===choices.length&&t.chosen.every(v=>Number.isInteger(v)&&v>=0));
      if(choices.includes(k))assert.equal(t.chosen[choices.indexOf(k)],sum(t.chosen));
      if(k==='previous')assert.ok(t.chosen.slice(4).every(v=>v===0));
    }
  }
  if(!test)return {smoke,profiles:rules,selection:select(rows,study),all:summarize(rows,options)};
  const all=evaluate(rows,selection,options),pilot=evaluate(rows.filter(t=>!t.pattern),selection,options);
  const commands=smoke?null:evaluate(rows.filter(t=>t.pattern),selection,options);
  const criteria=gate(all,pilot,selection);
  return {smoke,profiles:rules,selection,all,pilot,commands,criteria,passed:!smoke&&Object.values(criteria).every(Boolean)};
}

if(isMainThread&&import.meta.main){
  const [model,dir,trial]=process.argv.slice(2);
  if(!dir)throw Error('Expected model.json output-folder [tuning-report.json]');
  const smoke=!!process.env.SMOKE,jobs=+(process.env.JOBS||4),test=!!trial;
  const {weights}=await load(model);
  const split=process.env.SPLIT==='1',study=split?splitStudy:ordinary;
  if(split)new CutNet(weights);else new ClosingNet(weights);
  const tasks=schedule(test,smoke,study);
  let selection=null;
  if(test){
    const {rows,...summary}=await load(trial);
    assert.deepEqual(copy(report(rows,smoke,null,study)),summary);
    selection=select(rows,study);
    const stored=await load(join(dirname(trial),'setup.json'));
    assert.deepEqual(stored.weights,weights);
  }
  const options=methods(study,selection);
  const setup={smoke,weights,tasks,profiles:study.rules,options,selection};
  if(split){
    setup.moves=study.moves;
    if(test){
      const old=await load(new URL('../../evidence/hunt/closing/model.json',import.meta.url));
      setup.prior=old.weights;
      setup.previous=profiles[study.previous];
    }
  }
  await mkdir(dir,{recursive:true});
  const file=join(dir,'setup.json');
  if(process.env.RESUME||process.env.READ_ONLY)assert.deepEqual(await load(file),setup);
  else await writeFile(file,JSON.stringify(setup)+'\n',{flag:'wx'});
  const pool=process.env.READ_ONLY?null:
    batch(import.meta.url,'closing-match',jobs,{options,selection,weights,split,prior:setup.prior,first:tasks[0].seed});
  const rows=[];
  try{
    for(let j=0;j<tasks.length;j+=8){
      let data;
      const path=join(dir,j+'.json'),group=tasks.slice(j,j+8);
      if(!pool||process.env.RESUME)try{data=await load(path)}catch(e){if(!pool||e.code!=='ENOENT')throw e}
      if(!data){
        data=await pool.run(group);
        await writeFile(path+'.tmp',JSON.stringify(data,rounded)+'\n');
        await rename(path+'.tmp',path);
        data=await load(path);
      }
      assert.equal(data.length,group.length);
      rows.push(...data);
      console.log(test?'Check':'Tune',rows.length,'/',tasks.length);
    }
  }finally{await pool?.close()}
  const out=report(rows,smoke,selection,study),dest=join(dir,'report.json');
  await writeFile(dest+'.tmp',JSON.stringify({...out,rows},rounded)+'\n');
  await rename(dest+'.tmp',dest);
  for(const k of options)console.log(k,JSON.stringify(out.all.totals[k],rounded));
  console.log('Selection',JSON.stringify(out.selection,rounded),test?JSON.stringify(out.criteria):'');
}
