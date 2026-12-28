// Smoke and evaluation in the actual multi-body yard, including browser controls.
import { readFile } from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import { loadCast, Horde } from '../src/hordeWorld.ts';
import assert from 'node:assert/strict';
const [seeds='7,8,27,81',seconds='16',file='',defense='']=process.argv.slice(2);
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const h=new Horde(mj,assets,0,undefined,true);
const options=file?file==='-'?[]:JSON.parse(await readFile(file,'utf8')).weights:undefined;
for(const seed of seeds.split(',').map(Number)){
  h.reset(seed,!!process.env.SCATTER);
  if(options)h.fight.reset(seed,options);
  let last,peak=0,gripTime=0,maxTime=0,previous=0,distance=0;
  const events=[],actions=[],names=h.cast.map(z=>z.id),n=Math.round(+seconds*50),f=h.fight;
  for(let k=0;k<n;k++){
    let manual=null;
    const d=f.stats();
    if(defense&&!d.ready){
      const contact=h.actors.some(a=>a.touching),p=h.player;
      const handNear=f.arms.some(arms=>arms.some(a=>{
        if(a.hand.g<0)return false;
        const g=3*a.hand.g,v=h.pack.data.geom_xpos;
        return Math.hypot(v[g]-p.x,v[g+1]-p.y)-a.hand.r-.22<.115;
      }));
      const shove=defense==='shove'?contact:defense==='pry'?!!d.grips:defense==='both'&&contact;
      const parry=defense==='both'||defense==='parry'?handNear&&!contact:false;
      if(shove||parry){
        manual={assist:true,vx:0,vy:0,shove,parry};
        actions.push([h.time,shove?'shove':'parry']);
      }
    }
    const [px,py]=[h.player.x,h.player.y];
    h.tick(manual);
    distance+=Math.hypot(h.player.x-px,h.player.y-py);
    const e=f.stats().event;
    if(e&&last!==e){
      events.push({...e,id:names[e.i]});last=e;
    }
    if(f.stats().grips){gripTime+=.02;maxTime=Math.max(maxTime,gripTime)}
    else gripTime=0;
    const d2=f.stats();
    assert.ok(d2.damage>=previous&&d2.hp===Math.max(0,100-d2.damage));
    previous=d2.damage;
    for(const s of h.pack.sims)peak=Math.max(peak,s.effort().power);
    assert.ok(h.pack.data.qfrc_applied.every(v=>v===0)&&h.pack.data.xfrc_applied.every(v=>v===0));
  }
  assert.equal(h.pack.sims[0].warningCount(),0);
  assert.ok(h.pack.data.qpos.every(Number.isFinite));
  console.log(JSON.stringify({seed,seconds:+seconds,...f.measure,maxTime,distance,peak,actions,events},(k,x)=>typeof x==='number'?+x.toFixed(4):x));
}
h.dispose();
