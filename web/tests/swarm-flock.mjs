// Node tests include held-occluded counterfactuals and a simple timing probe.
// The timing section exercises sensing in isolation, not rendering or physics.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {SwarmFlock} from '../src/swarmFlock.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {district} from '../src/district.ts';
const fields='seen confidence age bias goalX goalY trackX trackY alignX alignY cohereX cohereY avoidX avoidY pressure density socialX socialY searchX searchY'.split(' ');
const sample=s=>Object.fromEntries(fields.map(k=>[k,s[k].slice()]));
function actors(rows){
  const at=(k,zero=0)=>Float32Array.from(rows,v=>v[k]??zero);
  return {x:at(0),y:at(1),yaw:at(2),vx:at(3),vy:at(4),floorHeight:at(5),radius:at(6,.33)};
}
function run(s,b,n,x,y,dt=.02){
  for(let k=0;k<n;k++)s.update(dt,x,y,b);
}
function limits(s,n){
  for(let i=0;i<n;i++){
    for(const k of fields)assert.ok(Number.isFinite(s[k][i]),k);
    for(const k of ['seen','confidence','density','pressure'])assert.ok(s[k][i]>=0&&s[k][i]<=1,k);
    assert.ok(Math.abs(s.bias[i])<=1);
    for(const k of ['align','cohere','avoid','social','search','track']){
      const length=Math.hypot(s[k+'X'][i],s[k+'Y'][i]);
      assert.ok(length<=({social:.65,track:4}[k]??1)+1e-6,k);
    }
  }
}
const facing=Math.PI;
// Only the first walker can sense the target. Information must pass through
// real intermediate neighbours, preserve timestamps and expire without echoes.
for(const dt of [.02,.05,.2]){
  const b=actors([[0,0],[-2.6,0,facing],[-5.2,0,facing],[-7.8,0,facing],[-12,0,facing]]);
  const s=new SwarmFlock(5,7);
  run(s,b,1,6,0,dt);
  assert.deepEqual([...s.seen],[1,0,0,0,0]);
  assert.deepEqual([...s.confidence],[1,0,0,0,0]);
  run(s,b,Math.round(.2/dt),6,0,dt);
  assert.ok(s.confidence[1]>0&&s.confidence[2]===0&&s.confidence[3]===0);
  run(s,b,Math.round(1/dt),6,0,dt);
  assert.ok(s.confidence[3]>.4&&s.confidence[3]<s.confidence[1]);
  assert.ok(s.age[3]>.4&&s.age[3]>s.age[1]);
  assert.equal(s.confidence[4],0);
  assert.ok(Math.abs(s.goalX[3]-6)<.2);
  run(s,b,Math.round(6.6/dt),40,30,dt);
  assert.equal(Math.max(...s.confidence),0);
  assert.ok(s.age.every(x=>x===99)&&s.trackX.every(x=>!x)&&s.trackY.every(x=>!x));
  assert.ok(Math.hypot(s.goalX[1]-b.x[1],s.goalY[1]-b.y[1])>5.9);
  const old=s.searchX.slice();
  run(s,b,Math.round(2/dt),40,30,dt);
  assert.notDeepEqual(old,s.searchX);
  limits(s,5);
}
// A solid box screens both player and nearby walkers. Even a considerable
// change in the hidden target trajectory must leave the decisions identical.
const box=[{x:0,y:0,w:.5,d:10}];
{
  const b=actors([[-.8,0],[-.8,1],[-.8,2]]),a=new SwarmFlock(3,123,box),c=new SwarmFlock(3,123,box);
  for(let tick=0;tick<180;tick++){
    a.update(.02,1,Math.sin(tick*.03),b);
    c.update(.02,5,2*Math.cos(tick*.05),b);
    assert.deepEqual(sample(a),sample(c));
  }
  assert.ok(a.confidence.every(x=>x===0));
  const pair=actors([[-.7,0],[.7,0,0,0,.8]]),f=new SwarmFlock(2,5,box);
  run(f,pair,120,3,0);
  assert.equal(f.confidence[0],0);assert.equal(f.confidence[1],1);
  assert.equal(f.density[0],0);assert.equal(f.alignY[0],0);
  const solo=actors([[0,0]]),alone=new SwarmFlock(1,7);
  for(let tick=0;tick<130;tick++)alone.update(.02,6+tick*.024,0,solo);
  assert.ok(alone.trackX[0]>.85&&alone.trackX[0]<1.6);
}
// Flock response to a neighbour depends on alignment, spacing and momentum.
{
  const s=new SwarmFlock(2,8),b=actors([[0,0],[2,0,0,0,.8]]);
  run(s,b,20,41,12);
  assert.ok(s.alignY[0]>.5&&s.cohereX[0]>.6&&s.avoidX[0]===0);
  const baseline=s.pressure[0];
  b.x[1]=.86;b.vx[1]=-1;
  run(s,b,20,41,12);
  assert.ok(s.pressure[0]>baseline+.25&&s.avoidX[0]<-.65);
  run(s,b,20,3,0);
  assert.equal(s.confidence[1],1);
  b.floorHeight[1]=.3;
  run(s,b,10,3,0);
  assert.equal(s.confidence[1],0);assert.equal(s.density[0],0);
  b.x[1]=-41;b.floorHeight[1]=0;
  run(s,b,1,3,0);
  assert.ok(s.goalX[1]<-34&&s.confidence[1]===0);
  s.adopt(0);
  assert.equal(s.confidence[0],0);
  run(s,b,1,3,0);
  assert.equal(s.confidence[0],1);
}
// Exercise the complete reduced controller behind a wall. Hidden motion
// must not affect a decision through a fallback route or target bearing.
{
  function screened(){
    const flow=new CrowdFlow(64,8,[{x:0,y:0,w:1,d:62}],true,true,true);
    for(let i=0;i<64;i++)flow.adopt(i,-2-1.4*(i%8),-5+1.4*Math.floor(i/8),0,0,.1*i,.5);
    return flow;
  }
  const a=screened(),b=screened();
  for(let k=0;k<240;k++){
    a.step(.02,4,Math.sin(k*.01));
    b.step(.02,8,-3*Math.sin(k*.012));
    assert.deepEqual(a.x,b.x);assert.deepEqual(a.y,b.y);assert.deepEqual(a.yaw,b.yaw);
    assert.deepEqual(a.swarm.goalX,b.swarm.goalX);assert.deepEqual(a.swarm.goalY,b.swarm.goalY);
    assert.equal(Math.max(...a.swarm.flock.confidence),0);
  }
}
// Packing changes the storage layout. Each bucket must still visit the last
// inserted walker first. Reordering a sum or a tie can alter the future chase.
{
  const b=actors(Array.from({length:289},(_,i)=>[(i%17-8)*.75,(Math.floor(i/17)-8)*.75,
    0,i%8*.13,.9-i%11*.12,i%9===0?.2:0]));
  // Include both outer corners of the expanded 148 m district.
  b.x[1]=b.y[1]=-73.99;b.x[2]=b.y[2]=73.99;
  const s=new SwarmFlock(b.x.length,711);
  assert.equal(s.starts.length,54*54+1);
  const check=()=>{
    s.update(1/30,-22,-30,b);
    const count=b.x.length,live=b.floorHeight.filter(h=>h===0).length;
    let visits=0;
    for(let k=0;k<s.starts.length-1;k++){
      let prev=count;
      for(let t=s.starts[k];t<s.starts[k+1];t++){
        const i=s.slots[t];
        assert.ok(i<prev&&i>=0);
        assert.equal(b.floorHeight[i],0);
        assert.equal(s.bins[i],k);
        assert.equal(k,(27+Math.floor(b.y[i]/3))*54+27+Math.floor(b.x[i]/3));
        assert.equal(s.packedX[t],b.x[i]);assert.equal(s.packedY[t],b.y[i]);
        visits++;prev=i;
      }
    }
    assert.equal(visits,live);
  };
  check();
  b.x.reverse();b.y.reverse();b.floorHeight.fill(.2);check();
  b.floorHeight.fill(0);check();
}
// Fixed district placement separates sensory propagation from locomotion.
// Repeat the exact same trajectory after a reset to test startup determinism.
const n=5977,b=new CrowdFlow(n,7,district,true,true,true),s=b.swarm.flock;
assert.ok(s instanceof SwarmFlock);
const runWave=()=>{
  const curve=[];
  for(let k=0;k<=210;k++){
    s.update(.02,Math.cos(k*.015),Math.sin(k*.015),b);
    if([0,25,50,100,150,200].includes(k)){
      const direct=s.seen.reduce((a,v)=>a+v,0);
      curve.push({time:k*.02,direct,aware:s.confidence.reduce((a,v)=>a+(v>.05),0)});
    }
  }
  return curve;
};
const curve=runWave(),before=sample(s);
assert.equal(curve[0].direct,curve[0].aware);
assert.ok(curve[0].direct>300&&curve[0].direct<1000);
assert.ok(curve[2].aware>curve[0].aware+500&&curve[2].aware<.6*n);
assert.ok(curve[5].aware>.85*n&&curve[5].aware<n);
assert.ok(s.bias.filter(v=>v>.5).length>n*.22&&s.bias.filter(v=>v<-.5).length>n*.22);
limits(s,n);
s.reset(7);assert.deepEqual(runWave(),curve);
assert.deepEqual(before,sample(s));
// Side affinity and search headings should be correlated over a few metres
// without making every walker in the district turn in the same direction.
const coherence=(seed)=>{
  const cloud=new CrowdFlow(n,seed,district,true,true,true),f=cloud.swarm.flock;
  run(f,cloud,40,0,0);
  const near={n:0,agree:0,dot:0},far={n:0,agree:0,dot:0};
  for(let i=0;i<240;i++)for(let j=i+1;j<n;j++){
    const dd=(cloud.x[j]-cloud.x[i])**2+(cloud.y[j]-cloud.y[i])**2;
    if(dd>5&&dd<400)continue;
    const pair=dd<=5?near:far;
    pair.n++;
    pair.agree+=Number(Math.sign(f.bias[i])===Math.sign(f.bias[j]));
    pair.dot+=f.searchX[i]*f.searchX[j]+f.searchY[i]*f.searchY[j];
  }
  for(const a of [near,far]){a.agree/=a.n;a.dot/=a.n}
  assert.ok(near.agree>.75&&near.agree>far.agree+.2);
  assert.ok(near.dot>.5&&Math.abs(far.dot)<.2);
  return [near.agree,far.agree,near.dot,far.dot];
};
console.log('Occlusion, finite relay, noisy tracking, local steering, body handoff and repeatability passed.');
console.log('Local and distant side agreement, then heading similarity',coherence(7));
console.log(JSON.stringify(curve));
if(process.argv.includes('--bench')){
  const cohort=Array.from({length:9},(_,i)=>coherence(i+1));
  console.log('Range over seeds 1 to 9',cohort[0].map((_,i)=>[
    Math.min(...cohort.map(row=>row[i])),Math.max(...cohort.map(row=>row[i]))
  ]));
  const times=[];
  for(let i=0;i<1200;i++){
    const t=performance.now();
    s.update(.02,Math.cos(i*.015),Math.sin(i*.015),b);
    if(i>=200)times.push(performance.now()-t);
  }
  times.sort((a,b)=>a-b);
  console.log(JSON.stringify({actors:n,steps:times.length,mean:times.reduce((a,b)=>a+b,0)/times.length,
    p50:times[500],p95:times[950],p99:times[990]}));
}
