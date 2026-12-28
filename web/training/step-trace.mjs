// Read-only, solver-rate inspection of the teenager's contacts and footholds.
import {laboratory,checkStart,checkEnd,encode} from './siege.mjs';
import {mixedRigs,extraRigs} from '../src/packIntent.ts';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export async function trace(name,opts={},report=()=>{}){
  if(name&&!/^[a-z\d-]+$/.test(name))throw Error('Unknown record');
  const fit=name?JSON.parse(await readFile(new URL('../../evidence/siege/'+name+'.json',import.meta.url))):{};
  const {seed=20197917,mode='tangle',end=12,begin=0,assembly=[0,1,2,3,4,5,6,7,8,9,10,...mixedRigs],
    policy='platform',brace=true,dense=true,field=false,press=false,senseFeet=false}=Object.assign({},fit.training??{},opts);
  const h=await(await laboratory())({assembly,mode,policy,brace,dense,field,press,senseFeet,climb:fit.layers,aid:fit.aid});
  const {sims,data:d,mj,model:m}=h.pack,s=sims[5],i=5,n=sims.length,r=s.rootQ;
  const names=Array.from(s.geomBody,g=>mj.mj_id2name(m,1,g)?.replace(/_p\d+$/,'')??'');
  const root=new Map(sims.map((p,j)=>[p.pelvis,j]));
  const owner=g=>root.get(s.bodyRoot[s.geomBody[g]]);
  const tip=['l_foot','r_foot','l_hand','r_hand','head'].map(k=>3*mj.mj_name2id(m,1,k+s.suffix));
  const loc=()=>tip.map(p=>Array.from(d.xpos.slice(p,p+3)));
  const f=new mj.DoubleBuffer(6),original=h.pack.step.bind(h.pack);
  const chain=[],hits=new Map();
  const view=()=>({t:d.time,x:d.qpos[r],y:d.qpos[r+1],z:d.qpos[r+2]-s.restPelvis,w:d.qvel[s.rootV+2],tilt:s.pelvisR()[8],up:s.posture().up,feet:loc()});
  h.pack.step=(...args)=>{
    original(...args);
    if(d.time<begin)return;
    const cd=d.contact,loads=new Map();
    for(let j=0;j<d.ncon;j++){
      const c=cd.get(j);
      try{
        const ga=c.geom1,gb=c.geom2,a=owner(ga),b=owner(gb);
        if(a===b||c.dist>0||a!==i&&b!==i)continue;
        const sign=i===b?1:-1,u=sign>0?gb:ga,l=sign>0?ga:gb,id=sign>0?a:b,fr=c.frame;
        if(id===undefined||sign*fr[2]<=.35||!/foot|hand|thigh|shin|arm|pelvis/.test(names[u]))continue;
        mj.mj_contactForce(m,d,j,f);
        const w=f.GetView(),v=sign*(fr[2]*w[0]+fr[5]*w[1]+fr[8]*w[2])/(s.totalMass*9.81);
        if(v<=.005)continue;
        const tag=names[u]+'/'+id+'/'+names[l];
        const row=loads.get(tag)??{tag,id,part:names[u],on:names[l],load:0,z:0};
        row.z=(row.z*row.load+v*c.pos[2])/(row.load+v);row.load+=v;loads.set(tag,row);
      }finally{c.delete()}
    }
    cd.delete();
    for(const a of loads.values()){
      if(a.load<.15||!s.posture().up)continue;
      let start=hits.get(a.tag);
      if(!start||start.end<d.time-.00501){
        start={tag:a.tag,start:d.time,end:d.time,span:0,impulse:0,rise:-1,min:10,max:-1,on:a.id,peak:0,x0:d.qpos[r]};
        hits.set(a.tag,start);chain.push(start);
      }
      start.span+=s.dt;start.impulse+=a.load*s.totalMass*9.81*s.dt;
      start.peak=Math.max(start.peak,a.load);
      start.end=d.time;start.rise=Math.max(start.rise,d.qpos[r+2]-s.restPelvis);
      start.min=Math.min(start.min,a.z);start.max=Math.max(start.max,a.z);start.dx=d.qpos[r]-start.x0;
    }
    if(Math.abs(d.time*50-Math.round(d.time*50))<.0001)report({...view(),loads:[...loads.values()]});
  };
  try{
    h.reset(seed);const start=checkStart(h);
    for(let u=0;u<Math.round(end*50);u++)h.tick();
    checkEnd(h);
    return {start,mode,seed,chain,peak:h.trial.bestLift,approach:h.trial.bestEach[5],hit:h.trial.strike};
  }finally{f.delete();h.dispose()}
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,opt]=process.argv.slice(2),options=JSON.parse(opt??'{}');
  const r=await trace(name,options,a=>{if(options.every&&Math.round(a.t*50)%options.every===0)console.log(encode(a))});
  console.log(encode(r));
}
