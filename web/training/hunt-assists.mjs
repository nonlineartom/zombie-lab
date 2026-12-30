// A hit counts at most once per category. Stop at the event that takes
// the player's last HP. Full-duration pressure is reported separately.
// The random-order comparison preserves the number and time of every hit,
// and the exact number of hits by every body in that chase.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {personas} from '../src/persona.ts';
import {mean,differences,rounded} from './matched.mjs';

const obj=(names,fn)=>Object.fromEntries(names.map(k=>[k,fn(k)]));
const fields=['hit','multi','chain','follows','afterGrip','afterDefense','burst','triple','hits','hp',
  'followHP','expected','excess','fullFollows','fullAfterGrip','fullAfterDefense'];
const avg=rows=>obj(fields,k=>mean(rows.map(r=>r[k])));
const count=arr=>[...Map.groupBy(arr,e=>e.i).values()].map(xs=>xs.length);
// Probability of at least two different attackers in a window when
// randomly reassigning the existing attackers to the existing hit times.
export function distinct(counts,width){
  if(width<2)return 0;
  const n=counts.reduce((s,v)=>s+v,0);
  assert.ok(n>=width);
  let same=0;
  for(const total of counts){
    if(total<width)continue;
    let p=1;
    for(let k=0;k<width;k++)p*=(total-k)/(n-k);
    same+=p;
  }
  return 1-same;
}
const roleKeys=['starts','attackers','first','hits','follows','afterGrip','afterDefense','followHP'];
function roles(){return personas.map(()=>obj(roleKeys,()=>0))}
export function score(r,team=roles(),links=null){
  const x=obj(fields,()=>0);
  const recent=[],sizes=[],live=[];
  const struck=new Set();
  let t=-1,damage=0;
  for(const role of r.identities)team[role].starts++;
  for(const e of r.events){
    const now=Math.round(1e6*e.t);
    assert.ok(now>=t&&e.i>=0&&e.i<r.identities.length&&e.damage>=0);
    t=now;
    while(recent.length&&now-recent[0].us>=800000)recent.shift();
    if(e.damage){
      const others=recent.filter(h=>h.i!==e.i);
      const hits=recent.filter(h=>h.damage>0);
      const lead=hits.findLast(h=>h.i!==e.i);
      const grip=+others.some(h=>h.kind==='grip');
      const blocked=+others.some(h=>h.kind==='shove'||h.kind==='parry');
      x.fullFollows+=+!!lead;x.fullAfterGrip+=grip;x.fullAfterDefense+=blocked;
      if(x.hp<100){
        const hp=Math.min(100-x.hp,e.damage),role=r.identities[e.i],stats=team[role];
        const follow=+!!lead;
        stats.first+=+!x.hits;
        stats.attackers+=+!struck.has(e.i);
        stats.hits++;stats.follows+=follow;stats.followHP+=follow*hp;
        stats.afterGrip+=grip;stats.afterDefense+=blocked;
        if(lead&&links)links[r.identities[lead.i]][role]++;
        x.hits++;x.hp+=hp;x.follows+=follow;x.followHP+=follow*hp;
        x.afterGrip+=grip;x.afterDefense+=blocked;
        if(lead&&now-lead.us<350000)x.burst=1;
        if(new Set([e.i,...hits.map(h=>h.i)]).size>=3)x.triple=1;
        struck.add(e.i);sizes.push(hits.length+1);live.push(e);
      }
      damage+=e.damage;
    }
    recent.push({...e,us:now});
  }
  assert.equal(damage,r.damage);assert.equal(x.hp,Math.min(100,damage));
  x.hit=+(x.hits>0);x.multi=+(struck.size>1);x.chain=+(x.follows>0);
  const totals=count(live);
  for(const n of sizes)x.expected+=distinct(totals,n);
  x.excess=x.follows-x.expected;
  return x;
}
function report(rows){
  assert.ok(rows.every(r=>!r.crowd&&r.actors===rows[0].actors&&r.seconds===rows[0].seconds));
  const modes=[...new Set(rows.map(r=>r.mode))];
  const byMode=obj(modes,k=>({roles:roles(),links:personas.map(()=>personas.map(()=>0))}));
  const cases=rows.map(r=>{
    const m=byMode[r.mode];
    return {mode:r.mode,guard:r.guard,seed:r.seed,...score(r,m.roles,m.links)};
  });
  const seeds=[...Map.groupBy(cases,r=>r.seed).values()];
  const summary=obj(modes,m=>{
    const subset=cases.filter(r=>r.mode===m);
    const real=m!=='baseline';
    return {n:subset.length,...avg(subset),guarded:avg(subset.filter(r=>r.guard)),
      open:avg(subset.filter(r=>!r.guard)),...(real?byMode[m]:{})};
  });
  const matched=seeds.map(all=>obj(modes,m=>{
    const group=all.filter(r=>r.mode===m);
    assert.equal(group.length,2);assert.notEqual(group[0].guard,group[1].guard);
    return avg(group);
  }));
  return {layouts:seeds.length,actors:rows[0].actors,seconds:rows[0].seconds,summary,
    huntMinus:obj(modes.filter(m=>m!=='hunt'),m=>differences(matched,obj(fields,k=>r=>r.hunt[k]-r[m][k])))};
}
if(import.meta.main){
  const [folder='results',dest='../evidence/hunt/assists.json']=process.argv.slice(2);
  const sources={ambush:'flankFinal',yard:'yardTest',cast:'finalCast',input:'inputTest'};
  const out={personas,window:.8,burst:.35,cap:100,order:'solver events including simultaneous contacts'};
  for(const [key,file] of Object.entries(sources)){
    const rows=(await readFile(join(folder,file+'.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
    const section=out[key]=report(rows);
    for(const [mode,r] of Object.entries(section.summary)){
      const fmt=k=>+r[k].toFixed(3);
      console.log(key,mode,'chain',fmt('chain'),'follows',fmt('follows'),'expected',fmt('expected'),
        'after grip',fmt('afterGrip'),'after defence',fmt('afterDefense'));
    }
  }
  await writeFile(dest,JSON.stringify(out,rounded)+'\n');
}
