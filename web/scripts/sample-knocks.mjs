// Generate distant-body knockdowns from the deployed locomotion policies,
// each with a short lateral/forward chest impulse. The impulses represent
// external collisions in this offline data collection only. No hand-authored
// joints, actor keys, root edits or get-up targets are applied to the solver.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {Pack} from '../src/pack.ts';
import {loadCast} from '../src/hordeWorld.ts';
import {Traits} from '../src/traits.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
const root=new URL('../public/',import.meta.url);
const [mj,{manifest,spec,cast}]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('lab/'+f,root),'utf8'))]);
const [mode='sweep',indices='0,1,2,3,5,6,7,8,9,10',samples='12',name='knock-samples',offset='0']=process.argv.slice(2);
const dt=spec.control_dt;
function makeWorld(index){
  const {xml,id,policy}=cast[index];
  const pack=new Pack(mj,spec,[{xml,opts:policy.simOptions}]);
  const {model,data,sims:[s]}=pack,engine=createFastPolicy(policy);
  const traits=new Traits(policy.bundle,new URLSearchParams(),manifest.characters);
  traits.fit(s,id);
  const chest=mj.mj_name2id(model,1,'chest'+s.suffix);
  const head=mj.mj_name2id(model,1,'head'+s.suffix);
  assert.ok(chest>=0&&head>=0);
  const n=model.nbody-s.pelvis;
  function run(side,attempt,capture=false){
    let seed=(index*7+side+3)*198924+Math.imul(attempt+1,152845103);
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const warmup=46+Math.floor(58*rnd());
    const angle=(side===2?Math.PI:-side*(Math.PI*.5+.28))+(.5-rnd())*(side?1.16:.79);
    const speed=.76+2.10*rnd(),ticks=5+Math.floor(6*rnd());
    const force=speed*s.totalMass/(ticks*dt);
    pack.reset(14,0,[{x:0,y:0,yaw:0}]);
    traits.apply(s);
    let startX,startY,lost,down,low=10,lowest,land,stand,aligned,stable=0;
    let travel=0,previous,last,violations=0,lastLow,drift=0,dir=0,lowCount=0;
    const poses=[];
    for(let k=-warmup;k<500;k++){
      if(k>=0){
        const p=s.posture(),a=data.xpos,j=3*s.pelvis,x=a[j],y=a[j+1];
        const h=p.head/s.restHead,z=a[j+2]/s.restPelvis,g=h*.52+z*.48;
        if(k===0){
          if(!p.up)return;
          startX=x;startY=y;
        }
        if(previous)travel+=Math.hypot(x-previous[0],y-previous[1]);
        previous=[x,y];
        if(!p.up)lost??=k;
        if(p.low){
          down??=k;
          lastLow=k;
          const u=a[3*head]-x,v=a[3*head+1]-y;
          dir+=(side===2?-u:side?-side*v:u)/Math.max(.01,Math.hypot(u,v));
          if(land)drift+=Math.hypot(x-startX-land.x,y-startY-land.y);
          lowCount++;
        }
        if(!down&&k>75)return;
        if(g<low){
          low=g;lowest=k;
          const u=a[3*head]-x,v=a[3*head+1]-y;
          const radius=Math.hypot(u,v);
          aligned=(side===2?-u:side?-side*v:u)/Math.max(.01,radius);
          land={x:x-startX,y:y-startY,g,h,z,angle:Math.atan2(v,u),radius};
        }
        if(capture){
          const pose=new Float32Array(n*7);
          pose.set(a.subarray(j));
          for(let b=0;b<n;b++){pose[3*b]-=x;pose[3*b+1]-=y}
          pose.set(data.xquat.subarray(4*s.pelvis),3*n);
          poses.push(pose);
        }
        if(down){
          if(!p.up){stand=undefined;stable=0}
          else {
            stand??=k;
            if(++stable>=17&&h>.80&&z>.8){
              const R=s.pelvisR();
              const yaw=Math.atan2(R[3],R[0]);
              if(Math.abs(yaw)<.60||stable>42){last={yaw,k,x:x-startX,y:y-startY};break}
            }
          }
        }
      }
      const act=engine.act(s.observe(traits.values.speed,14,0));
      s.setAction(s.stir(act,rnd));
      if(k>=0&&k<ticks){
        data.xfrc_applied[chest*6]=force*Math.cos(angle);
        data.xfrc_applied[chest*6+1]=force*Math.sin(angle);
      }else if(k===ticks)data.xfrc_applied.fill(0);
      for(let j=0;j<spec.substeps;j++){
        pack.step(0,0,spec.player.walk_force_cap);
        const f=data.actuator_force,r=model.actuator_forcerange;
        for(let m=0;m<s.nAct;m++)if(f[m]<r[2*m]-1e-6||f[m]>r[2*m+1]+1e-6)violations++;
      }
    }
    assert.equal(s.warningCount(),0);
    assert.equal(violations,0);
    assert.ok(data.qpos.every(Number.isFinite));
    if(!last||!land||!stand||!lost||!down||lowest>=stand||lowest<13)return;
    const landDist=Math.hypot(land.x,land.y);
    const score=3.2*aligned+4.1*dir/lowCount-.8*Math.abs((last.k-down)*dt-3.8)-3*Math.abs(down*dt-.57)
      -.77*travel-2.15*Math.abs(last.yaw)-.7*Math.abs(landDist-1)-6*Math.abs(low-.18)
      -.16*Math.max(0,force-1150)/200-1.45*Math.max(0,.51-land.radius)-2*drift/lowCount;
    return {index,id,side,attempt,score,warmup,ticks,speed,angle,force,aligned,lost,down,lastLow,lowest,land,stand,travel,last,
      ...(capture?{poses}:{})};
  }
  return {run,dispose:()=>pack.dispose(),n};
}

