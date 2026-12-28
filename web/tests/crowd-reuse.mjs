// Optional CPU experiment, isolated from the game. Run from web/ with
// node tests/crowd-reuse.mjs 1000,6000 900 2051,3204,4417
// Compare both controllers every tick on the same moving player and actors.
// The reference keeps the fast wall/owner broadphase enabled. Install a
// separate uncached solver so the neighbour cache is the only difference.
// Add "contacts" at the end to compare the original full rebuilds with
// the current solver, both with predictor caching enabled.
import assert from 'node:assert/strict';
import {compareState} from './contact-state.mjs';
import {readFileSync} from 'node:fs';
import {cpus} from 'node:os';
import {district} from '../src/district.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {CrowdConstraints} from '../src/crowdContacts.ts';
const compareContacts=process.argv.includes('contacts');
const FirstFlow=compareContacts?(await import('../../evidence/crush/prior-speed/crowdFlow.ts')).CrowdFlow:CrowdFlow;

function setup(count,seed){
  const pair=[new FirstFlow(count,seed,district,true,true),new CrowdFlow(count,seed,district,true,true)];
  if(!compareContacts)pair[0].constraints=new CrowdConstraints(count,district);
  const [a,b]=pair,fa=new Knockdowns(a),fb=new Knockdowns(b);
  return {pair,fa,fb,check:compareState(a,b,fa,fb)};
}

// Exercise both conservative fallbacks, transitions in the near contacts,
// and resets without including these artificial starts in the timings.
function checkEdges(){
  const {pair,check,fa,fb}=setup(52,7);
  const ground={ax:0,ay:-.7,bx:0,by:.7,r:.22,top:.35};
  const near=[{x:0,y:0,radius:.4,ground}];
  for(let k=0;k<150;k++){
    near[0].ground=k<70?ground:undefined;
    for(const f of pair){
      if(k===0||k===70)f.adopt(2,-.85,0,1,0,0,.25);
      if(k===40)f.adopt(7,1.499,0,2,0,0,.6);
      if(k===80)f.adopt(1,2.35,-.21,-1,0,2,.1);
      if(k===90){f.reset(32);(f===pair[0]?fa:fb).reset()}
      f.step(1/30,3*Math.cos(.05*k),.1,near);
    }
    check(k);
  }
}

const file=ext=>readFileSync(new URL('../../evidence/travel/actors-holdout.'+ext,import.meta.url));
const meta=JSON.parse(file('json')),bytes=file('f32');
const track=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
const counts=(process.argv[2]??'1000,6000').split(',').map(Number);
const ticks=Number(process.argv[3]??meta.ticks),warmup=Math.min(90,Math.floor(ticks*.25));
const seeds=process.argv[4]?.split(',').map(Number)??meta.seeds;
const machine=cpus()[0].model;
function summary(rows){
  rows.sort((a,b)=>a-b);
  const round=x=>+x.toFixed(3),q=p=>round(rows[Math.floor(rows.length*p)]);
  return {mean:round(rows.reduce((a,b)=>a+b,0)/rows.length),median:q(.5),p95:q(.95)};
}
checkEdges();
for(const seed of seeds)for(const count of counts) {
  const offset=meta.seeds.indexOf(seed)*meta.ticks;
  assert.ok(offset>=0&&ticks>0&&ticks<=meta.ticks);
  const near=meta.radii.map(radius=>({radius,x:0,y:0}));
  const {pair,check}=setup(count-near.length,seed);
  const stats=[[],[]],late=[[],[]];
  for(let tick=0;tick<ticks;tick++){
    const j=(offset+tick)*meta.dim;
    for(let u=0;u<near.length;u++){near[u].x=track[j+2+u*2];near[u].y=track[j+3+u*2]}
    // Alternate execution order. Exclude the byte checks and input copies.
    for(let order=0;order<2;order++){
      const id=(tick+order)&1,f=pair[id];
      const start=performance.now();
      f.step(1/meta.hz,track[j],track[j+1],near);
      const elapsed=performance.now()-start;
      if(tick>=warmup)stats[id].push(elapsed);
      if(tick>=ticks*.7)late[id].push(elapsed);
    }
    check(tick);
  }
  const c=pair[1].constraints.cache;
  const bytes=c.bin.byteLength+c.radius.byteLength+c.rows.byteLength+c.offsets.byteLength+c.dirty.byteLength;
  const result=i=>({full:summary(stats[i]),late:summary(late[i])});
  console.log(JSON.stringify({machine,node:process.version,seed,count,ticks,warmup,identical:true,
    ...(compareContacts?{global:result(0),focused:result(1)}:{uncached:result(0),cached:result(1)}),
    cacheBytes:bytes,reused:c.reused,rescanned:c.rescanned}));
}

