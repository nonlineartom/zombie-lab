// Is a locally safer choice still useful when everybody makes it?
// Race policies on common layouts, including wild groups. Freeze the
// network for the entire selection and keep the 26-body pilot intact.
import {readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {workerData,isMainThread,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {laboratory} from './hunt-yard.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {batch} from './pack-search.mjs';
import {mean,differences} from './matched.mjs';
import {trafficSize} from '../src/trafficNet.ts';

const load=async path=>JSON.parse(await readFile(path,'utf8'));
const asset=k=>load(new URL('../public/hunt-'+k+'.json',import.meta.url));
const sat=x=>Math.max(0,Math.min(1,x));
function measure(r){
  const {hit,damage,attackers,threat,pincer,nearby,falls,upright}=r;
  const far=r.bodies.reduce((n,b)=>n+b.falls-b.fallenNear,0);
  const v=r.stats.map(s=>s.advance/Math.max(1,s.samples));
  const fast=v[1],margin=fast-(v[0]+v[2]+v[3])/3;
  const offense=.9*hit+.72*sat(damage/70)+.8*sat(attackers/5)+.8*threat+.8*pincer+.15*sat(nearby/4);
  const balance=6*upright-.032*falls-.033*far;
  const speed=.28*sat(fast/.85)+.21*sat(margin/.28);
  const score=offense+balance+speed;
  const [keep,brake,push,a,b,c,d]=r.choices,n=Math.max(1,keep+brake+push+a+b+c+d);
  return {score,offense,balance,speed,hit,damage,attackers,threat,pincer,nearby,falls,far,upright,fast,margin,
    slow:brake/n,boost:push/n,step:(a+b)/n,yield:(c+d)/n};
}
if(workerData?.type==='traffic-fit'){
  const [rush,dash]=await Promise.all(['rush','dash'].map(asset));
  const current=liveHunt({mix:'mixed',shuffle:0,quiet:false},rush,dash,'cast');
  const traffic={weights:workerData.options.weights,profile:{risk:0,margin:0,gain:0,push:0}};
  const lab=await laboratory({...current,traffic,all:true,clearScatter:true});
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>measure(lab.run(t).row)));
  });
}
export const profiles=[
  [0,0,0,0],
  [2,.015,1,0],[6,.035,1,0],[12,.06,1,0],[18,.08,1,0],
  [5,.026,.64,.13],[9,.018,1,.15],[14,.027,1,.15],[22,.045,1,.15],
  [9,.035,.62,.13],[16,.025,.68,.13],[24,.03,.68,.11],[32,.05,.76,.14],
  [12,0,.83,.22],[20,0,.92,.22],[31,.012,1,.17],[48,.018,1,.26],
  [20,.08,.9,.04],[40,.13,.83,.03],[16,.04,.83,.045],[32,.045,1,0],
].map(([risk,margin,gain,push],id)=>({id,profile:{risk,margin,gain,push}}));
export const schedule=[[profiles.length,36,12],[9,72,16],[4,180,16]];
export function acceptable(t,b){
  if(t.id===0)return true;
  return t.hit>=b.hit-.025&&t.damage>=b.damage*.9&&t.attackers>=b.attackers-.22&&
    t.upright>=b.upright+.005&&t.falls<=b.falls-.35&&t.threat>=b.threat-.04&&t.fast>=.88*b.fast;
}
export function survivors(stats,n){
  const b=stats[0],pool=stats.slice(1),result=[b];
  const value=(t,j)=>{
    const short=Math.max(0,.9*b.damage-t.damage)*.02+.3*Math.max(0,b.attackers-t.attackers-.2);
    return t.score-short+[0,.56*t.offense,.5*t.balance,.33*t.speed][j%4];
  };
  while(result.length<n){
    const i=result.length-1;
    pool.sort((a,b)=>value(b,i)-value(a,i));
    result.push(pool.shift());
  }
  return result.map(r=>r.id);
}
if(isMainThread&&import.meta.main){
  const [folder,out='results/traffic-select.json',mode]=process.argv.slice(2);
  const [{weights,name},fit]=await Promise.all(['weights','outcomes'].map(k=>load(join(folder,k+'.json'))));
  assert.equal(name,'traffic');assert.equal(weights.length,trafficSize);
  const plan=process.env.SMOKE?[[4,4,3],[3,4,3],[2,4,3]]:schedule;
  if(!process.env.SMOKE)assert.ok(fit.limit===null&&fit.peerMessages);
  const lab=batch(import.meta.url,'traffic-fit',+(process.env.JOBS||5),{weights});
  const history=mode==='resume'?await load(out):{plan,profiles,fit:fit.best,rounds:[]};
  assert.deepEqual(history.profiles,profiles);assert.deepEqual(history.plan,plan);
  assert.equal(history.fit,fit.best);
  let ids=profiles.map(t=>t.id).slice(0,plan[0][0]);
  try{
    for(const [j,[n,count,seconds]] of plan.entries()){
      assert.equal(n,ids.length);
      if(j>=history.rounds.length){
        const first=54300513+100000*j;
        const scenes=Array.from({length:count},(_,k)=>({seed:first+101*k,scatter:k%4>=2,guard:k%2===0,
          mode:Math.floor(k/4)%3===1?'wild':'hunt',seconds}));
        const rows=ids.map(()=>[]);
        for(let i=0;i<count;i+=4){
          const part=scenes.slice(i,i+4);
          const result=await lab.run(part.flatMap(s=>ids.map(id=>({...s,caution:profiles[id].profile}))));
          for(const [k,r] of result.entries())rows[k%n].push(r);
          console.log('Trial',j,i+part.length,'/',count,'x',n);
        }
        const fields=f=>Object.fromEntries(Object.keys(rows[0][0]).map(k=>[k,f(k)]));
        const stats=ids.map((id,i)=>({id,...fields(k=>mean(rows[i].map(r=>r[k])))}));
        for(const t of stats)t.eligible=acceptable(t,stats[0]);
        const winner=stats.filter(t=>t.eligible).sort((a,b)=>b.score-a.score)[0];
        const next=survivors(stats,plan[j+1]?.[0]??1);
        const paired=differences(rows[ids.indexOf(winner.id)].map((a,i)=>({a,b:rows[0][i]})),
          fields(k=>r=>r.a[k]-r.b[k]));
        history.rounds.push({first,stats,next,winner:winner.id,paired});
        await writeFile(out+'.tmp',JSON.stringify(history)+'\n');await rename(out+'.tmp',out);
        console.log('Selected',winner.id,'falls',winner.falls,'vs',stats[0].falls,'damage',winner.damage);
      }
      ids=history.rounds[j].next;
    }
  }finally{await lab.close()}
}
