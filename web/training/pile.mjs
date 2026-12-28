// Single trained agent, inert but fully simulated articulated bodies, one solid box.
// No keyframes, trajectory targets, lift forces, fixed bodies or invisible floor.
import {resources} from './evaluate.mjs';
import {Horde} from '../src/hordeWorld.ts';
import {readFile} from 'node:fs/promises';
import {Footing} from '../src/footing.ts';
import {AssistPolicy} from '../src/assistPolicy.ts';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const round=(k,v)=>typeof v==='number'?+v.toFixed(5):v;
let res;
async function init(){
 const [[mj,assets],pressure,brace]=await Promise.all([resources(),...['pressure','brace'].map(s=>readFile(new URL('../public/'+s+'.json',import.meta.url),'utf8').then(JSON.parse))]);
 return {mj,assets,pressure,brace};
}
const rad=Math.PI/180;
// Entries give rig, root x/y, initial z, yaw, pitch and optional axial roll
// in degrees before settling.
// Bodies start above the ground before settling. Adjacent hands on the
// 'low' pair brush by 2.3 mm during staging. Run-time joints are all free.
export const layouts={
 empty:[],
 mid:[[2,-.48,-.16,.35,90,90],[5,-.51,.12,.88,-90,90],[8,-1.04,-.23,1.23,0,73],[8,-1.04,.23,1.62,0,73]],
 back:[[9,-.56,-.3,.39,90,90],[8,-.99,-.23,.83,0,74],[8,-.99,.23,1.22,0,74]],
 march:[[2,-.48,-.16,.35,90,90],[8,-1.03,-.23,.80,0,75],[8,-1.03,.23,1.19,0,75],[8,-.84,.02,1.58,0,74]],
 flank:[[0,-.56,-.22,.45,88,90],[8,-1.02,-.26,.93,2,74],[8,-1.02,.26,1.32,-2,74],[2,-.78,.02,1.8,0,71]],
 up:[[2,-.48,-.16,.35,90,90],[8,-.71,-.23,.86,0,74],[8,-.69,.23,1.24,0,74]],
 bench:[[9,-.55,-.15,.46,90,90],[2,-1.30,.16,.34,-90,90],[5,-1.19,-.28,.78,0,69],[0,-1.17,.27,1.21,0,71]],
 long:[[9,-.55,-.18,.46,90,90],[2,-1.30,.15,.33,-90,90],[8,-.99,-.23,.96,0,69],[8,-.99,.23,1.35,0,69]],
 low:[[2,-.48,-.16,.35,90,90],[8,-1.03,-.23,.80,0,75],[8,-1.03,.23,.8,0,75]],
 bridge:[[10,-.72,-.14,.62,90,90],[2,-1.57,.18,.38,-90,90],[8,-1.18,-.22,1.16,0,65],[8,-1.18,.22,1.54,0,65]],
};
function prone(q,r,[,x,y,z,yaw,pitch,roll=0]){
 const u=yaw*rad/2,v=pitch*rad/2,c=Math.cos(u),s=Math.sin(u),a=Math.sin(v),b=Math.cos(v);
 if(!roll)q.set([x,y,z,c*b,-s*a,c*a,s*b],r);
 else{
   const f=Math.cos(roll*rad/2),g=Math.sin(roll*rad/2);
   q.set([x,y,z,c*b*f-s*b*g,-s*a*f+c*a*g,c*a*f+s*a*g,s*b*f+c*b*g],r);
 }
}
function neutral(h){
 const {sims,model}=h.pack;
 for(const s of sims.slice(1)){
   s.setStrengths([0,0,0,0,0],0);
   for(let i=s.firstMotor;i<s.firstMotor+s.nAct;i++){
     const g=model.actuator_gainprm.length/model.nu,b=model.actuator_biasprm.length/model.nu;
     model.actuator_gainprm.fill(0,i*g,(i+1)*g);model.actuator_biasprm.fill(0,i*b,(i+1)*b);
   }
 }
}
function overlap(h){
 const {data,model,mj,sims:[s]}=h.pack;let worst=0,against;
 const cs=data.contact;
 for(let k=0;k<data.ncon;k++){
   const c=cs.get(k),a=c.geom1,b=c.geom2;
   if(s.bodyRoot[s.geomBody[a]]!==s.bodyRoot[s.geomBody[b]]&&c.dist<worst){
     worst=c.dist;against=[a,b].map(id=>mj.mj_id2name(model,5,id));
   }
   c.delete();
 }
 cs.delete();return {worst,against};
}
export async function pileLab({layout='bench',height=.52,active=6,settle=1.6,friction=1,damp=1,playerX=1.6}={}){
 const passive=Array.isArray(layout)?layout:layouts[layout];
 assert.ok(Array.isArray(passive),'Expected a named layout or an array of poses');
 assert.ok(height>0&&settle>0&&damp>0&&friction>0,'Invalid pile parameters');
 const {mj,assets,pressure,brace}=await(res??=init());
 const h=new Horde(mj,{...assets,cast:[active,...passive.map(z=>z[0])].map(i=>assets.cast[i])},0,{h:height});
 const binding=h.binding(),{pack,trial}=h,{sims,data,model}=pack,s=sims[0];
 const pressureBrain=new AssistPolicy(pack,pressure.weights,h.f6),base=new Footing(pack);
 const deck=mj.mj_name2id(model,5,'deck');
 for(let i=1;i<sims.length;i++){
   const z=sims[i];
   for(let k=0;k<z.nAct;k++)model.dof_damping[z.jv[k]]*=damp;
   for(let g=0;g<model.ngeom;g++)if(s.bodyRoot[s.geomBody[g]]===z.pelvis)model.geom_friction[3*g]*=friction;
 }
 const spawn=(x,y,yaw)=>[{x,y,yaw},...passive.map((_,i)=>({x:-6,y:2+i,yaw:0,z:1}))];
 h.reset(1);pack.reset(playerX,0,spawn(-8,0,0),height);neutral(h);
 const q=data.qpos,v=data.qvel;
 passive.forEach((body,i)=>prone(q,sims[i+1].rootQ,body));
 mj.mj_forward(model,data);
 const initial=overlap(h);if(initial.worst<-.004){h.dispose();throw Error('Initial overlaps '+JSON.stringify(initial))}
 // Build a settled fixture, with the unused remote actor also free. The
 // live test begins from reset with the actor on open ground and only the
 // pile's physical state copied. No live-run edits to qpos or qvel.
 for(let k=0;k<Math.round(settle*200);k++)pack.step(0,0,h.spec.player.walk_force_cap);
 const first=sims[1],rest=q.slice(first?.rootQ??q.length),velocity=v.slice(first?.rootV??v.length);
 assert.equal(s.warningCount(),0);
 let a,brain,desc,record;
 const reset=(cfg={})=>{
    const {seed=0,x=-3,y=0,yaw=0,policy='raw',speed=1,ground=true,playerY=0,groundAlpha=.55}=cfg;
    assert.ok(groundAlpha>=0&&groundAlpha<=1);
    h.reset(seed);pack.reset(playerX,playerY,spawn(x,y,yaw),height);neutral(h);
    if(first){q.set(rest,first.rootQ);v.set(velocity,first.rootV)}
    h.traits[0].apply(s);mj.mj_forward(model,data);h.sense();
    assert.ok(Math.abs(q[s.rootQ+2]-s.restPelvis)<.025||s.crawler);
    brain=policy==='pressure'||policy==='brace'?pressureBrain:policy==='footing'?base:undefined;
    if(brain===pressureBrain)brain.reset(policy==='brace'?brace.weights:pressure.weights);else brain?.reset();
    a={seed,x,y,yaw,policy,speed,ground,playerY,groundAlpha};
    desc={height,layout,active,playerX,settle,damp,friction,...a};
    record=h.report={maxX:x,maxUpX:x,maxLift:0,bestZ:0,loaded:[],deckSteps:0,deckMax:0,fall:0,low:0,ground:0,peak:0,passiveMax:0};
    return h;
 };
 h.tick=()=>{
   const t=h.traits[0].values,ob=s.observe(Math.min(h.traits[0].ranges.speed[1],t.speed*a.speed));
   let action=h.engines[0].act(ob);
   if(brain)action=brain.modulate(0,action);
   s.setAction(s.stir(action,h.random));
   let effort=0;
   for(let k=0;k<h.spec.substeps;k++){
      pack.step(0,0,h.spec.player.walk_force_cap);
      trial.watchTouch(h.f6);
      const torque=data.actuator_force,speed=data.actuator_velocity;
      for(let j=0;j<s.nAct;j++)effort+=Math.max(0,torque[j]*speed[j]);
      for(let j=s.nAct;j<model.nu-2;j++)record.passiveMax=Math.max(record.passiveMax,Math.abs(torque[j]));
   }
   record.peak=Math.max(record.peak,effort/(h.spec.substeps*s.totalMass));
   h.ticks++;h.sense();h.contactsNow();
   const root=s.rootQ,px=q[root],z=q[root+2],cons=data.contact,ons=[],gear=[];
   let support=0,sum=0,isDeck=0;
   for(let k=0;k<data.ncon;k++){
      const c=cons.get(k);
      try{
        if(c.dist>0)continue;
        let b1=s.geomBody[c.geom1],b2=s.geomBody[c.geom2],sign=1,other=c.geom1;
        if(s.bodyRoot[b1]===s.pelvis){[b1,b2]=[b2,b1];sign=-1;other=c.geom2}
        if(s.bodyRoot[b2]!==s.pelvis||s.bodyRoot[b1]===s.pelvis||b1===s.playerBody)continue;
        const part=h.joints[b2],on=h.rootIndex[s.bodyRoot[b1]];
        if(!s.crawler&&!part.includes('foot'))continue;
        mj.mj_contactForce(model,data,k,h.f6);const f=h.f6.GetView(),R=c.frame;
        const up=sign*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/(9.81*s.totalMass);
        if(up<=.04||Math.abs(R[2])<.32)continue;
        const alt=c.pos[2];
        support+=up;sum+=up*alt;
        if(other===deck&&alt>height-.02)isDeck+=up;
        if(on>0&&up>.1&&alt>.07){ons.push(on);gear.push([on,alt,up]);}
      }finally{c.delete()}
   }
   cons.delete();
   if(a.ground){
     if(support>.1)record.ground+=a.groundAlpha*(sum/support-record.ground);
     s.groundZ=record.ground;
   }
   const {up,low}=s.posture();
   if(!up&&!record.fall)record.fall=h.time;
   if(low&&!record.low)record.low=h.time;
   record.maxX=Math.max(record.maxX,px);if(up)record.maxUpX=Math.max(record.maxUpX,px);
   if(up&&isDeck>.1){record.deckSteps++;record.deckMax=Math.max(record.deckMax,px)}
   if(up&&ons.length){
     for(const on of ons)if(!record.loaded.includes(on))record.loaded.push(on);
     record.bestZ=Math.max(record.bestZ,...gear.map(g=>g[1]));
     record.maxLift=Math.max(record.maxLift,z-s.restPelvis);
   }
   if(process.env.PILE_TRACE&&h.ticks%5===0)console.error(JSON.stringify([h.time,px,q[root+1],z,s.groundZ,up,isDeck,gear],round));
 };
 return {h,binding,reset,run(cfg={},seconds=8,screen=false){
   reset(cfg);for(let k=0;k<Math.round(seconds*50);k++){
     h.tick();
     if(screen&&record.low&&!record.deckSteps)break;
   }
   assert.equal(s.warningCount(),0);
   assert.equal(record.passiveMax,0);
   return {desc,...record,hit:trial.strike?.t,at:q.slice(s.rootQ,s.rootQ+3).join(','),elapsed:h.time};
 },initial,rest};
}
async function defaultScene(){
 return JSON.parse(await readFile(new URL('../../evidence/pile/low-46.json',import.meta.url),'utf8'));
}
export async function pileScene(options){
 options??=await defaultScene();
 const {binding,reset}=await pileLab(options);return {binding,world:reset(options)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const opts=process.argv[2]?JSON.parse(process.argv[2]):await defaultScene();
 const {run,h}=await pileLab(opts);
 try{console.log(JSON.stringify(run(opts,opts.seconds)))}finally{h.dispose()}
}
