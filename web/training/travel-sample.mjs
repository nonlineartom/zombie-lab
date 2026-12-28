// Measure command response, including failures, on independent physical actors.
// Each request ages in real control intervals. A new heading or pace is an
// observation for the existing network, never a displacement or a joint pose.
// Run from web/: node training/travel-sample.mjs
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {Worker,workerData,parentPort} from 'node:worker_threads';
import {strict as assert} from 'node:assert';
import loadMujoco from '@mujoco/mujoco';
import {Pack} from '../src/pack.ts';
import {loadCast} from '../src/hordeWorld.ts';
import {Traits} from '../src/traits.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
const out=new URL('../../evidence/travel/',import.meta.url);
const root=new URL('../public/lab/',import.meta.url);
const n=160,horizon=80,dim=8,dt=.1;
const labels=['steady','curve','surge','turn','restart'];
const seed=(i,e)=>((Math.imul(i+1,682237)+Math.imul(e+1,1013904223))^0x1228ff02)>>>0;
function stream(seed){
  let state=seed;
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}
if(workerData){
  const [mj,{manifest,spec,cast}]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL(f,root),'utf8'))]);
  const samples=Math.round(dt/spec.control_dt);
  for(let i=workerData.slot;i<cast.length;i+=workerData.jobs){
    const {id,policy,xml}=cast[i];
    const pack=new Pack(mj,spec,[{xml,opts:policy.simOptions}]);
    const [s]=pack.sims,net=createFastPolicy(policy);
    const traits=new Traits(policy.bundle,new URLSearchParams(),manifest.characters);
    traits.fit(s,id);
    const pace=traits.values.speed,lurch=traits.values.lurch,top=traits.ranges.speed[1];
    const data=new Float32Array(n*horizon*dim);
    let fallen=0;
    for(let e=0;e<n;e++){
      const rnd=stream(seed(i,e)),noise=stream(seed(i,e)^0xbbfd12);
      pack.reset(42,0,[{x:0,y:0,yaw:0}]);
      traits.apply(s);
      const kind=e%labels.length;
      let speed=pace*(.72+.58*rnd()),a=(rnd()-.5)*.8;
      let left=10+Math.floor(21*rnd()),distance=4+16*rnd(),stopped=false;
      const curvature=(rnd()-.5)*.76;
      for(let t=0;t<horizon;t++){
        if(kind===1)a+=curvature*dt;
        if(left--<=0){
          const direction=rnd()>.5?1:-1;
          if(kind===2){speed=pace*(1+lurch*(1.2*rnd()-.55));a+=(rnd()-.5)*1.1}
          if(kind===3){a+=direction*(.65+2.12*rnd());speed=pace*(.65+.72*rnd())}
          if(kind===4){stopped=!stopped;speed=stopped?0:pace*(.8+.65*rnd());a+=direction*rnd()*.95}
          left=Math.floor(8+22*rnd());distance=4+16*rnd();
        }
        const cmd=Math.min(speed,top),u=Math.cos(a),v=Math.sin(a);
        for(let k=0;k<samples;k++){
          const [x,y]=s.pelvisPos();
          s.setAction(s.stir(net.act(s.observe(cmd,x+u*distance,y+v*distance)),noise));
          for(let j=0;j<spec.substeps;j++)pack.step(0,0,spec.player.walk_force_cap);
        }
        const [x,y]=s.pelvisPos(),R=s.pelvisR();
        const yaw=Math.atan2(R[3],R[0]),up=s.posture().up?1:0;
        if(t===horizon-1&&!up)fallen++;
        data.set([cmd,u,v,distance,x,y,yaw,up],(e*horizon+t)*dim);
      }
      assert.equal(s.warningCount(),0);
      assert.ok(pack.data.qpos.every(Number.isFinite));
      assert.ok(pack.data.xfrc_applied.every(x=>x===0)&&pack.data.qfrc_applied.every(x=>x===0));
    }
    assert.ok(data.every(Number.isFinite));
    pack.dispose();
    parentPort.postMessage({i,id,pace,top,lurch,fallen,data},[data.buffer]);
  }
}else{
  await mkdir(out,{recursive:true});
  const jobs=Math.min(3,Math.max(1,+(process.env.JOBS||2)));
  const reports=[];
  await Promise.all(Array.from({length:jobs},(_,slot)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{slot,jobs}});
    w.on('error',reject);
    w.on('message',r=>{reports[r.i]=r;console.log(r.id,r.pace,r.top,r.fallen)});
    w.on('exit',code=>code?reject(Error(String(code))):resolve());
  })));
  assert.equal(reports.length,11);
  const meta={rigs:reports.map(({data,...r})=>r),n,horizon,dim,dt,labels,train:[0,100],validation:[100,120],test:[120,160]};
  await writeFile(new URL('sample.json',out),JSON.stringify(meta,null,2)+'\n');
  await writeFile(new URL('sample.f32',out),Buffer.concat(reports.map(r=>Buffer.from(r.data.buffer))));
}
