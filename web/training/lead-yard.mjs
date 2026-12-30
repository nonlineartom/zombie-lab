// Transfer an individual hand preference to complete physical packs.
// Invert all preferred hands on a second run without moving the spawns,
// consuming any of the solver's random stream or changing role assignments.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {drawHands} from '../src/leadHand.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {batch} from './pack-search.mjs';
import {laboratory} from './hunt-yard.mjs';
import {tasks,sanity} from './contact-check.mjs';
import {score} from './hunt-assists.mjs';
import {mean,differences,rounded} from './matched.mjs';

const arenas=['ambush','yard','cast'],modes=['stock','draw','inverse'];
const common=['hit','hp','multi','chain','first','bites','grips','attackers','upright','falls','power','hands'];
const fields=['advantage','switched','anySwitch','firstChanged','hpChanged','hpGap'];
const obj=(names,f)=>Object.fromEntries(names.map((key,j)=>[key,f(key,j)]));
const load=async file=>JSON.parse(await readFile(file,'utf8'));
const asset=name=>load(new URL('../public/hunt-'+name+'.json',import.meta.url));

export function variation(a,b){
  let switched=0,margin=0,n=0;
  for(const [i,f] of a.preference.entries()){
    if(f===-1){assert.equal(b.preference[i],-1);continue}
    assert.equal(b.preference[i],1-f);
    n++;
    const left=a.firstHand[i],right=b.firstHand[i];
    switched+=+(left>=0&&right>=0&&left!==right);
    margin+=+(left===f)- +(left===1-f)+ +(right===1-f)- +(right===f);
  }
  assert.ok(n>0);
  return {advantage:.5*margin/n,switched:switched/n,anySwitch:+!!switched,
    firstChanged:+(a.opener!==b.opener),hpChanged:+(a.stats.hp!==b.stats.hp),
    hpGap:Math.abs(a.stats.hp-b.stats.hp)};
}
if(workerData?.type==='lead-yard'){
  const {arena,model}=workerData.options;
  const all=arena==='cast';
  const c=liveHunt({mix:'mixed',quiet:false,shuffle:0},await asset('rush'),all?await asset('dash'):undefined,arena);
  const lab=await laboratory({...c,all,clearScatter:true,ambush:arena==='ambush'?'rotate':undefined});
  function play(t,mode){
    const sides=[];
    let restore,preference;
    const beforeTick=h=>{
      const f=h.fight;
      const lead=drawHands(model,t.seed,0,h.pack.sims,f.arms,mode==='inverse');
      preference=[...lead.side];
      f.lead=mode==='stock'?undefined:lead;
      restore=()=>{f.onImpact=undefined;f.lead=undefined};
      f.onImpact=(_,side)=>sides.push(side);
    };
    let result;
    try{result=lab.run({...t,beforeTick,trace:true})}finally{restore?.()}
    const {initial,pose,row:r}=result;
    assert.equal(sides.length,r.events.length);
    const firstHand=preference.map(()=>-1),attackers=new Set();
    let hpLost=0,bites=0,grips=0,opener=-1;
    for(const [j,e] of r.events.entries()){
      if(e.kind==='grip')grips++;
      if(!e.damage)continue;
      hpLost+=e.damage;
      if(opener<0)opener=e.i;
      attackers.add(e.i);
      if(e.kind==='mouth')bites++;
      if(e.kind==='hand'&&firstHand[e.i]<0){
        assert.ok(sides[j]===0||sides[j]===1);
        firstHand[e.i]=sides[j];
      }
      if(hpLost>=100)break;
    }
    const {hit,hp,multi,chain}=score(r);
    const n=preference.filter(i=>i>=0).length;
    const hands=firstHand.filter((side,i)=>side>=0&&preference[i]>=0).length/n;
    const stats={hit,hp,multi,chain,bites,grips,attackers:attackers.size,hands,
      first:r.firstHit??r.seconds,upright:r.upright,falls:r.falls,power:r.peak};
    return {stats,preference,firstHand,opener,initial,pose,roles:r.identities,events:r.events};
  }
  function trial(t){
    const outcomes=obj(modes,key=>play(t,key));
    for(const mode of modes){
      const r=outcomes[mode];
      assert.deepEqual(r.initial,outcomes.stock.initial);assert.deepEqual(r.roles,outcomes.stock.roles);
      if(t.replay)assert.deepEqual(play(t,mode),r);
    }
    const values=obj(modes,key=>outcomes[key].stats);
    return {...t,...values,...variation(outcomes.draw,outcomes.inverse)};
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(trial));
  });
}
function summarize(rows){
  const avg=rows=>obj(common,k=>mean(rows.map(r=>r[k])));
  const summary=obj(modes,k=>avg(rows.map(r=>r[k])));
  summary.mixed=avg([summary.draw,summary.inverse]);
  const groups=[...Map.groupBy(rows,r=>r.seed).values()];
  const paired=groups.map(group=>{
    assert.equal(group.length,2);assert.notEqual(group[0].guard,group[1].guard);
    return {...obj(common,k=>mean(group.map(r=>.5*(r.draw[k]+r.inverse[k])-r.stock[k]))),
      ...obj(fields,k=>mean(group.map(r=>r[k])))};
  });
  const intervals=differences(paired,obj([...common,...fields],k=>r=>r[k]));
  return {layouts:groups.length,summary,intervals};
}
export function transferable(r){
  const v=r.combined.intervals;
  const tolerance={ambush:[.27,.12],yard:[1,.35],cast:[2.25,.63]};
  return v.advantage.lo>0&&v.anySwitch.delta>.05&&v.hp.delta>=-.36&&v.hit.delta>=-.007&&
    v.upright.delta>=-.006&&v.first.delta<=.09&&v.chain.delta>=-.015&&arenas.every(k=>{
      const d=r[k].intervals;
      return d.hp.delta>=-tolerance[k][0]&&d.falls.delta<=tolerance[k][1]&&d.hit.delta>=-.022;
    });
}
if(isMainThread&&import.meta.main){
  const [dir='results/lead-yard',out=join(dir,'report.json')]=process.argv.slice(2);
  const smoke=!!process.env.SMOKE,readOnly=!!process.env.READ_ONLY;
  const archive=name=>load(new URL('../../evidence/hunt/lead'+name+'.json',import.meta.url));
  const claim=smoke?null:await archive('');
  const model=smoke?{type:'fixed',gain:.55,weights:[.44,-.3,.23,.2]}:await archive('-'+claim.winner);
  if(!smoke)assert.equal(model.gain,claim.calibration.selected[claim.winner].gain);
  const cfg={model,smoke,individual:!!claim?.eligible,n:smoke?2:120,start:smoke?267140471:267580399};
  await mkdir(dir,{recursive:true});
  const setup=join(dir,'setup.json');
  if(readOnly||process.env.RESUME)assert.deepEqual(await load(setup),cfg);
  else await writeFile(setup,JSON.stringify(cfg)+'\n',{flag:'wx'});
  const all=[],report={...cfg};
  for(const [index,arena] of arenas.entries()){
    const rows=[];
    const lab=readOnly?null:batch(import.meta.url,'lead-yard',+(process.env.JOBS||5),{arena,model});
    try{
      for(let offset=0;offset<cfg.n;offset+=12){
        const path=join(dir,arena+'-'+offset+'.json');
        const jobs=tasks(arena,cfg.start+index*100003,offset,Math.min(12,cfg.n-offset));
        let batchRows;
        if(readOnly||process.env.RESUME)try{batchRows=await load(path)}catch(e){if(readOnly||e.code!=='ENOENT')throw e}
        if(!batchRows){
          batchRows=await lab.run(jobs);
          await writeFile(path+'.tmp',JSON.stringify(batchRows)+'\n');await rename(path+'.tmp',path);
        }
        assert.equal(batchRows.length,jobs.length);
        for(const [j,t] of jobs.entries()){
          const row=batchRows[j];
          assert.deepEqual(obj(Object.keys(t),k=>row[k]),t);
          for(const mode of modes)sanity(row[mode],common,arena,t.seconds);
          assert.ok(fields.every(k=>Number.isFinite(row[k])));
          assert.ok(Math.abs(row.advantage)<=1&&row.switched>=0&&row.switched<=1);
          assert.equal(row.anySwitch,+(row.switched>0));
          assert.equal(row.hpGap,Math.abs(row.draw.hp-row.inverse.hp));
          assert.equal(row.hpChanged,+(row.hpGap>0));
        }
        rows.push(...batchRows);
        console.log(arena,rows.length/2,'/',cfg.n,'layouts');
      }
    }finally{await lab?.close()}
    report[arena]=summarize(rows);all.push(...rows);
  }
  report.combined=summarize(all);
  report.eligible=cfg.individual&&transferable(report);
  const {weights,...identity}=model;
  report.model=identity;
  await writeFile(out+'.tmp',JSON.stringify(report,rounded)+'\n');await rename(out+'.tmp',out);
  if(report.eligible&&!readOnly&&!process.env.CHECK_ONLY){
    const lines=['// Generated by training/lead-yard.mjs after both independent checks.',
      "import type {LeadModel} from './leadHand.ts';",
      "export const leadModel:LeadModel={type:'"+model.type+"',gain:"+model.gain+",weights:["];
    for(let k=0;k<weights.length;k+=6)lines.push('  '+weights.slice(k,k+6).join(',')+',');
    lines.push(']};');
    await writeFile(new URL('../src/leadWeights.ts',import.meta.url),lines.join('\n')+'\n');
  }
  console.log('Group hand preference',report.combined.intervals.advantage,'eligible',report.eligible);
}
