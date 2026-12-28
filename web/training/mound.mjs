// Gravity-assembled, sleeping bodies. Every obstacle is one of the original
// zombie collision shapes in a pose solved by MuJoCo. No height-field mesh.
import {resources} from './evaluate.mjs';
import {Horde} from '../src/hordeWorld.ts';
import {Pack} from '../src/pack.ts';
import {platformXml} from '../src/platform.ts';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const cache=resources();
const directory=new URL('../../evidence/mound/',import.meta.url);
const rng=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const cap=(x,a,b)=>Math.max(a,Math.min(x,b));
const xyz=(a,n)=>Array.from(a.subarray(n*3,n*3+3));
const coeff=(k,x)=>typeof x==='number'?+x.toFixed(7):x;
const read=async name=>JSON.parse(await readFile(new URL(name+'.json',directory),'utf8'));
const save=(name,data)=>writeFile(new URL(name+'.json',directory),JSON.stringify(data,coeff));
const choose=(assets,ids)=>({...assets,cast:ids.map(i=>assets.cast[i])});
function multiply([a,b,c,d],[w,x,y,z]){
  return [a*w-b*x-c*y-d*z,a*x+b*w+c*z-d*y,a*y-b*z+c*w+d*x,a*z+b*y-c*x+d*w];
}
function rotation(yaw,pitch,roll){
  const [a,b,c]=[yaw,pitch,roll].map(x=>x*Math.PI/360),s=Math.sin,t=Math.cos;
  return multiply(multiply([t(a),0,0,s(a)],[t(b),0,s(b),0]),[t(c),0,0,s(c)]);
}
function solid(g){
  const shape=g.b?('type="capsule" fromto="'+g.a.concat(g.b).join(' ')+'"'):('type="sphere" pos="'+g.a.join(' ')+'"');
  return '<geom name="sleep_'+g.i+'_'+g.name+'" class="world" '+shape+' size="'+g.r+'"/>';
}
function top(geoms,a,b){
  let highest=0;
  for(const g of geoms){
    const end=g.b||g.a;
    if(Math.min(g.a[0],end[0])-g.r>b||Math.max(g.a[0],end[0])+g.r<a)continue;
    highest=Math.max(highest,Math.max(g.a[2],end[2])+g.r);
  }
  return highest;
}
function saveShapes(p,pack,ids){
  const {model:m,data:d,sims,mj}=pack;
  const base=p.ids.length; p.ids.push(...ids);
  const roots=new Map(sims.map((s,i)=>[s.pelvis,base+i]));
  for(let g=0;g<m.ngeom;g++){
    const rig=roots.get(sims[0].bodyRoot[sims[0].geomBody[g]]);
    if(rig===undefined)continue;
    const name=mj.mj_id2name(m,5,g).replace(/_p\d+$/,'');
    const type=m.geom_type[g],r=m.geom_size[3*g],l=m.geom_size[3*g+1];
    const c=xyz(d.geom_xpos,g);
    const end=f=>c.map((v,k)=>v+f*l*d.geom_xmat[9*g+3*k+2]);
    assert.ok(type===2||type===3,'Unknown collision primitive '+name);
    p.geoms.push({i:rig,name,r,a:type===2?c:end(-1),b:type===2?undefined:end(1)});
  }
  const first=sims[0].pelvis;
  for(let id=first;id<m.nbody;id++){
    p.pos.push(...xyz(d.xpos,id));p.rot.push(...d.xquat.subarray(id*4,id*4+4));
  }
}
export async function settle(p,layer,steps=440){
  const [mj,assets]=await cache,ids=layer.map(row=>row[0]);
  const pack=new Pack(mj,assets.spec,ids.map(i=>({xml:assets.cast[i].xml,opts:assets.cast[i].policy.simOptions})),platformXml(p.h)+p.geoms.map(solid).join(''));
  try{
    const {sims,data:d,model:m}=pack;
    pack.reset(2,0,sims.map((_,i)=>({x:-1-i*.5,y:2,yaw:0})),p.h);
    const q=d.qpos;
    for(let i=0;i<layer.length;i++){
      const [id,x,y,z,a,b,c=0]=layer[i],r=sims[i].rootQ;
      q.set([x,y,z,...rotation(a,b,c)],r);
      for(const side of ['l','r']){
        const j=mj.mj_name2id(m,3,side+'_shoulder_x'+sims[i].suffix);
        if(j>=0)q[m.jnt_qposadr[j]]=-.14;
      }
    }
    // Unpowered corpse limbs with joint damping. No spring toward an authored pose.
    m.actuator_gainprm.fill(0,0,(m.nu-2)*10);m.actuator_biasprm.fill(0,0,(m.nu-2)*10);
    for(let k=sims[0].rootV;k<m.nv;k++)m.dof_damping[k]*=2.0;
    mj.mj_forward(m,d);
    const cons=d.contact;let deepest=0,pair;
    for(let k=0;k<d.ncon;k++){
      const c=cons.get(k),i=sims[0].bodyRoot[sims[0].geomBody[c.geom1]],j=sims[0].bodyRoot[sims[0].geomBody[c.geom2]];
      if(i!==j&&c.dist<deepest&&i!==sims[0].playerBody&&j!==sims[0].playerBody){
        deepest=c.dist;pair=[mj.mj_id2name(m,5,c.geom1),mj.mj_id2name(m,5,c.geom2)];
      }
      c.delete();
    }
    cons.delete();
    assert.ok(deepest>=-.0001,'intersecting drop '+deepest+' '+pair);
    let vmax=1;
    for(let k=0;k<steps||vmax>.04&&k<steps+400;k++){
      mj.mj_step(m,d);
      if(k%20===19)vmax=Math.max(...sims.map(s=>Math.hypot(...d.qvel.subarray(s.rootV,s.rootV+3))));
    }
    mj.mj_forward(m,d);
    assert.equal(sims[0].warningCount(),0);
    assert.ok(d.qpos.every(Number.isFinite));
    assert.ok(d.actuator_force.subarray(0,m.nu-2).every(x=>!x));
    saveShapes(p,pack,ids);
    return +vmax.toFixed(4);
  }finally{pack.dispose()}
}
export async function drop(name,o={}){
  const {seed=165,layers=3,base=8,dx=.41,row=2,roll=90,offset=.28,odd=.15,h=2.90,ids=[0,5,2,1,3,6],capper=false}=o;
  const rand=rng(seed),jitter=f=>(rand()-.5)*f;
  const p={h,ids:[],pos:[],rot:[],geoms:[],rest:[]};
  for(let r=0;r<layers;r++){
    const count=base-r*row;
    const layer=Array.from({length:count},(_,j)=>{
      const sign=rand()<.5?1:-1;
      const id=ids[Math.floor(rand()*ids.length)];
      const x=-offset-j*dx-(r%2?odd:0)+jitter(.015);
      const y=sign*(-.16+jitter(.20));
      const z=.59+top(p.geoms,x-.45,x+.45);
      return [id,x,y,z,90*sign+jitter(2),90,roll*(rand()<.5?1:-1)+jitter(5)];
    });
    const v=await settle(p,layer);
    p.rest.push(v);
    console.log(name,r,count,'highest',top(p.geoms,-10,0).toFixed(2),'settled',v);
  }
  if(capper){
    const x=-1.15,z=.51+top(p.geoms,-2.5,0);
    p.rest.push(await settle(p,[[8,x,-.29,z,0,76],[8,x,.29,z,0,76]]));
  }
  p.recipe=o;await save(name,p);return p;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href&&process.argv[2]==='drop')
  await drop(process.argv[3],JSON.parse(process.argv[4]||'{}'));

