// Capture only live player / MuJoCo support inputs, for deterministic Node
// contact-solver profiling. The sustained wide camera had no slot exchanges.
import assert from 'node:assert/strict';
import {serialize} from 'node:v8';
import {gzipSync} from 'node:zlib';
import {readFile,writeFile} from 'node:fs/promises';
import {Horde} from '../src/hordeWorld.ts';
import {resources} from '../training/evaluate.mjs';
import {filmPool} from '../scripts/film-pool.mjs';
const [file,seconds=70,count=6000,seed=7,near=23]=process.argv.slice(2);
assert.ok(file,'provide output.gz');
const json=async path=>JSON.parse(await readFile(new URL('../public/'+path+'.json',import.meta.url)));
const [mj,assets]=await resources(),students=[await json('student'),...await json('specialists')];
const h=new Horde(mj,assets,+seed,undefined,true,+count,true,students,true,false,{autoDefense:true,travel:true,near:+near,treads:true,scheduledTouch:true});
h.reset(+seed);
const ctl=await filmPool(h,true,false),{pool}=ctl,f=pool.flow;
const events=[],step=f.step.bind(f);
const stride=f.stride.slice();
const {createHash}=await import('node:crypto');
const hash=createHash('sha256');
const refs=[f.x,f.y,f.z,f.yaw,f.phase,f.knockdown,f.floorHeight];
f.step=(dt,px,py,near)=>{
  const bodies=near.map(({x,y,radius,ground:g})=>{
    if(!g)return {x,y,radius};
    const {ax,ay,bx,by,r,top}=g;
    return {x,y,radius,ground:{ax,ay,bx,by,r,top,points:g.points.slice()}};
  });
  events.push({dt,px,py,bodies});
  step(dt,px,py,near);
  for(const v of refs)hash.update(v);
  if(events.length%300===0)console.error({at:events.length/30,down:pool.falls.down,total:pool.falls.total,stepping:f.steps.active});
};
try{
  for(let i=0;i<seconds*50;i++){h.tick(null);pool.step()}
  assert.equal(pool.count,0);
  const meta={count:+count,n:f.count,seed:+seed,near:+near,seconds:+seconds,digest:hash.digest('hex')};
  const data=gzipSync(serialize({meta,stride,events}),{level:1});
  console.log(JSON.stringify({...meta,bytes:data.length}));
  await writeFile(file,data);
}finally{ctl.dispose();h.dispose()}
