// Six encounters in one uninterrupted simulation. Only the final encounter
// changes between interventions. No stored poses are fed back into the solver.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {A,B,band,group,sample,decision,movement} from './trial.mjs';
import {load,seeds,sensitised} from './weights.mjs';
import {profiles} from '../../../web/src/attentionModel.ts';
import {district,waveHalf} from '../../../web/src/district.ts';
import {rng} from '../profiles/trial.mjs';

export const modes=['silent','repeat','muted','unfamiliar','without'];
export const interventions=[...modes,'noExcitement','noJoining','recallOnly'];
export const individual=['silent','repeat','muted','muteOne','muteRandom','oneOnly','none'];
const gap=160,first=40,final=first+5*gap;
const pose=f=>[f.x.slice(),f.y.slice(),f.vx.slice(),f.vy.slice()];
const total=v=>v.reduce((s,x)=>s+x,0);

export function continuous(n,seed,w,shape,mode,record=false,offset=0){
  assert((interventions.includes(mode)||individual.includes(mode))&&['moving','fixed'].includes(shape));
  const open=n===48,rand=rng(seed*139487+400);
  const {a,m,f}=group(n,seed,w,{},open?[]:district,n===6000?waveHalf:50);
  const tx=open?13:0,ty=0;
  const side=open&&seed%2?-1:1;
  const ex=open?7+rand():14+offset,ey=open?side*(4+rand()):4;
  const sx=shape==='fixed'?ex:open?ex+8:4+offset;
  const radius=open?36:26,flock=f.swarm.flock;
  if(open){
    const noise=()=>rand()+rand()+rand()-1.5;
    for(let i=0;i<n;i++)f.adopt(i,(i%8-3.5)*1.36+.10*noise(),(Math.floor(i/8)-2.5)*1.36+.10*noise(),
      0,0,(rand()-.5)*.6,rand());
  }
  const rows=Array.from(m.rate,(rate,id)=>({id,profile:profiles[a.profile[id]],band:band(rate),
    rate,affinity:m.affinity[id],priorCalls:0,prior:0,inspections:0,history:0,hears:0,...sample()}));
  const rounds=[],frames=[];
  let current,pre,after,later,loudest=-1,random=-1;
  const snap=t=>{
    const q=v=>Math.round(v*100),key=Math.floor((t-1-first)/gap)+1;
    frames.push(Array.from(f.x,(x,i)=>{
      const k=a.tracks.find(i,key,t*.05);
      return [q(x),q(f.y[i]),a.focus[i],a.muted[i]?0:q(a.signal[i]),q(f.yaw[i]),
        q(a.peerLevel[i]),flock.seen[i],rows[i].prior,rows[i].inspections,
        a.recall&&k>=0&&m.comparisons[k]?q(m.expected[k]):null];
    }));
  };
  const end=final+(w.renewal?168:88);
  for(let t=0;t<end;t++){
    const r=t>=final+gap?-1:Math.floor((t-first)/gap),u=t-first-r*gap,key=r+1;
    if(record&&t%4===0)snap(t);
    if(r>=0&&u===0){
      assert(!a.focus.some(Boolean));
      current=Array.from({length:n},()=>({...sample(),heard:0,empty:0}));
      if(t===final){
        pre=pose(f);
        if(open){
          // Select on earlier behaviour, before any sixth-alarm response.
          const candidates=rows.filter(s=>s.band==='persistent');
          random=candidates[Math.floor(rng(seed*13527+539)()*candidates.length)]?.id??-1;
          loudest=candidates.sort((x,y)=>y.priorCalls-x.priorCalls||x.id-y.id)[0]?.id??-1;
          if(mode==='muteOne'&&loudest>=0)a.muted[loudest]=1;
          if(mode==='muteRandom'&&random>=0)a.muted[random]=1;
          if(mode==='none'||mode==='oneOnly')a.muted.fill(1);
          if(mode==='oneOnly'&&loudest>=0)a.muted[loudest]=0;
        }else assert(interventions.includes(mode));
        if(mode==='muted')for(const s of rows)a.muted[s.id]=+(s.band==='persistent');
        if(mode==='without')a.recall=undefined;
        if(mode==='noExcitement')m.setMotivation(0,1);
        if(mode==='noJoining')m.setMotivation(1,0);
        if(mode==='recallOnly')m.setMotivation(0,0);
      }
    }
    if(r>=0&&u<=80&&u%8===0&&(r<5||mode!=='silent')){
      const x=sx+(ex-sx)*(u/80);
      a.emit({key,x,y:ey,level:.98,radius,origin:1,signature:r===5&&mode==='unfamiliar'?B:A});
      for(let i=0;i<n;i++){
        const k=a.tracks.find(i,key,t*.05);
        if(k<0)continue;
        if(!current[i].heard&&r===5&&a.recall){
          // Walls or range may break one broadcast into two locally
          // audible bouts. Count source presentations and bouts separately.
          assert(m.comparisons[k]>=rows[i].prior&&m.comparisons[k]<=6);
          rows[i].history=m.comparisons[k];
        }
        current[i].heard=1;
      }
    }
    // Only a listener with its own active track, a clear view and physical
    // proximity can inspect the endpoint after the final pulse of a burst.
    if(r>=0&&r<5&&u>=80&&u<=124&&u%4===0){
      for(let i=0;i<n;i++){
        if(!current[i].heard||current[i].empty)continue;
        const dx=ex-f.x[i],dy=ey-f.y[i];
        if(dx*dx+dy*dy<=2.25**2&&flock.clear(f.x[i],f.y[i],dx,dy)&&a.reject(i,key)){
          current[i].empty=1;
          rows[i].inspections++;
        }
      }
    }
    f.step(.05,tx,ty);
    if(r<0)continue;
    if(u<88&&u%4===3){
      for(let i=0;i<n;i++){
        const s=current[i];
        decision(s,a.focus[i],a.muted[i]?0:a.signal[i],flock.seen[i],(u-3)/4);
        assert(!s.direct||s.heard);
      }
      if(u===87&&r===5){
        after=pose(f);
        for(const s of rows){
          const x=current[s.id];
          Object.assign(s,x,{hears:x.heard,calls:x.calls/22});
          assert(Number.isFinite(s.calls+f.x[s.id]+f.y[s.id]));
        }
      }
    }
    if((r<5&&u===124)||(r===5&&u===87)){
      const counts={};
      for(const k of ['heard','ever','held','called','empty'])counts[k]=total(current.map(s=>s[k]));
      if(r<5)for(const s of rows){
        s.prior+=current[s.id].heard;
        s.priorCalls+=current[s.id].calls;
      }
      rounds.push(counts);
    }
  }
  if(record)snap(end);
  if(w.renewal){
    later=pose(f);
    assert(!a.focus.some(Boolean));
  }
  assert.equal(rounds.length,6);
  return {n,seed,shape,mode,tx,ty,sx,ex,ey,pre,after,later,rounds,rows,frames,loudest,random};
}

