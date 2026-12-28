// Run from web/ with node tests/crowdFlow.mjs [100,500,1000,3000,6000] [seconds].
// Times only movement on the calling thread, including spatial hash, contacts,
// occasional route searches and OS stalls. Excludes rendering and near physics.
import assert from 'node:assert/strict';
import {cpus} from 'node:os';
import {CrowdFlow} from '../src/crowdFlow.ts';

const dt=1/30, counts=(process.argv[2]||'100,500,1000,3000,6000').split(',').map(Number);
const ticks=Math.round(Number(process.argv[3]||18)/dt);
const blocks=[
  {x:-14,y:5,w:3,d:12}, {x:14,y:-5,w:2,d:13}, {x:4,y:14,w:12,d:2},
  {x:-5,y:-14,w:12,d:2}, {x:-28,y:11,w:5,d:5}, {x:21,y:-22,w:5,d:6},
];

// Force a genuine detour and then move the goal back across the same wall.
const single=new CrowdFlow(1,7,[{x:0,y:0,w:1,d:8}]);
single.x[0]=-5; single.y[0]=0;
for(const goal of [5,-5]) {
  let detour=false;
  for(let k=0;k<1200;k++){
    single.step(dt,goal,0);
    if(Math.abs(single.x[0])<.74) {
      assert.ok(Math.abs(single.y[0])>=4.249); detour=true;
    }
  }
  assert.ok(detour && Math.hypot(single.x[0]-goal,single.y[0])<.6);
}

const group=new CrowdFlow(50,742,blocks);
function replay(){
  group.reset(742);
  for(let i=0;i<120;i++)group.step(dt,0,0);
  return group.x.slice();
}
assert.deepEqual(replay(),replay());
console.log('Bidirectional wall detour and deterministic restart passed.');
console.log(cpus()[0].model,process.version,'30 Hz, 11 near proxies, 6 obstacles, '+ticks+' measured ticks after warm-up');

function check(c){
  let max=0, mean=0;
  for(let i=0;i<c.count;i++){
    assert.ok(Number.isFinite(c.yaw[i]) && c.phase[i]>=0 && c.phase[i]<1);
    const x=c.x[i], y=c.y[i], r=c.radius[i];
    assert.ok(Math.abs(x)+r<50.001 && Math.abs(y)+r<50.001);
    for(const b of blocks)assert.ok(Math.abs(x-b.x)>=b.w/2+r-.001 || Math.abs(y-b.y)>=b.d/2+r-.001);
    mean+=Math.hypot(x,y);
    for(let j=0;j<i;j++){
      const dx=x-c.x[j],dy=y-c.y[j];
      if(Math.abs(dx)<1 && Math.abs(dy)<1)max=Math.max(max,r+c.radius[j]-Math.sqrt(dx*dx+dy*dy));
    }
  }
  return {max,mean:mean/c.count};
}

for(const count of counts){
  const c=new CrowdFlow(count,42,blocks);
  const near=Array.from({length:11},(_,i)=>({x:1.9*Math.cos(i*2*Math.PI/11),y:1.9*Math.sin(i*2*Math.PI/11),radius:i===10 ? .46 : .28}));
  const start=check(c);
  assert.equal(start.max,0);
  assert.ok(c.x.every((x,i)=>Math.hypot(x,c.y[i])>7.499));
  const times=[];
  for(let k=-60;k<ticks;k++){
    const px=Math.sin(k*dt*.6)*2.6,py=Math.cos(k*dt*.4)*2.3;
    const t=performance.now();
    c.step(dt,px,py,near);
    const run=performance.now()-t;
    if(k>=0)times.push(run);
  }
  const end=check(c);
  assert.ok(end.mean<start.mean);
  times.sort((a,b)=>a-b);
  const q=f=>+times[Math.ceil(f*ticks)-1].toFixed(3);
  console.log({count,meanMs:+(times.reduce((a,b)=>a+b,0)/ticks).toFixed(3),p50:q(.5),p95:q(.95),max:q(1),
    radialGain:+(start.mean-end.mean).toFixed(2),maxDiskOverlapCm:+(end.max*100).toFixed(2)});
}