if(mode==='sweep'){
  const rows=[];
  for(const i of indices.split(',').map(Number)){
    const rig=makeWorld(i);
    try{
      for(const side of (process.argv[7]??'0,-1,1,2').split(',').map(Number)){
        const found=[];
        for(let j=0;j<+samples;j++){
          const attempt=rig.run(side,+offset+j);
          if(attempt)found.push(attempt);
        }
        found.sort((a,b)=>b.score-a.score);
        const a=found[0];
        console.log(i,side,found.length,a?['score '+a.score.toFixed(1),'dir '+a.aligned.toFixed(2),'fall '+(a.lowest*dt).toFixed(2),
          'recover '+((a.last.k-a.lowest)*dt).toFixed(2),'travel '+a.travel.toFixed(1),'low '+a.land.g.toFixed(2),'yaw '+a.last.yaw.toFixed(2)].join(' '):'NO RECOVERY');
        rows.push(...found);
      }
      await writeFile(name+'.json',JSON.stringify(rows));
    }finally{rig.dispose()}
  }
}

// These indices identify input perturbations for successful training rolls,
// never when to fall. Every release recomputes all four contact directions.
if(mode==='bake'){
  const {knockSides,knockLength,segments,knockBank}=await import('../src/knockPose.ts');
  const selected=[[3,16,27,27],[20,22,22,23],[25,24,18,15],[13,14,8,24],null,[19,29,2,22],
    [13,25,23,7],[7,20,0,25],[17,19,7,25],[0,16,1,14],[24,12,2,52]];
  const out=[1,selected.length,knockSides.length,knockLength];
  const offsets=new Int8Array(selected.length*knockSides.length*knockLength*4);
  const cm=x=>Math.round(100*x);
  const cap=(x,y)=>{
    const v=Math.min(1,1.012/Math.max(.001,Math.hypot(x,y)));
    return [cm(v*x),cm(v*y)];
  };
  for(let i=0;i<selected.length;i++){
    const list=selected[i];
    if(!list){out.push(0);continue}
    const rig=makeWorld(i);
    out.push(rig.n);
    try{
      for(let j=0;j<knockSides.length;j++){
        const a=rig.run(knockSides[j],list[j],true);
        assert.ok(a&&a.aligned>.45,'Bad direction or no recovery for '+i+'/'+knockSides[j]);
        const enter=a.down+10,release=Math.round(enter+.35*(a.lastLow-enter)),end=a.last.k;
        const key=[0,enter,release,end];
        const trace=[a.poses[0]];
        for(let s=0;s<3;s++){
          for(let p=1;p<=segments[s];p++){
            const frame=Math.round(key[s]+(key[s+1]-key[s])*p/segments[s]);
            trace.push(a.poses[frame]);
          }
        }
        // Place the movement disk near the sternum as the body goes down.
        // The whole measured skeleton shifts together, preserving each joint.
        const centers=trace.map(p=>{
          const low=Math.min(1,Math.max(0,(.87-p[2]/trace[0][2])*1.8));
          return [0,1].map(axis=>(.24*p[3+axis]+.26*p[6+axis])*low);
        });
        for(let tick=0;tick<trace.length;tick++){
          const p=trace[tick].slice(),axis=[];
          for(let k=0;k<2;k++){
            const delta=.25*centers[Math.max(0,tick-1)][k]+.5*centers[tick][k]+.25*centers[Math.min(trace.length-1,tick+1)][k];
            for(let q=k;q<3*rig.n;q+=3)p[q]-=delta;
            // The final two leg chains have the same indexing, including
            // the one-armed cast. The other endpoint follows the skull.
            const footA=(rig.n-4)*3+k,footB=(rig.n-1)*3+k;
            axis.push([.89*p[6+k]+.11*p[3+k],
              .38*(p[footA]+p[footB])+.12*(p[footA-3]+p[footB-3])]);
          }
          const [x,y]=axis,at=((i*knockSides.length+j)*knockLength+tick)*4;
          offsets.set([...cap(x[0],y[0]),...cap(x[1],y[1])],at);
          out.push(...p);
        }
        console.log(a.id,a.side,'head low',+(a.down*dt).toFixed(2),'back up',+(a.stand*dt).toFixed(2),
          'peak push',Math.round(a.force),'N','span',+(end*dt).toFixed(2));
      }
    }finally{rig.dispose()}
  }
  const bank=Float32Array.from(out);
  assert.ok(bank.every(Number.isFinite));
  knockBank(bank);
  await writeFile(new URL('crowd-knock.bin',root),bank);
  const encoded=Buffer.from(offsets.buffer).toString('base64').match(/.{1,112}/g).map(s=>"  '"+s+"'").join('+\n');
  await writeFile(new URL('../src/knockShapes.ts',root),
    '// Generated by scripts/sample-knocks.mjs bake. Capsule endpoints in cm, XY pairs.\n'+
    'export const knockOffsets=Int8Array.from(atob(\n'+encoded+'\n),c=>c.charCodeAt(0));\n');
  console.log('Saved',knockSides.length*(selected.length-1),'knockdowns,',bank.byteLength,'bytes.');
}