export function measure(test,q){
  assert.deepEqual(test.pre,q.pre);
  assert.deepEqual(test.rounds.slice(0,5),q.rounds.slice(0,5));
  for(const s of test.rows){
    const i=s.id;
    assert(s.inspections===q.rows[i].inspections&&s.prior===q.rows[i].prior);
    movement(s,[test.after[0][i],test.after[1][i]],[q.after[0][i],q.after[1][i]],
      q.tx,q.ty,q.ex,q.ey);
    if(test.later){
      const z={held:s.held};
      movement(z,[test.later[0][i],test.later[1][i]],[q.later[0][i],q.later[1][i]],
        q.tx,q.ty,q.ex,q.ey);
      s.later=z.diverted;s.laterCommitted=z.committed;
    }
  }
  return test.rows;
}

function summarise(rows){
  const stats={};
  const group=(key,keep)=>{
    const selected=rows.filter(keep),sum={n:selected.length};
    for(const k of ['ever','held','called','diverted','committed','peer','hears','prior','inspections'])
      sum[k]=total(selected.map(s=>s[k]));
    if(rows[0].later!==undefined)for(const k of ['later','laterCommitted'])sum[k]=total(selected.map(s=>s[k]));
    sum.split=selected.filter(s=>s.history>s.prior).length;
    stats[key]=sum;
  };
  group('all',()=>true);group('prior',s=>s.prior===5);
  group('heard',s=>s.hears);group('inspected',s=>s.inspections>0);
  for(const b of ['persistent','gradual','quick']){
    group(b,s=>s.band===b);
    group('experienced_'+b,s=>s.prior===5&&s.band===b);
  }
  group('quickSocial',s=>s.profile==='social'&&s.band==='quick');
  group('experiencedSocial',s=>s.prior===5&&s.profile==='social'&&s.band==='quick');
  return stats;
}

function run(n,seed,w,shape){
  const q=continuous(n,seed,w,shape,'silent'),by={};
  assert(!q.rows.some(s=>s.held||s.hears||s.ever));
  for(const mode of (w.renewal?interventions:modes).slice(1)){
    const test=continuous(n,seed,w,shape,mode);
    const data=summarise(measure(test,q));
    for(const [name,sum] of Object.entries(data))by[mode+'/'+name]=sum;
    if(mode==='repeat'){
      for(const [i,round] of test.rounds.entries())by['round'+(i+1)]={n,...round};
    }
  }
  return {seed,by};
}

if(import.meta.main){
  const [dest,fit,count='48',size='48',base='86100',variant='recall']=process.argv.slice(2);
  assert(seeds.includes(+fit));
  assert(['both','recall'].includes(variant));
  const w=variant==='both'?sensitised(+fit):load(+fit),n=+size;
  mkdirSync(dest,{recursive:true});
  for(const shape of ['moving','fixed']){
    const records=[];
    for(let j=0;j<+count;j++){
      records.push(run(n,+base+j,w,shape));
      if(n>48)console.log(+fit,n,shape,j+1);
    }
    const data={fit:+fit,n,shape,records};
    writeFileSync(join(dest,'loop-'+n+'-'+shape+'-'+fit+'.json'),JSON.stringify(data)+'\n');
    console.log(fit,n,shape,records.length,'starts x',w.renewal?interventions.length:modes.length,'arms');
  }
}
