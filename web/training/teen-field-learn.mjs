// Train only the hoodie teenager. All other active, articulated walkers
// retain their original controls. The search may fork before a new layer
// activates. Selected results must repeat from rest with no fork.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {field} from './teen-field.mjs';
import {snapshot} from './resume.mjs';
import {HandSupport,handWeights,handFeatures} from '../src/handSupport.ts';
import {pathToFileURL} from 'node:url';
const root=new URL('../../evidence/reach/',import.meta.url);
const read=async f=>JSON.parse(await readFile(new URL(f+'.json',root)));
const zero=()=>Array(handWeights).fill(0);
const sat=x=>Math.max(0,Math.min(1,x)),limit=(x,n)=>Math.min(n,Math.max(-n,x));

function archive(h){
  const restore=snapshot(h),t=h.trial,f=h.footing,w=f?.walk;
  const state=f?.snapshot(),random=h.random,urges=h.urges;
  // A full paired reset replaces the RNG closure and all speed requests.
  // The snapshot owns those original objects and their state.
  const mem=[...h.pack.sims.map(s=>s.ctx),t.force,t.core,t.heights,t.cx,t.cy,t.hitForce,
    ...(w?[w.pressure,...w.legs.flat().map(s=>s.out)]:[])].map(a=>[a,a.slice()]);
  return ()=>{
    h.random=random;h.urges=urges;
    restore();
    if(state)f.restore(state);
    for(const [a,b] of mem)for(let j=0;j<b.length;j++)a[j]=b[j];
  };
}

