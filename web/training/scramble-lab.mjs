import {fork} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {Scramble,scrambleSize} from './scramble.mjs';
export const rand=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
export const root=new URL('../../evidence/scramble/',import.meta.url);
export const read=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));

export function pool(n=2){
  if(n>2||n<1)throw Error('Use one or two workers');
  const kids=Array.from({length:n},()=>fork(new URL(import.meta.url),[],{serialization:'advanced'}));
  return {
    async run(rows){
      const results=await Promise.all(kids.map((worker,i)=>new Promise((resolve,reject)=>{
        const fail=(code,signal)=>reject(Error('Worker ended '+code+' '+signal));
        worker.once('exit',fail);
        worker.once('message',r=>{worker.off('exit',fail);resolve(r)});
        worker.send(rows.filter((_,k)=>k%n===i));
      })));
      return rows.map((_,i)=>results[i%n][Math.floor(i/n)]);
    },
    close:()=>Promise.all(kids.filter(k=>k.connected).map(k=>new Promise(done=>{k.once('exit',done);k.send(null)})))
  };
}
export async function lab(options={}){
  const moundLab=options.layout?(await import('./scramble-live.mjs')).liveLab:(await import('./mound.mjs')).moundLab;
  const world=await moundLab(options),{h}=world;
  const {sims:[s],data:d,mj,model:m}=h.pack;
  const scramble=new Scramble(new Array(scrambleSize).fill(0));
  const ids=Array.from({length:m.ngeom},(_,k)=>{
    const name=mj.mj_id2name(m,5,k);
    const actor=h.rootIndex[s.bodyRoot[s.geomBody[k]]];
    return name==='deck'?-2:actor>0?actor:name?.startsWith('sleep_')?Number(name.split('_')[1]):-1;
  });
  const foot=s.geomBody.map(id=>s.bodyRoot[id]===s.pelvis&&mj.mj_id2name(m,1,id)?.includes('foot')?1:0);
  function run({weights,cfg={},seconds=5,quick=false,trace=false}){
    if(weights)scramble.reset(weights);
    world.reset({...cfg,...(weights?{scramble,policy:cfg.policy??'scramble'}:{})});
    let furthest=-20,highZ=0,alt=0,footAlt=0,alive=0,deck=0,rise=-20,sampled=0,stand=0,steps=0,peak=0,posture=1;
    const seen=new Set(),contacts=[],r=s.rootQ,base=s.restPelvis;
    const q=d.qpos;
    let worst=0;
    const cs=d.contact;
    for(let k=0;k<d.ncon;k++){
      const c=cs.get(k);
      if((s.bodyRoot[s.geomBody[c.geom1]]===s.pelvis)!==(s.bodyRoot[s.geomBody[c.geom2]]===s.pelvis))
        worst=Math.min(worst,c.dist);
      c.delete();
    }
    cs.delete();
    if(worst<-.004)throw Error('Invalid starting overlap '+worst+' '+JSON.stringify(cfg));
    for(let step=0;step<Math.round(seconds*50);step++){
      h.tick();
      const x=q[r],z=q[r+2],up=s.posture().up,rz=s.pelvisR()[8];
      const lean=Math.max(0,Math.min(1,(rz-.34)*1.75))*Math.max(0,Math.min(1,(z-s.groundZ)/base));
      const body=d.contact,load=[];
      let supported=0,top=0,surface=0,weight=0,onDeck=0;
      for(let k=0;k<d.ncon;k++){
        const c=body.get(k);
        try{
          if(c.dist>0||Math.abs(c.frame[2])<.32)continue;
          const sign=foot[c.geom2]?1:foot[c.geom1]?-1:0;
          if(!sign)continue;
          const on=ids[sign===1?c.geom1:c.geom2];
          if(on===-1)continue;
          mj.mj_contactForce(m,d,k,h.f6);
          const v=h.f6.GetView(),R=c.frame;
          const force=sign*(R[2]*v[0]+R[5]*v[1]+R[8]*v[2])/(9.81*s.totalMass);
          const height=c.pos[2];
          if(force<=.05||height<.045)continue;
          if(on===-2){if(height>(options.height??options.h??.96)-.02)onDeck+=force;continue}
          supported+=force;top=Math.max(top,height);surface+=height*force;weight+=force;
          if(force>.09)load.push(on);
        }finally{c.delete()}
      }
      body.delete();
      posture=Math.min(posture,lean);
      if(up){
        alive++;
        furthest=Math.max(furthest,x);
        if(supported>.14){
          for(const on of load)seen.add(on);
          steps++;
          const level=surface/weight;
          rise=Math.max(rise,x+Math.min(.3,level)*.7+lean*.11);
          footAlt=Math.max(footAlt,top);
          alt=Math.max(alt,level);
          highZ=Math.max(highZ,z-base);
        }
        if(onDeck>.15&&x>-.17)deck++;
      }
      sampled++;
      stand+=lean;
      peak=Math.max(peak,h.report?.peak??0);
      if(trace&&(step%5===4||onDeck>.15&&deck===1))contacts.push([step+1,x,q[r+1],z,s.groundZ,+up,top,supported,onDeck,load]);
      if(quick&&step>25&&(z<.60*base||rz<.09))break;
    }
    if(s.warningCount()||!Number.isFinite(q[r]))throw Error('Unstable simulation');
    if(d.qfrc_applied.some(v=>v!==0)||d.xfrc_applied.some(v=>v!==0))throw Error('Injected forces');
    return {furthest,highZ,alt,footAlt,steps,seen:[...seen],deck,alive,stand:stand/sampled,posture,peak,rise,sampled,
      end:q[r],endY:q[r+1],endZ:q[r+2],upright:s.posture().up,hit:h.trial?.strike?.t,part:h.trial?.strike?.part,fall:h.report?.fall,worst,...(trace?{contacts}:{})};
  }
  return {run,close:()=>h.dispose()};
}
if(process.send&&process.argv[1]?.endsWith('scramble-lab.mjs')){
  const worlds=new Map();
  process.on('message',async jobs=>{
    if(!jobs){for(const w of worlds.values())w.close();process.disconnect();return}
    const rows=[];
    for(const job of jobs){
      const key=JSON.stringify(job.world??{});
      if(!worlds.has(key)){
        for(const old of worlds.values())old.close();
        worlds.clear();
        worlds.set(key,await lab(job.world));
      }
      rows.push(worlds.get(key).run(job));
    }
    process.send(rows);
  });
}