// Highest actual surface under a vertical ray through x,y. The segment
// through a capsule sweeps spheres. Maximise the upper intersection exactly.
export function heightProbe(p,h) {
  const bins=new Map();
  const key=(i,j)=>i*1024+j;
  for(const {a,b=a,r} of p.geoms){
    const [x,y,z]=a,u=b[0]-x,v=b[1]-y,w=b[2]-z,D=u*u+v*v;
    const row={x,y,z,u,v,w,D,r2:r*r};
    for(let i=Math.floor(3*(Math.min(x,b[0])-r));i<=Math.floor(3*(Math.max(x,b[0])+r));i++)
      for(let j=Math.floor(3*(Math.min(y,b[1])-r));j<=Math.floor(3*(Math.max(y,b[1])+r));j++){
        const k=key(i,j);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(row);
      }
  }
  return (px,py)=>{
    let high=px>=0&&px<=3.6&&Math.abs(py)<2.3?h:0;
    const bucket=bins.get(key(Math.floor(px*3),Math.floor(py*3)));if(!bucket)return high;
    for(const {x,y,z,u,v,w,D,r2} of bucket){
      const a=px-x,b=py-y,t=D>1e-14?(u*a+v*b)/D:0;
      const gap=r2-(a-t*u)**2-(b-t*v)**2;
      if(gap<0)continue;
      const s=D>1e-14?cap(t+w*Math.sqrt(gap/(D*(D+w*w))),0,1):Number(w>0);
      const q=r2-(a-s*u)**2-(b-s*v)**2;
      if(q>=0)high=Math.max(high,z+w*s+Math.sqrt(q));
    }
    return high;
  };
}
function combine(a,b,p){
  const skip=b.rigs[0].root,offset=a.names.length-skip;
  assert.equal(b.names.length-skip,p.pos.length/3);
  const out={...a,names:[...a.names,...b.names.slice(skip).map(x=>x.replace(/_p(\d+)$/,'_sleep$1'))],
    rigs:[...a.rigs,...b.rigs.map((r,i)=>({...r,suffix:'_sleep'+i,root:r.root+offset}))],passiveFrom:1,
    rest:{pos:[...a.rest.pos,...b.rest.pos.slice(3*skip)],rot:[...a.rest.rot,...b.rest.rot.slice(4*skip)]}};
  return out;
}
const saved=new Map();
export async function moundLab({bank='bank1',id=8,h:height=.96,power='raw',bare=false}={}){
  const [mj,assets]=await cache;
  const p=typeof bank==='string'?await read(bank):bank;
  const surface=heightProbe(p,height);
  const pressure=JSON.parse(await readFile(new URL('../public/pressure.json',import.meta.url),'utf8')).weights;
  const h=new Horde(mj,choose(assets,[id]),13,{h:height},false,0,false,undefined,false,false,
    {scheduledTouch:true,pressure,settledBodies:bare?'':p.geoms.map(solid).join('')});
  let binding=h.binding();
  if(!bare){
    if(!saved.has(p.ids.join())){
      const rig=new Horde(mj,choose(assets,p.ids),1,{h:height});
      saved.set(p.ids.join(),rig.binding());rig.dispose();
    }
    binding=combine(binding,saved.get(p.ids.join()),p);
    const base=h.frame.bind(h);
    h.frame=()=>{
      const f=base();
      return {...f,pos:Float32Array.from([...f.pos,...p.pos]),rot:Float32Array.from([...f.rot,...p.rot])};
    };
  }
  const {pack,trial}=h,{model:m,data:d,sims}=pack,s=sims[0],q=d.qpos;
  const deck=mj.mj_name2id(m,5,'deck'),refs=Array.from({length:m.ngeom},(_,j)=>{
    const name=mj.mj_id2name(m,5,j);
    return {sleep:/^sleep_(\d+)_/.exec(name)?.[1],foot:/_foot/.test(name)&&s.bodyRoot[s.geomBody[j]]===s.pelvis};
  });
  const base=h.tick.bind(h);
  let r,opt;
  const reset=(cfg={})=>{
    opt={x:-4.7,y:0,yaw:0,seed:13,playerX:.9,playerY:0,speed:1.10,policy:power,ground:true,...cfg};
    h.reset(opt.seed);
    pack.reset(opt.playerX,opt.playerY,[{x:opt.x,y:opt.y,yaw:opt.yaw}],height);
    h.traits[0].apply(s);h.sense();opt.scramble?.reset?.();
    r=h.report={maxX:opt.x,maxUpX:opt.x,ground:0,maxLift:0,bestZ:0,loaded:[],first:[],deckSteps:0,deckMax:0,fall:0,peak:0,contacts:0,initial:0};
    const cons=d.contact;
    for(let i=0;i<d.ncon;i++){const c=cons.get(i);
      if(refs[c.geom1].sleep||refs[c.geom2].sleep)r.initial=Math.min(r.initial,c.dist);c.delete();}
    cons.delete();
    return h;
  };
  h.tick=()=>{
    const t=h.traits[0],cmd=Math.min(t.ranges.speed[1],t.values.speed*opt.speed);
    const obs=s.observe(cmd);
    let act=h.engines[0].act(obs);
    if(opt.policy==='pressure')act=h.footing.modulate(0,act);
    if(opt.scramble)act=opt.scramble.modulate(s,act,surface)??act;
    s.setAction(s.stir(act,h.random));
    let effort=0;
    for(let k=0;k<h.spec.substeps;k++){
      pack.step(0,0,h.spec.player.walk_force_cap);trial.watchTouch(h.f6);
      for(let j=0;j<s.nAct;j++)effort+=Math.max(0,d.actuator_force[j]*d.actuator_velocity[j]);
    }
    r.peak=Math.max(r.peak,effort/(4*s.totalMass));
    h.ticks++;h.sense();h.contactsNow();
    const cons=d.contact,feet=[];
    let weight=0,wz=0,box=0;
    for(let k=0;k<d.ncon;k++){
      const c=cons.get(k);
      try{
        if(c.dist>0)continue;
        const sign=refs[c.geom1].foot?-1:refs[c.geom2].foot?1:0;
        if(!sign)continue;
        const other=sign>0?c.geom1:c.geom2,where=refs[other];
        if(s.geomBody[other]!==0)continue;
        mj.mj_contactForce(m,d,k,h.f6);
        const f=h.f6.GetView(),R=c.frame;
        const up=sign*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/(9.81*s.totalMass);
        if(up<=0)continue;
        const z=c.pos[2];weight+=up;wz+=up*z;
        if(c.pos[0]>.005&&other===deck&&z>height-.018)box+=up;
        if(where.sleep!==undefined&&up>.10)feet.push([+where.sleep,z,up]);
      }finally{c.delete()}
    }
    cons.delete();
    if(opt.ground&&weight>.1)r.ground+=.55*(wz/weight-r.ground);
    if(opt.ground)s.groundZ=r.ground;
    const ok=s.posture().up,x=q[s.rootQ],lift=q[s.rootQ+2]-s.restPelvis;
    if(!ok&&!r.fall)r.fall=h.time;
    r.maxX=Math.max(r.maxX,x);
    if(ok){
      r.maxUpX=Math.max(r.maxUpX,x);
      if(box>.1){r.deckSteps++;r.deckMax=Math.max(x,r.deckMax);r.deckAt??=h.time}
      for(const [i,z] of feet){
        if(!r.loaded.includes(i)){r.loaded.push(i);r.first.push([h.time,i,x,z])}
        r.maxLift=Math.max(r.maxLift,lift);r.bestZ=Math.max(r.bestZ,z);
      }
    }
    if(process.env.MOUND_TRACE&&h.ticks%5===0)console.error(JSON.stringify([h.time,x,q[s.rootQ+1],lift,r.ground,ok,box,feet],coeff));
  };
  function run(cfg={},seconds=9){
    reset(cfg);
    for(let i=0;i<Math.round(50*seconds);i++){
      h.tick();
      if(cfg.quick&&((r.fall&&h.time-r.fall>.6&&r.maxUpX<-.9)||(r.deckSteps>=16&&trial.strike)))break;
    }
    assert.equal(s.warningCount(),0);assert.ok(d.qpos.every(Number.isFinite));
    return {...r,hit:trial.strike?.t,part:trial.strike?.part,at:Array.from(q.slice(s.rootQ,s.rootQ+3))};
  }
  return {h,binding,reset,run,probe:surface};
}
export async function moundScene(o){
  const {binding,reset}=await moundLab(o);return {binding,world:reset(o)};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href&&process.argv[2]==='run'){
  const o=JSON.parse(process.argv[3]||'{}'),a=await moundLab(o);
  console.log(JSON.stringify(a.run(o,o.seconds),coeff));a.h.dispose();
}