export async function teamLab(cfg){
  const {range=1.43,gate=-.07,seed,pre=[],sensor='floor'}=cfg;
  const env=await field(cfg);
  const {h,s,who,trial,probes}=env,{pack}=h,{mj,data:d,model:m,sims}=pack;
  const i=who,n=sims.length;
  assert.equal(h.cast[i].id,'hoodie_teen');
  const actor=Array.from({length:m.ngeom},(_,g)=>h.rootIndex[s.bodyRoot[s.geomBody[g]]]);
  const label=actor.map((_,g)=>h.joints[s.geomBody[g]].replace(s.suffix,''));
  const feet=label.map(v=>v.endsWith('_foot')),hands=label.map(v=>v.endsWith('_hand'));
  const makeLayer=({weights,gate,range,sensor})=>{
    const net=new HandSupport(s,weights,gate,range);
    if(sensor==='rise'||sensor==='load'){
      net.activation=()=>{
        const q=d.qpos,r=s.rootQ,dist=Math.hypot(q[s.pxQ]-q[r],q[s.pyQ]-q[r+1]);
        const level=sensor==='rise'?q[r+2]-s.restPelvis:trial.previous[i];
        return sat((range-dist)*4)*sat((level-gate)*(sensor==='rise'?16:2.5));
      };
    }
    return net;
  };
  const earlier=pre.map(makeLayer),policy=makeLayer({weights:zero(),range,gate,sensor});
  const act=s.stir.bind(s);
  s.stir=(a,g)=>{
    for(const layer of earlier)a=layer.act(s,a);
    return act(policy.act(s,a),g);
  };
  const geom=trial.tips[i].filter(c=>hands[c.g]);
  const weight=9.81*s.totalMass;
  function report(){return {time:0,peak:-3,loaded:-3,work:0,power:0,minGap:9,best:null,highest:null,foot:null,
    seconds:0,ns:0,span:0,count:0,run:0,contact:0,hit:0,caught:0,impulse:0,simultaneous:0,grip:0,
    end:0,press:0,strict:0,first:null,on:[],warn:0,down:0}}
  // Optional movement objective. Measure the relative crossing of the
  // original contact patch in the direction of the target. Subsequent
  // motion of the supporter cannot create useful forward travel by itself.
  function crossing(p){
    if(!p.up||s.out>0||p.u<.49)return;
    const c=a.cross??={support:{},balance:0,closest:4,peak:-.9,grade:-1,best:null,measured:0};
    c.balance+=.02;c.peak=Math.max(c.peak,p.z);
    if(a.run>.04&&p.z>.018){
      const j=a.under,b=h.actors[j];
      if(j===undefined||!b)return;
      const x=h.player.x-p.x,y=h.player.y-p.y,n=Math.hypot(x,y);
      const u=c.support[j]??={t:p.t,x:p.x,y:p.y,bx:b.x,by:b.y,dx:x/n,dy:y/n,load:0,peak:0};
      u.load+=.02;u.peak=Math.max(u.peak,p.z);c.measured+=.02;
    }
    for(const [idx,u] of Object.entries(c.support)){
      if(u.load<.04)continue;
      const b=h.actors[Number(idx)];
      const progress=(p.x-u.x)*u.dx+(p.y-u.y)*u.dy;
      const side=Math.abs((p.y-u.by)*u.dx-(p.x-u.bx)*u.dy);
      const through=(p.x-u.bx)*u.dx+(p.y-u.by)*u.dy;
      const drift=Math.hypot(b.x-u.bx,b.y-u.by);
      const valid=sat((p.z+.13)*7)*sat((p.u-.5)*2.5);
      c.closest=Math.min(c.closest,p.dist);
      const grade=3.4*Math.max(-.4,Math.min(1.13,progress))+.85*Math.min(.66,through)+
        2.6*sat((1.68-p.dist)*.92)+2.3*sat((1.94-p.reach)*1.46)+
        1.1*sat(u.peak*6)+1.15*sat(u.load*3)+1.5*sat(p.z*6)+.55*sat(a.run*9)
        -1.33*Math.max(0,side-.285)-.4*Math.max(0,drift-.4);
      if(valid*grade>c.grade){
        c.grade=valid*grade;
        c.best={id:Number(idx),t:p.t,x:p.x,y:p.y,z:p.z,progress,through,side,drift,dist:p.dist,reach:p.reach,bodyX:b.x,bodyY:b.y};
      }
    }
  }
  let a=report();
  const step=pack.step.bind(pack),dt=s.dt;
  pack.step=(...args)=>{
    step(...args);
    const q=d.qpos,z=q[s.rootQ+2]-s.restPelvis,up=s.pelvisR()[8];
    a.peak=Math.max(a.peak,z);
    if(q[s.rootQ]<-2.4||s.out>0||up<.28||z<-.45){a.run=a.grip=0;return}
    const ct=d.contact;
    let load=0,hand=0,body=0,max=0,under,limb,leg,contact,floor=0;
    for(let k=0;k<d.ncon;k++){
      const c=ct.get(k);
      try{
        if(c.dist>0)continue;
        const g=actor[c.geom1]===i?c.geom1:actor[c.geom2]===i?c.geom2:-1;
        if(g<0)continue;
        const sign=g===c.geom2?1:-1,b=sign===1?c.geom1:c.geom2;
        if(actor[b]===i)continue;
        const player=s.geomBody[b]===s.playerBody;
        if(!player&&!feet[g])continue;
        mj.mj_contactForce(m,d,k,h.f6);
        const f=h.f6.GetView(),R=c.frame;
        if(player){
          if(hands[g]&&f[0]>.001){hand+=f[0];contact={t:d.time,part:label[g],x:c.pos[0],y:c.pos[1],z:c.pos[2],force:f[0]}}
          continue;
        }
        if(sign*R[2]<.32)continue;
        const force=sign*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/weight;
        if(force<=.005)continue;
        if(!(actor[b]>=0)){floor+=force;continue}
        if(c.pos[2]<.07)continue;
        load+=force;
        if(force>max){
          max=force;body=c.pos[2];under=actor[b];limb=label[b];leg=label[g];
        }
      }finally{c.delete()}
    }
    ct.delete();
    if(hand>0)a.contact+=dt;
    if(cfg.traverse)a.under=under;
    if(load>.1){
      a.loaded=Math.max(a.loaded,z);a.seconds+=dt;a.ns+=load*weight*dt;
      a.run+=dt;a.span=Math.max(a.span,a.run);
      if(!a.on.includes(under))a.on.push(under);
      if(!a.foot||z>a.foot.z)a.foot={t:d.time,z,load,under,body,limb,leg,up,floor};
    }else a.run=0;
    if(hand>.001&&load>.13&&z>.075&&up>.60&&d.xpos[s.playerBody*3+2]+.15>=trial.h+.12){
      a.hit+=dt;a.impulse+=dt*hand;a.grip+=dt;a.simultaneous=Math.max(a.simultaneous,a.grip);
      a.first??={...contact,under,body,limb,leg,lift:z,load,floor};
    }else a.grip=0;
  };
  function observe(){
    const p=probes(),pos=d.geom_xpos,rot=d.geom_xmat;
    const px=h.player.x,py=h.player.y,bt=d.xpos[3*s.playerBody+2]+.15;
    let gap=9;
    for(const {g,r,l} of geom)for(const dir of [l,-l]){
      const dx=pos[3*g]+dir*rot[9*g+2]-px,dy=pos[3*g+1]+dir*rot[9*g+5]-py;
      const dz=bt-pos[3*g+2]-dir*rot[9*g+8];
      gap=Math.min(gap,Math.hypot(Math.max(0,Math.hypot(dx,dy)-.22),Math.max(0,dz))-r);
    }
    const cost=s.effort().power;
    a.power=Math.max(a.power,cost);a.work+=cost*.02;a.time=h.time;
    if(!p.up)a.down+=.02;
    if(cfg.traverse)crossing(p);
    if(cfg.balance){
      // Credit sustained high, upright, loaded travel. No particular body,
      // approach angle, foot or hand gets assigned a job.
      const load=sat(a.run/.12),rise=sat((p.z+.035)*6.5);
      const stable=sat((p.u-.55)*2.6)*sat((p.z+.25)*4)*Number(!!p.up);
      const push=sat((1.6-p.dist)*1.1);
      a.carry=(a.carry??0)+.02*stable*(.18+.4*push+load*(.43+.85*rise+.67*push));
      a.finish=stable*(.35+.42*push+load*(.32+.54*rise));
    }
    if(cfg.traverse)a.end=0;
    if(s.out>0||p.u<.34)return;
    const elevated=p.z>0&&p.up,standing=elevated&&p.z>.085&&p.link>=.034&&p.bw>.1;
    if(standing)a.strict+=.02;
    const load=sat(a.run*12),sustain=sat(p.link*14),rise=sat((p.z+.18)*3);
    const merit=2.1*p.z+2.6*(1.9-p.reach)+.72*rise+.33*sat(p.u)+.26*sat(.94-p.dist)+
      (p.up?.78:0)+.62*load+.37*sustain+.6*sat(p.core*2)+.40*sat(p.feet*4)+.85*Number(standing);
    p.gap=gap;p.score=merit;p.footing=load;
    if(!a.best||merit>a.best.score)a.best=p;
    if(p.up&&(!a.highest||p.z>a.highest.z))a.highest=p;
    a.minGap=Math.min(gap,a.minGap);
    if(a.run>0&&p.up){
      const v=(1.8-gap)*4+.65*load+1.8*p.z+.25*sat(p.core);
      a.caught=Math.max(a.caught,v);
    }
    a.end=p.up?1:0;
  }
  const reset=(weights=zero(),launch=seed)=>{
    env.reset(launch);
    for(const layer of earlier)layer.reset();
    policy.reset(weights);
    a=report();
  };
  function roll(until,fast=true){
    while(h.time<until-.004){
      h.tick();observe();
      if(fast&&(s.out>0||a.down>.46&&d.qpos[s.rootQ+2]-s.restPelvis<-.42))break;
    }
    assert.ok(sims.every(j=>!j.warningCount())&&d.qpos.every(Number.isFinite));
    return {...a,strike:trial.strike,assist:trial.assisted};
  }
  function fork(until){
    reset();
    while(!policy.activation(s)&&h.time<until-.004){h.tick();observe()}
    assert.ok(policy.activation(s)>0,'No activation on this launch');
    const t=h.time,restore=archive(h),stats=structuredClone(a);
    const init=earlier.map(net=>({memory:net.memory,out:net.out.map(side=>side.slice())}));
    return {t,run:(w,end,fast=true)=>{
      restore();policy.reset(w);a=structuredClone(stats);
      earlier.forEach((net,j)=>{net.memory=init[j].memory;net.out.forEach((side,k)=>side.set(init[j].out[k]))});
      return roll(end,fast);
    }};
  }
  return {...env,reset,roll,fork,policy};
}

