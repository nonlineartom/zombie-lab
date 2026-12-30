// Calibrate the two best four-body flanking networks from the preceding
// search. Reduce either the pace head or the turn gates in a compromised
// stance. Keep the learned odd (left/right) symmetry intact. This last
// selection includes the released close attacks.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {population} from './pincer-scale.mjs';
import {batch} from './pack-search.mjs';
import {differences,mean} from './matched.mjs';

const [checkpoint,folder,out='results/brake.json',mode]=process.argv.slice(2);
assert.equal(process.env.ARENA,'ambush');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const base=await read(checkpoint),log=await read(join(folder,'latest.json'));
assert.ok(log.ambush&&log.start===base.step&&log.history.length===log.schedule.length);
let pool,parents=[];
for(const r of log.history){
  pool=population(base,parents,r.round,log.schedule[r.round][0]);
  assert.deepEqual(pool.map(c=>c.name),r.scores.map(c=>c.name));
  parents=r.kept.map(name=>pool.find(c=>c.name===name));
}
const final=log.history.at(-1).scores.slice(1);
const best=f=>pool.find(c=>c.name===final.slice().sort((a,b)=>f(b)-f(a))[0].name);
const sources=new Set([best(r=>r.score),best(r=>r.balance)]);
const variants=[pool[0]];
for(const src of sources)for(const [pace,turn,risk,tilt] of [
  [1,1,0,0],[.25,.36,0,0],[.48,.42,0,0],[.16,.65,0,0],[.0,.54,0,0],
  [.4,.74,2.5,1],[.52,.85,5,2],[.65,.64,8,2],[1,.82,8,3],[1,1,10,0],
  [.33,1,5,4],[.56,1,5,6],[1,1,3,6],[.2,1,0,3],[.05,1,1,5],
  [.42,.38,3,4],[.7,.55,6,0],[.25,.49,2,0],[.125,.25,1,2],
]){
  const weights=src.weights.map((v,i)=>{
    if(i<20)return v*pace-(i===5?risk:0);
    if(i>=60)return v*turn;
    // Suppress both turn gates under predicted fall risk or when still
    // pivoting towards the player. Facing straight ahead adds zero.
    return v-tilt*(i%20===5?1:i%20===0?.6:i%20===9?-.6:0);
  });
  variants.push({name:[src.name,pace,turn,risk,tilt].join('/'),weights});
}
const smoke=!!process.env.SMOKE;
const schedule=smoke?[[variants.length,6],[8,6],[4,6]]:
  [[variants.length,48],[13,114],[5,360]];
const lab=batch(new URL('pincer-scale.mjs',import.meta.url),'pack-scale',+(process.env.JOBS||4),{release:true});
const rounds=mode==='resume'?(await read(out)).rounds:[];
let contenders=variants;
if(mode==='resume')assert.deepEqual((await read(out)).schedule,schedule);
const save=async value=>{
  await writeFile(out+'.tmp',JSON.stringify(value)+'\n');
  await rename(out+'.tmp',out);
};
try{
  for(const [j,[count,n]] of schedule.entries()){
    assert.equal(contenders.length,count);
    if(j>=rounds.length){
      const first=47150507+100000*j;
      // A complete six-layout block contains every team with guard on and off.
      const inputs=Array.from({length:n},(_,k)=>({seed:first+101*k,scatter:false,guard:k%2===0,seconds:10}));
      const rows=contenders.map(()=>[]);
      for(let k=0;k<n;k+=6){
        const chunk=inputs.slice(k,k+6);
        const results=await lab.run(chunk.flatMap(t=>contenders.map(c=>({...t,flank:c.weights}))));
        for(const [i,r] of results.entries())rows[i%count].push(r);
        console.log('Ambush',j,k+chunk.length,'/',n,'x',count);
      }
      const keys=Object.keys(rows[0][0]);
      const fields=f=>Object.fromEntries(keys.map(k=>[k,f(k)]));
      const stats=rows.map((r,i)=>({name:contenders[i].name,...fields(k=>mean(r.map(e=>e[k])))}));
      const b=stats[0];
      for(const t of stats){
        t.eligible=t.pincer>=b.pincer&&t.hit>=b.hit-.015&&t.damage>=b.damage*.975&&
          t.upright>=b.upright-.01&&t.attackers>=b.attackers-.03&&t.far<=b.far+.084;
        t.rank=t.score-1.8*Math.max(0,t.far-b.far-.035)-19*Math.max(0,b.upright-t.upright-.005);
      }
      const winner=stats.filter(r=>r.eligible).sort((a,b)=>b.score-a.score)[0];
      const next=[b,...stats.slice(1).sort((a,b)=>b.rank-a.rank).slice(0,(schedule[j+1]?.[0]??1)-1)];
      const paired=differences(rows[stats.indexOf(winner)].map((a,i)=>({a,b:rows[0][i]})),
        fields(k=>r=>r.a[k]-r.b[k]));
      rounds.push({first,n,count,stats,selected:winner.name,next:next.map(r=>r.name),paired});
      await save({schedule,rounds,...contenders[stats.indexOf(winner)]});
      console.log('Selected',winner.name,paired.pincer.delta,paired.hit.delta,paired.far.delta);
    }
    contenders=rounds[j].next.map(name=>variants.find(v=>v.name===name));
  }
}finally{await lab.close()}
