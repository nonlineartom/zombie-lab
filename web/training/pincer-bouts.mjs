// Four-body chases. An example contains the whole pack. Each candidate
// controls all four independently through the same local observation.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {random} from './interaction-rollout.mjs';
import {pincerSize} from '../src/pincer.ts';

const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const groups=[
  ['office_worker','nurse','lanky_stalker','builder'],
  ['farmer','hoodie_teen','hoodie_premium','one_arm'],
  ['mutant_arm','bloated_giant','nurse','office_worker'],
];
const cap=v=>Math.max(0,Math.min(1,v));
export const zeros=Array(pincerSize).fill(0);
export async function packs({stride,release=false}){
  const [mj,assets,student,rush]=await Promise.all([
    loadMujoco(),loadCast(f=>asset('lab/'+f)),asset('student.json').then(JSON.parse),
    asset('hunt-rush.json').then(JSON.parse),
  ]);
  const worlds=new Map();
  function get(group){
    if(worlds.has(group))return worlds.get(group);
    const cast=groups[group].map(id=>assets.cast.find(c=>c.id===id));
    const current=liveHunt({shuffle:0,quiet:false,mix:'mixed'},rush);
    const hunt={...current,stride:stride??current.stride,pincer:zeros};
    // The original search precedes posture specialisation. Freeze that
    // exact setup when replaying, even in newer checkouts.
    if(!release){hunt.styles=undefined;hunt.lunges=undefined}
    const h=new Horde(mj,{...assets,cast},0,undefined,true,0,true,[student],true,true,
      {hunt,autoDefense:true,scheduledTouch:true});
    const f=h.fight,hitters=new Set(),original=f.report.bind(f);
    f.report=(...args)=>{
      original(...args);
      if(f.event.damage>0)hitters.add(f.event.i);
    };
    const world={h,hitters};
    worlds.set(group,world);
    return world;
  }
  function run({seed,group,route,guard,weights=zeros,seconds=8}){
    const {h,hitters}=get(group);
    const rng=random(seed^0x53637b),p=h.player,actors=h.actors;
    h.hunt.pincer.w.set(weights);h.reset(seed);
    const px=-4.83+.41*rng(),py=-.24+.6*rng(),side=rng()<.5?-1:1;
    // Reject overlapping starts before the clock runs. Randomise the
    // centre and the wings so role, anatomy and starting slot can differ.
    for(let attempt=0;;attempt++){
      if(attempt>64)throw Error('Bad start '+seed);
      const spread=.76+rng()*.43,phase=(rng()-.5)*.25;
      const spawns=[-1.2,-.4,.4,1.2].map((v,j)=>{
        const a=v*spread+phase+(rng()-.5)*.2;
        const r=2.55+rng()*1.1+((j&1)&&spread<.93?.55:0);
        const x=px-r*Math.cos(a),y=Math.max(-3.13,py+r*Math.sin(a));
        return {x,y,yaw:Math.atan2(py-y,px-x)+(rng()-.5)*.45};
      });
      if(spawns.some((s,j)=>spawns.slice(0,j).some(q=>Math.hypot(s.x-q.x,s.y-q.y)<1.38)))continue;
      for(let i=3;i>0;i--){
        const j=Math.floor((i+1)*rng());
        [spawns[i],spawns[j]]=[spawns[j],spawns[i]];
      }
      h.pack.reset(px,py,spawns);
      if(!h.overlapAtRest())break;
    }
    h.traits.forEach((t,i)=>t.apply(h.pack.sims[i]));h.sense();
    const tempo=1.25+.75*rng(),speed=(.72+.74*rng())*side;
    const was=actors.map(a=>a.up),f=h.fight;
    const ticks=Math.round(seconds*50);
    let standing=0,falls=0,far=0,pincer=0,sides=0,threat=0,near=0,catchup=0;
    hitters.clear();
    for(let k=0;k<ticks;k++){
      const t=k/(50*tempo);
      const input=route==='flee'?null:
        route==='jink'?{vx:.08*Math.sin(t*4),vy:t<.86?speed:t<2.5?-speed:0}:
        route==='stop'?{vx:t<1?.61:t<2.45?-.48:0,vy:t<1.7?.62*speed:0}:
        {vx:.28*Math.sin(2*t),vy:speed*Math.cos(2.8*t)};
      const action=guard&&!f.buttonHeld?h.defense.choose(actors):null;
      h.tick(input?{...action,...input,assist:false}:action??{vx:0,vy:0,assist:true});
      let engaged=0,best=1;
      for(let i=0;i<4;i++){
        const a=actors[i],x=a.x-p.x,y=a.y-p.y,r=Math.max(.01,Math.hypot(x,y));
        if(!a.up&&was[i]){falls++;far+=+(r>2.25)}
        was[i]=a.up;
        if(!a.up)continue;
        standing++;
        catchup+=cap((3.8-r)/2.3);
        if(r>=2.25)continue;
        engaged++;
        for(let j=0;j<i;j++){
          const b=actors[j],u=b.x-p.x,v=b.y-p.y,l=Math.hypot(u,v);
          if(b.up&&l<2.25)best=Math.min(best,(x*u+y*v)/(r*Math.max(.01,l)));
        }
      }
      threat+=+(engaged>0);near+=engaged;
      sides+=cap((1-best)*.5);pincer+=+(best<0);
    }
    standing/=ticks*4;threat/=ticks;near/=ticks;catchup/=ticks*4;sides/=ticks;pincer/=ticks;
    const m=f.measure,hit=+(m.damage>0),damage=m.damage,attackers=hitters.size;
    assert.equal(h.pack.sims[0].warningCount(),0);
    assert.ok(m.hands<=m.handContacts&&m.mouths<=m.mouthContacts&&m.maxForce<650.001);
    assert.ok(h.pack.data.qpos.every(Number.isFinite)&&!h.student.stats().failed);
    assert.ok(Math.abs(h.pack.data.time-seconds)<1e-5);
    const reward=6*pincer+2.3*sides+1.55*threat+.55*near+.72*catchup+
      .53*hit+.89*cap(damage/25)+.48*attackers+.25*cap(m.latches)+
      3.9*standing-.22*falls-.16*far;
    return {reward,pincer,sides,threat,near,catchup,hit,damage,attackers,
      latches:m.latches,upright:standing,falls,far};
  }
  return {run,close(){for(const {h} of worlds.values())h.dispose()}};
}

export function scenes(n,start,step=0,test=false){
  const rng=random(926+step*39391);
  return Array.from({length:n},(_,i)=>({
    seed:start?start+i:6300000+Math.floor(1e5*rng()),
    guard:((step+i)&1)===0,group:test?(Math.floor(i/2)%3):((step+(i>>1))%2),
    route:['flee','jink','stop','orbit','flee'][((i>>1)+step)%5],
    seconds:8
  }));
}