if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,arg]=process.argv.slice(2);
  const opts=JSON.parse(arg),{source,extend=false,n=300,rng=43972,amp=1,seconds=5.5,goal='lift'}=opts;
  const from=source?await read(source):null;
  const pre=from&&extend?[...(from.cfg.pre||[]),{weights:from.weights,range:from.cfg.range,gate:from.cfg.gate,sensor:from.cfg.sensor}]:from?.cfg?.pre??[];
  const cfg={base:'brace',dense:true,height:2.9,range:1.33,gate:-.07,sensor:'floor',...from?.cfg,...opts,pre};
  for(const k of ['n','rng','amp','source','seconds','goal','extend','init'])delete cfg[k];
  const lab=await teamLab(cfg);
  const init=opts.init?(await read(opts.init)).weights:from&&!extend?from.weights:zero();
  const f=lab.fork(seconds),start=Date.now();
  console.log(name,cfg.seed,'begins',f.t,'ends',seconds);
  let state=rng;
  const u=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const gaussian=()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
  const rank=a=>{
    const effort=.055*Math.max(0,a.power-22)+.7*Math.min(.46,a.down);
    const b=a.best?.score??-4;
    const raised=3.5*Math.min(.45,a.peak)+2.5*Math.min(.45,Math.max(-.1,a.loaded));
    const contact=1.5*sat(a.span/.16)+sat(a.ns/90)+1.2*sat(a.strict/.20)+Math.min(3,a.on.length)*.35;
    const hit=a.hit>0?15+5*sat(a.hit/.12)+4*sat(a.simultaneous/.12)+sat(a.impulse/3):0;
    if(goal==='balance'){
      const z=a.cross;
      return hit+.63*(z?.grade??-.75)+.35*raised+.37*contact+1.34*(a.carry??0)+
        .96*Math.min(a.span,3)+.42*Math.min(2,a.strict)+1.38*(a.finish??0)+2*a.end-
        2.6*Math.min(.75,a.down)-effort;
    }
    if(goal==='cross'){
      const z=a.cross;
      return hit+(z?.grade??-.75)+.46*raised+.45*contact+.23*b+.8*sat(z?.measured??0)+
        .65*sat((z?.balance??0)/3)+.95*a.end-1.6*Math.min(.75,a.down)-effort;
    }
    const over=goal==='reach'?6*(2-a.minGap)+1.7*a.caught+.52*b+.7*raised+.42*contact:
      1.34*b+raised+contact+.4*a.end;
    return hit+over-effort;
  };
  const archive=new Map(),top=[];
  try{
    for(let j=0;j<n;j++){
      const pick=()=>top[Math.floor(u()**2*Math.min(top.length,11))]?.weights??init;
      const w=j<24||u()<.04?init:u()<.18?[...archive.values()][Math.floor(u()*archive.size)].weights:pick();
      const mate=u()<.17?pick():null;
      const sigma=amp*(j<16?.34:(.06+.18*u()**2)*(1-.69*j/n))*(u()<.14?2:1);
      const part=u()<.35?Math.floor(u()*10):-1,arms=u()<(goal==='reach'?.62:.16);
      const weights=w.map((x,k)=>{
        const group=Math.floor(k/handFeatures);
        if(!j||part>=0&&part!==group||arms&&group>=4||u()<.24)return x;
        const val=mate?(x+mate[k])*.5:x;
        return limit(val+gaussian()*sigma*(k%handFeatures===0?1.7:1),3.5);
      });
      const a=f.run(weights,seconds),score=rank(a);
      if(j===0||j===1||j%120===119){lab.reset(weights);assert.deepEqual(lab.roll(seconds),a,'Branch must repeat from rest')}
      const niche=[a.foot?.under,a.foot?.leg,Math.floor(10*a.peak),Math.floor(10*a.span),Math.floor(a.minGap*4)].join('/');
      const row={weights,score,j,result:a};
      if(!archive.has(niche)||archive.get(niche).score<score)archive.set(niche,row);
      if(!j||score>top[0].score){
        const short=[score,a.peak,a.loaded,a.seconds,a.span,a.minGap,a.best?.reach,a.hit,a.power];
        console.log(j,...short.map(x=>(x??-1).toFixed(3)),((Date.now()-start)*.001).toFixed(2));
        await writeFile(new URL(name+'.json',root),JSON.stringify({cfg,opts,...row}));
      }
      top.push(row);top.sort((a,b)=>b.score-a.score);top.length=Math.min(18,top.length);
    }
    const w=top[0];lab.reset(w.weights);
    assert.deepEqual(lab.roll(seconds),w.result);
    console.log('exact replay',n,'mutations',archive.size,'outcomes');
  }finally{lab.h.dispose()}
}
