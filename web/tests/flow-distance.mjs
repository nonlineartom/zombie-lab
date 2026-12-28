// From web/, Node 26:
// node tests/flow-distance.mjs
// node --no-wasm-tier-up tests/flow-distance.mjs --handoff
// The spatial option is tested at every physical update, with no rendering.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {district} from '../src/district.ts';
const base=new URL('../../evidence/travel/',import.meta.url);
const out=new URL('distance/',base);
await mkdir(out,{recursive:true});
const machine={cpu:cpus()[0].model,node:process.version};
const round=x=>Number(x.toFixed(5));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function times(a){
  const sorted=a.slice().sort((x,y)=>x-y);
  const q=f=>round(sorted[Math.ceil(f*a.length)-1]);
  return {samples:a.length,mean:round(mean(a)),median:q(.5),p95:q(.95)};
}
const state=['x','y','yaw','phase','speed','vx','vy'];
const full=[...state,'z','radius','rig','mood','urge','side','steerX','steerY','lastX','lastY'];
function checkPair(a,b){
  const view=u=>Buffer.from(u.buffer,u.byteOffset,u.byteLength);
  const buffers=full.map(k=>[view(a[k]),view(b[k]),k]);
  return tick=>{
    for(const [u,v,k] of buffers)if(!u.equals(v)){
      const i=a[k].findIndex((x,i)=>!Object.is(x,b[k][i]));
      assert.fail('Different '+k+' at tick '+tick+', proxy '+i+': '+a[k][i]+' vs '+b[k][i]);
    }
    assert.equal(a.seed,b.seed);
  };
}
function digest(h,f){for(const k of state)h.update(f[k])}
const outputs=async(name,result)=>writeFile(new URL(name+'.json',out),JSON.stringify(result,null,2)+'\n');
const create=(total,seed,near,learned=true,blocks=district)=>
  [false,true].map(fast=>new CrowdFlow(total-near,seed,blocks,learned,fast));

// Force contacts crossing multiple rows and columns of the hash. Include
// exact coincidences and nonstandard radii. An in-place projection moves
// both this disk and the earlier one, whose linked-list cell stays fixed.
function edgeCases(){
  let rng=0x26f2b33;
  const random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  let comparisons=0;
  for(const learned of [false,true]){
    const pair=create(177,937,0,learned),check=checkPair(...pair);
    for(let k=0;k<240;k++){
      const x=3*(random()-.5),y=3*(random()-.5);
      for(let i=0;i<pair[0].count;i++){
        const round=k%2?.000001:.35;
        const a=i%11===0?0:1.5*Math.floor(9*random()-4)+(random()-.5)*round;
        const b=i%11===0?0:1.5*Math.floor(9*random()-4)+(random()-.5)*round;
        const r=.15+random()*.5;
        for(const f of pair){f.x[i]=a;f.y[i]=b;f.radius[i]=r}
      }
      for(let pass=0;pass<2;pass++){
        for(const f of pair)f.pairs(false);
        check(k);comparisons++;
      }
      if(k%10===0){
        const near=Array.from({length:k%31},()=>({x:x+random(),y:y+random(),radius:.3+random()}));
        for(const f of pair)f.step(1/30,x,y,near);
        check(k);comparisons++;
      }
    }
    for(const f of pair)f.reset(17);
    const near=[];
    for(let k=0;k<120;k++){
      if(k%4===0){
        near.length=0;
        for(let j=0;j<k%35;j++)near.push({x:random()*100-50,y:random()*100-50,radius:random()});
      }
      const px=49.7*(k%2?-1:1),py=48*Math.sin(k*.61);
      for(const f of pair){
        if(k%5===0)f.adopt(k,px,py,1.6,-.4,.68,.95);
        f.step([1/60,1/30,.05,.115][k%4],px,py,near);
      }
      check(k);comparisons++;
    }
  }
  return comparisons;
}

