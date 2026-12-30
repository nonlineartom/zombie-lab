// Confirm the shipped hand controllers on fresh encounters. Every layout
// stays in the denominator, including escapes and late arrivals. The longer
// bank uses all 26 bodies. Defense and movement are identical at the start.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {bank} from './attack-learn.mjs';
import {pool} from './interaction-rollout.mjs';
import {approaches} from './strike-sample.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {personas} from '../src/persona.ts';
import {differences,mean,rounded} from './matched.mjs';

const modes=['stock','single','routed'];
const fields={
  hit:r=>+(r.damage>0),damage:r=>r.damage,hands:r=>r.hands,repeats:r=>+(r.hands>=2),
  bite:r=>+(r.mouths>0),latch:r=>+(r.latches>0),pull:r=>r.gripPull,
  hold:r=>r.held,up:r=>r.up,down:r=>+(r.up<1),parries:r=>r.parries,shoves:r=>r.shoves,
  early:r=>+(r.firstHit!=null&&r.firstHit<1.4),power:r=>r.meanPower,
};
function stats(pairs){
  const out={n:pairs.length};
  for(const name of modes){
    const m=out[name]={};
    for(const [k,f] of Object.entries(fields))m[k]=mean(pairs.map(p=>f(p[name])));
    m.peakForce=Math.max(...pairs.map(p=>p[name].maxForce));
  }
  out.choices=[0,1,2,3,-1].map(k=>pairs.filter(p=>p.routed.decision===k).length);
  return out;
}
function compare(pairs){
  const summary=stats(pairs);
  const paired=other=>differences(pairs,Object.fromEntries(
    Object.entries(fields).filter(([k])=>['hit','damage','bite','repeats','latch','down'].includes(k))
      .map(([k,f])=>[k,p=>f(p.routed)-f(p[other])])));
  return {...summary,vsStock:paired('stock'),vsSingle:paired('single'),
    roles:Object.fromEntries(personas.map((r,j)=>[r,stats(pairs.filter(p=>p.scene.role===j))])),
    guarded:stats(pairs.filter(p=>!!p.scene.defense)),open:stats(pairs.filter(p=>!p.scene.defense)),
    dodging:stats(pairs.filter(p=>p.scene.dodge!==0)),
    byRig:Object.fromEntries([...new Set(pairs.map(p=>p.stock.id))].map(id=>[id,stats(pairs.filter(p=>p.stock.id===id))]))};
}
async function measure(tasks,lab,attack,strike,lunges,styles){
  const rows=[],batch=208;
  for(let k=0;k<tasks.length;k+=batch){
    const slice=tasks.slice(k,k+batch);
    const data=await lab.run(slice.flatMap(t=>[t,{...t,attack},{...t,attack,strike,lunges,styles}]));
    for(let j=0;j<slice.length;j++){
      const [stock,single,routed]=data.slice(3*j,3*j+3);
      for(const r of [stock,single,routed]){
        assert.deepEqual(r.onset,stock.onset);
        assert.equal(r.id,stock.id);
        assert.equal(r.role,stock.role);
        assert.ok(r.maxForce<650.001&&r.hands<=r.handContacts&&r.mouths<=r.mouthContacts);
        if(!slice[j].defense)assert.equal(r.parries+r.shoves,0);
      }
      assert.ok(routed.decision>=-1&&routed.decision<=3);
      rows.push({scene:slice[j],stock,single,routed});
    }
    console.log(rows.length,'/',tasks.length);
  }
  return compare(rows);
}
const [out='results/duels.json',size='100',start='3300000']=process.argv.slice(2);
const live=liveHunt({mix:'mixed',quiet:false,shuffle:0});
const strike=process.env.STRIKE?JSON.parse(await readFile(process.env.STRIKE,'utf8')):live.strike;
if(!strike)throw Error('Load a trained selector');
const lab=pool(+(process.env.JOBS||4),true);
try{
  const data={styles:Object.fromEntries(Object.entries(live.styles??{}).map(([k,v])=>[k,v.ids])),specialists:Object.keys(live.lunges??{}),choiceOrder:['stock','mixed','grip','bite','none'],extendedStart:+start};
  data.core=await measure(bank(2,+size*44).map(s=>({...s,entry:true})),lab,live.attack,strike,live.lunges,live.styles);
  data.extended=await measure(approaches(+size*52,+start,true),lab,live.attack,strike,live.lunges,live.styles);
  await writeFile(out,JSON.stringify(data,rounded,2)+'\n');
  for(const r of [data.core,data.extended]){
    console.log(r.n,'trials, choices',r.choices);
    for(const k of modes)console.log(k,JSON.stringify(r[k],rounded));
  }
}finally{await lab.close()}
