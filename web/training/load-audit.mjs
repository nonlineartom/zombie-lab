// Audit a candidate from reset with every 5 ms solver sample. The logger
// reads the completed contact constraints. It supplies no forces or actions.
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {resources,makeTrial} from './evaluate.mjs';
const [path='public/platform.json',seed='22133',who='8',length='11']=process.argv.slice(2);
const ck=path==='-'?{}:JSON.parse(await readFile(path,'utf8'));
const i=Number(who),[mj,assets]=await resources();
const h=await makeTrial(mj,assets,-1,undefined,!!ck.dense);
const {pack}=h,{model,data,sims}=pack,s=sims[i];
const buffer=new mj.DoubleBuffer(6),orig=pack.step.bind(pack);
const subs=sims.map(a=>a.pelvis);
const root=g=>subs.indexOf(s.bodyRoot[s.geomBody[g]]);
const body=g=>mj.mj_id2name(model,1,s.geomBody[g]);
const name=g=>mj.mj_id2name(model,5,g);
const rest=model.qpos0[s.rootQ+2],dt=model.opt.timestep;
let max=0,impulse=0,seconds=0,maxForce=0;
const rows=[],support=[],touch=[];
h.reset(+seed,false,ck.weights??[]);
const initial=data.contact;
for(let n=0;n<data.ncon;n++){
  const c=initial.get(n),a=root(c.geom1),b=root(c.geom2);
  if(a>=0&&b>=0&&a!==b)assert.ok(c.dist>=-.0001,'Intersecting spawn');
  c.delete();
}
initial.delete();
pack.step=(vx,vy,cap)=>{
  orig(vx,vy,cap);
  const time=+data.time.toFixed(5),rise=data.qpos[s.rootQ+2]-rest;
  const contacts=data.contact;
  const row={time,rise,vz:data.qvel[s.rootV+2],contacts:[]};
  max=Math.max(rise,max);
  let force=0;
  for(let k=0;k<data.ncon;k++){
    const c=contacts.get(k);
    try{
      const a=root(c.geom1),b=root(c.geom2);
      if(c.dist>0||a===b||a!==i&&b!==i)continue;
      const dir=b===i?1:-1,g=dir===1?c.geom2:c.geom1,o=dir===1?c.geom1:c.geom2;
      mj.mj_contactForce(model,data,k,buffer);
      const f=buffer.GetView(),m=c.frame;
      const fz=dir*(f[0]*m[2]+f[1]*m[5]+f[2]*m[8]);
      const entry={time,part:body(g),against:body(o),other:root(o),surface:name(o),xyz:[...c.pos],distance:c.dist,normal:f[0],up:fz,rise};
      row.contacts.push(entry);
      if(root(o)>=0&&fz>0&&/foot|shin|thigh|pelvis/.test(body(g))&&/head|pelvis|chest|upper_arm|thigh|shin/.test(body(o))&&entry.xyz[2]>.12){
        support.push(entry);force+=fz;
      }
      if(s.geomBody[o]===s.playerBody&&f[0]>.001){
        assert.ok(data.xpos[s.playerBody*3+2]>h.trial.h-.03);
        assert.ok(data.xpos[s.playerBody*3]>0);
        touch.push(entry);
      }
    }finally{c.delete()}
  }
  contacts.delete();
  if(force>0){seconds+=dt;impulse+=force*dt;maxForce=Math.max(force,maxForce)}
  rows.push(row);
};
try{
  for(let j=0;j<+length*50;j++)h.tick();
  assert.equal(s.warningCount(),0);
  assert.ok(data.qpos.every(Number.isFinite)&&data.qvel.every(Number.isFinite));
  assert.ok(!data.xfrc_applied.some(v=>v)&&!data.qfrc_applied.some(v=>v));
  const hit=touch[0],last=support.filter(r=>r.time<hit?.time&&r.up>s.totalMass*.10*9.81).at(-1);
  const recent=support.filter(r=>r.time<hit?.time&&r.time>hit.time-.45);
  const start=recent[0]?.time;
  const result={seed:+seed,model:path,body:h.cast[i].id,mass:s.totalMass,peakLift:max,dt,
    contacts:touch.length,first:hit,last:touch.at(-1),maxNormal:Math.max(0,...touch.map(c=>c.normal)),
    impulseOnPlayer:touch.reduce((v,c)=>v+c.normal*dt,0),
    support:{first:recent[0],last,seconds,impulse,maxForce,recentSeconds:new Set(recent.map(r=>r.time)).size*dt,
      recentImpulse:recent.reduce((n,r)=>n+r.up*dt,0),gap:last?hit.time-last.time:null},
    flight:last?rows.filter(r=>r.time>=last.time&&r.time<=hit.time).flatMap(r=>r.contacts.filter(c=>c.up>1).map(c=>c.surface)).filter((s,i,a)=>a.indexOf(s)===i):[],
    warnings:s.warningCount(),forceOverrides:0,trial:h.trial.stats()};
  const format=(key,v)=>typeof v==='number'?+v.toFixed(6):v;
  console.log(JSON.stringify(result,format,2));
  if(process.env.TRACE)for(const row of rows)if(row.time>=(start??0)-.3&&row.time<=(hit?.time??+length)+.5)console.error(JSON.stringify(row,format));
}finally{buffer.delete();h.dispose()}