async function benchmark(){
  const {seeds,hz,ticks,radii,dim}=JSON.parse(await readFile(new URL('actors-holdout.json',base)));
  const archived=JSON.parse(await readFile(new URL('clearance-holdout.json',base)));
  const file=await readFile(new URL('actors-holdout.f32',base));
  const data=new Float32Array(file.buffer,file.byteOffset,file.length/4);
  const dt=1/hz,warm=90;
  const report={...machine,steps:ticks,hz,warm,near:radii.length,edgeChecks:edgeCases(),runs:[],combined:[]};
  const cases=[...seeds.map((seed,j)=>({seed,j,kind:'autopilot'})),{seed:714,j:0,kind:'reversal'},{seed:2051,j:0,kind:'legacy'}];
  for(const total of [1000,6000]){
    const combined=[[],[]];
    for(const {seed,j,kind} of cases){
      const learned=kind!=='legacy';
      const near=radii.map(radius=>({x:0,y:0,radius}));
      const pair=create(total,seed,radii.length,learned),check=checkPair(...pair);
      const f=pair[0],durations=[[],[]],hash=createHash('sha256'),arrivals=new Uint8Array(f.count);
      let overlaps=0,worst=0,playerMin=Infinity,wallError=0;
      const frames=kind==='reversal'?450:ticks;
      for(let k=0;k<frames;k++){
        const row=(ticks*j+k)*dim;
        // Stress input for the observer only. Reverse 2.25 m/s travel every
        // 0.5 s while the real near-body recordings continue underneath.
        const px=kind==='reversal'?.075*(Math.abs(k%30-15)-7.5):data[row];
        const py=kind==='reversal'?0:data[row+1];
        for(let m=0;m<near.length;m++){
          near[m].x=data[row+2+m*2];near[m].y=data[row+3+m*2];
        }
        for(let pass=0;pass<2;pass++){
          const which=(k+pass)&1,start=performance.now();
          pair[which].step(dt,px,py,near);
          const ms=performance.now()-start;
          if(k>=warm)durations[which].push(ms);
        }
        check(k);digest(hash,f);
        // All geometry checks are outside the two timing regions.
        for(let i=0;i<f.count;i++){
          const x=f.x[i],y=f.y[i],r=f.radius[i],d2=(x-px)**2+(y-py)**2;
          if(d2<9)arrivals[i]=1;
          if(d2<4)playerMin=Math.min(playerMin,Math.sqrt(d2)-r-.22);
          for(const c of near){
            const a=x-c.x,b=y-c.y,dist=a*a+b*b,R=r+c.radius;
            if(dist<R*R){
              const depth=R-Math.sqrt(dist);
              worst=Math.max(worst,depth);
              if(depth>.01)overlaps++;
            }
          }
          for(const b of district)wallError=Math.max(wallError,Math.min(b.w*.5+r-Math.abs(x-b.x),b.d*.5+r-Math.abs(y-b.y)));
        }
      }
      const key=hash.digest('hex'),entered=arrivals.reduce((s,v)=>s+v,0);
      if(total===1000&&kind!=='reversal'){
        const original=archived[learned?'learned':'legacy'].find(x=>x.seed===seed);
        assert.equal(key,original.hash);
        assert.equal(entered,original.arrivals);
        assert.equal(overlaps,original.hard);
      }
      assert.ok(wallError<.0001);
      const [original,fast]=durations.map(times);
      const row={total,kind,seed,frames,hash:key,entered,overlaps,peakNearCm:round(worst*100),
        minPlayerGapCm:round(playerMin*100),maxWallCm:round(wallError*100),original,fast};
      console.log(total,kind,seed,entered,overlaps,original.mean,fast.mean);
      report.runs.push(row);
      if(kind==='autopilot')for(let i=0;i<2;i++)combined[i].push(...durations[i]);
    }
    const [original,fast]=combined.map(times);
    report.combined.push({total,original,fast,percentSaved:round((1-fast.mean/original.mean)*100)});
  }
  await outputs('paired',report);
  console.log(report.combined);
}
if(!process.argv.includes('--handoff'))await benchmark();

