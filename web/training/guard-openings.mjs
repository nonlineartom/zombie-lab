// Observe the real cooldown after a physical parry or shove. A second
// zombie only counts if it hits strictly after the defence and before
// the player can press again. Apply the health cap in solver order.
import assert from 'node:assert/strict';
import {letters,personas} from '../src/persona.ts';
import {differences,mean,rounded} from './matched.mjs';

const by=(keys,f)=>Object.fromEntries(keys.map(k=>[k,f(k)]));
const name=i=>personas[letters.indexOf(i)];
const valid=i=>Number.isInteger(i)&&i>=0&&i<26;
const sides=['parry','shove'];

export function contactTrace(events,recordDefense){
  const contacts=[],hits=[];
  let remaining=100;
  for(const e of events){
    if(!remaining)break;
    const ms=Math.round(1000*e.t),loss=Math.min(remaining,e.damage);
    if(recordDefense){
      const row=[ms,e.i,e.kind,loss];
      if(e.readyAt!=null)row.push(Math.round(1000*e.readyAt));
      contacts.push(row);
    }
    if(loss)hits.push([ms,e.i,loss]);
    remaining-=loss;
  }
  return recordDefense?{contacts,hits}:{hits};
}

export function guardOpenings({contacts,hits},task){
  const recovery=[],expected=[];
  let life=100,latest=0,last;
  for(const c of contacts){
    const [ms,i,kind,hp,until]=c;
    assert.ok(life>0&&valid(i)&&ms%5===0&&ms>=latest&&ms<=1000*task.seconds);
    assert.ok(Number.isInteger(hp)&&hp>=0&&hp<=life);
    latest=ms;life-=hp;
    if(sides.includes(kind)){
      assert.ok(task.guard&&c.length===5&&hp===0&&until%5===0);
      const [min,max]=kind==='parry'?[300,520]:[530,770];
      assert.ok(until-ms>=min&&until-ms<=max);
      if(last)assert.ok(ms>=last.until);
      last={ms,i,kind,until,losses:[]};
      if(until<=1000*task.seconds)recovery.push(last);
    }else{
      assert.equal(c.length,4);
      if(kind==='grip'){assert.equal(hp,0);continue}
      assert.ok((kind==='hand'||kind==='mouth')&&hp>0);
      expected.push([ms,i,hp]);
      if(last&&last.i!==i&&ms>last.ms&&ms<last.until)last.losses.push(c);
    }
  }
  assert.deepEqual(expected,hits);
  return recovery;
}

const fields=['blocks','openings','breach','hp','total','pair'];
const empty=()=>({bodies:0,hand:0,mouth:0,grip:0,hp:0,parry:0,shove:0,blocks:0,
  exposed:0,firstThrough:0,extraHP:0});
function tally(row,task,key,counts){
  const run=row.runs[key],{contacts,links}=run;
  const blocks=guardOpenings(run,task),openings=blocks.filter(b=>b.losses.length);
  const role=i=>name(row.roles[i]);
  if(!task.guard){assert.ok(!blocks.length);return}
  let total=0,hp=0,pair=0;
  const {roles,order}=counts;
  for(const id of row.roles)roles[name(id)].bodies++;
  for(const [,i,k,damage] of contacts){
    const r=roles[role(i)];
    r[k]++;r.hp+=damage;total+=damage;
  }
  for(const {i} of blocks)roles[role(i)].blocks++;
  for(const {ms,i,losses} of openings){
    const j=losses[0][1];
    roles[role(i)].exposed++;
    roles[role(j)].firstThrough++;
    order[role(i)][role(j)]++;
    // Only count pairs observed before the player committed to one of them.
    if(links.some(([k,a,b])=>ms>200*k&&ms-200*k<=4000&&
      ((a===i&&b===j)||(a===j&&b===i))))pair++;
    for(const [,id,,amount] of losses){roles[role(id)].extraHP+=amount;hp+=amount}
  }
  return {blocks:blocks.length,openings:openings.length,breach:+!!openings.length,
    hp,total,pair};
}

export function guardReport(data,tasks){
  assert.equal(data.length,tasks.length);
  const keys=Object.keys(data[0].runs);
  const counts=by(keys,()=>({roles:by(personas,empty),order:by(personas,()=>by(personas,()=>0))}));
  const guarded=[];
  for(const [i,row] of data.entries()){
    const task=tasks[i];
    assert.equal(task.seed,row.seed);assert.match(row.roles,/^[afbc]{26}$/);
    assert.deepEqual(Object.keys(row.runs),keys);
    const cases=by(keys,k=>tally(row,task,k,counts[k]));
    if(task.guard)guarded.push({task,...cases});
  }
  const group=rows=>rows.length?{n:rows.length,
    means:by(keys,k=>by(fields,f=>mean(rows.map(x=>x[k][f]))))}:null;
  const all=group(guarded);
  for(const k of keys){
    const r=Object.values(counts[k].roles);
    const sum=f=>r.reduce((n,o)=>n+o[f],0);
    assert.equal(sum('bodies'),26*guarded.length);
    assert.equal(sum('exposed'),sum('firstThrough'));
    assert.equal(sum('firstThrough'),Math.round(all.means[k].openings*all.n));
    assert.equal(sum('extraHP'),Math.round(all.means[k].hp*all.n));
    assert.equal(sum('hp'),Math.round(all.means[k].total*all.n));
  }
  const contrast=(a,b)=>differences(guarded,by(fields,f=>row=>row[a][f]-row[b][f]));
  const where=f=>group(guarded.filter(({task})=>f(task)));
  return JSON.parse(JSON.stringify({all,counts,automatic:where(t=>!t.pattern),commands:where(t=>t.pattern),
    mixed:where(t=>t.mode==='hunt'),wild:where(t=>t.mode==='wild'),
    modelVsUsual:contrast('model','usual'),modelVsPrivate:contrast('model','private'),
    fixedVsUsual:contrast('simple','usual'),fixedVsPrivate:contrast('simple','individual')},rounded));
}
