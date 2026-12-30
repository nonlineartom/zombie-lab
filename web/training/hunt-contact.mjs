// Counterfactual personality swaps. Hold anatomy, desired pace, guard,
// starting angles and evasions constant across all four choices. Disable
// locomotion differences here to isolate behaviour at contact.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {pool,random} from './interaction-rollout.mjs';
import {approaches} from './strike-sample.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {personas} from '../src/persona.ts';
import {styleFor} from '../src/lunge.ts';
import {mean,differences,rounded} from './matched.mjs';

const [out,count='80',first='23141173']=process.argv.slice(2);
const {attack,strike,lunges,styles}=liveHunt({mix:'mixed',quiet:false,shuffle:0});
const n=+count*26,rng=random(+first^0x62af);
const bank=approaches(n,+first,true).map(r=>({...r,pace:.98+.43*rng()}));
const lab=pool(+(process.env.JOBS||4),true);
const rows=[];
const values=r=>({
  hit:+(r.damage>0),bite:+(r.mouths>0),grip:+(r.latches>0),pull:r.gripPull,hold:r.held,
  repeated:+(r.hands>=2),early:+(r.firstHit!=null&&r.firstHit<1.4),damage:r.damage,
  fall:+(r.up<1),upright:r.up,power:r.meanPower,guarded:r.parries+r.shoves,
});
try{
  for(let k=0;k<n;k+=104){
    const slice=bank.slice(k,k+104);
    const data=await lab.run(slice.flatMap(r=>personas.map((_,role)=>({
      ...r,role,attack,strike,lunges,styles,
    }))));
    for(const [i,scene] of slice.entries()){
      const batch=data.slice(i*4,4*i+4);
      for(const [j,r] of batch.entries()){
        assert.equal(r.seed,scene.seed);assert.equal(r.role,j);assert.equal(r.id,batch[0].id);
        assert.equal(r.onset?.t,batch[0].onset?.t);
        assert.deepEqual(r.onset?.x.slice(0,32),batch[0].onset?.x.slice(0,32));
        assert.ok(r.hands<=r.handContacts&&r.mouths<=r.mouthContacts&&r.maxForce<650.001);
      }
      rows.push({seed:scene.seed,id:batch[0].id,guard:!!scene.defense,
        choices:batch.map(r=>r.decision),stats:batch.map(values)});
    }
    console.log(rows.length,'/',n);
  }
}finally{await lab.close()}
const fields=f=>Object.fromEntries(Object.keys(rows[0].stats[0]).map(k=>[k,f(k)]));
function summary(r){
  return Object.fromEntries(personas.map((role,j)=>{
    const group=r.filter(t=>styleFor(styles,t.id,j));
    const choices=[0,1,2,3,-1].map(x=>r.filter(t=>t.choices[j]===x).length);
    const metrics=rows=>({
      mean:fields(k=>mean(rows.map(t=>t.stats[j][k]))),
      vsOtherThree:differences(rows,fields(k=>t=>t.stats[j][k]-mean(t.stats.filter((_,i)=>i!==j).map(s=>s[k])))),
    });
    return [role,{n:r.length,choices,...metrics(r),special:group.length>1?{n:group.length,...metrics(group)}:null}];
  }));
}
const result={first:+first,n,all:summary(rows),open:summary(rows.filter(r=>!r.guard)),
  guarded:summary(rows.filter(r=>r.guard)),
  uniqueChoices:mean(rows.map(r=>new Set(r.choices).size)),
  differentOutcomes:mean(rows.map(r=>+(new Set(r.stats.map(a=>a.damage)).size>1)))};
for(const [role,m] of Object.entries(result.all))console.log(role,JSON.stringify(m.mean,rounded));
await writeFile(out,JSON.stringify(result,rounded,2)+'\n');