// Two independent near-world simulations. Feed the pilot the corresponding
// live crowd, make rapid camera cuts and compare solver state, proxy state,
// handoff identities and the exact handoff events. No scene is rendered.
if(process.argv.includes('--handoff')){
  const [{Horde,loadCast},{Promotion},T,{default:load}]=await Promise.all([
    import('../src/hordeWorld.ts'),import('../src/promotion.ts'),import('three'),import('@mujoco/mujoco')
  ]);
  const root=new URL('../public/',import.meta.url);
  const [mj,assets,raw,student]=await Promise.all([
    load(),loadCast(f=>readFile(new URL('lab/'+f,root),'utf8')),
    readFile(new URL('promotion.bin',root)),readFile(new URL('student.json',root),'utf8').then(JSON.parse)
  ]);
  const bank=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length);
  const seed=7,near=11;
  function replay(total,fast,manual){
    const seconds=manual?16:22;
    const h=new Horde(mj,assets,seed,undefined,true,total,true,student,true,false,
      {travel:true,near,scheduledTouch:true,autoDefense:true});
    const p=new Promotion(h,bank);
    try{
      const f=new CrowdFlow(total-near,seed,district,true,fast);
      f.stride.set(p.flow.stride);
      p.flow=f; // Test harness selects the variant before navigation is reset.
      h.reset(seed);p.reset(seed);
      assert.equal(h.navigator.flow,f);
      const cam=new T.PerspectiveCamera(64,16/9,.035,350),matrix=new T.Matrix4();
      const physical=createHash('sha256'),crowd=createHash('sha256');
      const events=[],dt=h.spec.control_dt;
      let turns=0,px=0,py=0,travel=0,lastHeading=NaN;
      for(let k=0;k<Math.round(seconds/dt);k++){
        const a=h.player;
        // Autopilot with rapid camera cuts. The second test instead uses
        // player input at full speed with three abrupt reversals. Camera
        // follows the new heading. Every pursuer still acts independently.
        const sign=Math.floor(k/200)%2?-1:1;
        const heading=manual?(sign<0?Math.PI:0):Math.floor(k/30)*3*Math.PI/4;
        cam.position.set(a.x,1.62,-a.y);cam.lookAt(a.x+Math.cos(heading),1.47,-a.y-Math.sin(heading));
        cam.updateMatrixWorld();
        p.camera({clip:matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).toArray(),follow:-1});
        if(manual)h.tick({vx:sign*2.3,vy:.2});else h.tick();
        const prior=p.steps;
        p.step();
        physical.update(h.pack.data.qpos);physical.update(h.pack.data.qvel);
        if(prior!==p.steps){digest(crowd,f);crowd.update(p.ids)}
        if(p.event)events.push({...p.event});
        travel+=Math.hypot(a.x-px,a.y-py);
        px=a.x;py=a.y;
        if(k%20===0&&Math.hypot(a.vx,a.vy)>.25){
          const angle=Math.atan2(a.vy,a.vx);
          if(Math.cos(angle-lastHeading)<.5)turns++;
          lastHeading=angle;
        }
      }
      assert.equal(h.pack.sims[0].warningCount(),0);assert.equal(p.check.sims[0].warningCount(),0);
      assert.equal(p.count,events.length);
      return {total,seconds,seed,near,mode:manual?'reversals':'autopilot',steps:p.steps,
        cameraCuts:Math.floor((h.ticks-1)/(manual?200:30)),turns,
        pilotTravelM:round(travel),handoffs:p.count,contacts:h.contacts,physical:physical.digest('hex'),
        crowd:crowd.digest('hex'),events};
    }finally{p.dispose();h.dispose()}
  }
  const rows=[];
  for(const manual of [true,false])for(const total of [1000,6000]){
    const before=replay(total,false,manual),after=replay(total,true,manual);
    assert.deepEqual(before,after);
    console.log(after.mode,total,'identical',after.handoffs,'swaps',after.turns,'pilot turns',after.cameraCuts,'camera cuts');
    rows.push(after);
    await outputs('handoff',{...machine,identical:true,rows});
  }
}
