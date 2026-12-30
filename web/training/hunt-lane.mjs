// Matched, unobstructed crossing. Change just one personality on the
// same body, traits, starting pose, random stream and movement request.
// Lateral lead is signed in the direction of the player's crossing.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {personas} from '../src/persona.ts';
import {random} from './interaction-rollout.mjs';
import {mean,rounded,differences} from './matched.mjs';
const [out='results/lane.json',n='20',start='6916031']=process.argv.slice(2);
const publicText=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const [mj,assets,student,rush]=await Promise.all([loadMujoco(),loadCast(f=>publicText('lab/'+f)),
  publicText('student.json').then(JSON.parse),publicText('hunt-rush.json').then(JSON.parse)]);
const hunt=liveHunt({shuffle:0,quiet:false,mix:'mixed'},rush);
if(process.env.TRAIL)hunt.trail=JSON.parse(await readFile(process.env.TRAIL));
if(process.env.STRIDE)hunt.stride=JSON.parse(await readFile(process.env.STRIDE)).weights;
if(process.env.STRIKE)hunt.strike=JSON.parse(await readFile(process.env.STRIKE));
const rigs=assets.cast.filter(z=>rush.bodies.includes(z.id));
const pairs=[];
for(const [k,rig] of rigs.entries()){
  const h=new Horde(mj,{...assets,cast:[rig]},0,undefined,true,0,true,[student],true,true,
    {hunt,scheduledTouch:true});
  const m=h.hunt,p=h.player,z=h.actors[0],s=h.pack.sims[0],f=h.fight;
  try{
    for(let j=0;j<+n;j++){
      const seed=+start+349*k+31*j,rng=random(seed);
      const side=j%2?1:-1,v=.64+.31*rng(),y=side*(-1.3+rng()*.3);
      const x=-8.95+.27*rng(),px=-4.39+.32*rng(),yaw=(rng()-.5)*.23;
      const pair={id:rig.id,seed,side,v};
      let initial,traits;
      for(const role of personas){
        hunt.mix=role;
        h.reset(seed);
        h.pack.reset(px,y,[{x,y,yaw}]);h.traits[0].apply(s);h.sense();
        initial??=h.pack.data.qpos.slice();traits??={...h.traits[0].values};
        assert.deepEqual(h.pack.data.qpos,initial);
        assert.deepEqual(h.traits[0].values,traits);
        assert.equal(m.roles[0],personas.indexOf(role));
        let call=0,burst=0,advance=0,lateral=0,heading=0,turn=0,effort=0,travel=0;
        let t=0,arrival=9,down=0;
        for(let tick=0;tick<450;tick++){
          h.tick({vx:0,vy:tick<165?side*v:0});
          const dx=p.x-z.x,dy=p.y-z.y,d=Math.max(.01,Math.hypot(dx,dy));
          if(d<1.5&&z.up&&arrival===9)arrival=h.time;
          down+=+!z.up;
          if(tick<137&&tick>=12){
            const progress=(dx*z.vx+dy*z.vy)/d;
            advance+=progress;burst+=+(progress>1.15);
            lateral+=side*(dx*z.vy-dy*z.vx)/d;
            heading+=side*m.angle[0];turn+=Math.abs(m.angle[0]);
            effort+=m.effort[0];call+=m.call[0];
            travel+=Math.hypot(z.vx,z.vy);
            t++;
          }
        }
        const {damage,mouths,hands,latches,maxForce}=f.measure;
        assert.ok(maxForce<650.001&&h.pack.data.qpos.every(Number.isFinite));
        assert.equal(s.warningCount(),0);
        pair[role]={speed:travel/t,advance:advance/t,lateral:lateral/t,effort:effort/t,
          turn:turn/t,heading:heading/t,call:call/t,burst:burst/t,arrival,reached:+(arrival<9),
          hit:+(damage>0),hands,mouths,latches,damage,upright:1-down/450};
      }
      pairs.push(pair);
    }
    console.log(rig.id,pairs.length);
  }finally{h.dispose()}
}
const result={};
for(const role of personas){
  const fields=Object.keys(pairs[0][role]);
  const summary=Object.fromEntries(fields.map(k=>[k,mean(pairs.map(p=>p[role][k]))]));
  result[role]={summary,vsOtherThree:differences(pairs,Object.fromEntries(
    ['advance','speed','heading','lateral','call','turn','effort','burst','hit','latches','damage'].map(k=>[k,
      p=>p[role][k]-mean(personas.filter(x=>x!==role).map(x=>p[x][k]))])))};
  console.log(role,JSON.stringify(summary,rounded));
}
await writeFile(out,JSON.stringify({n:pairs.length,first:+start,result,pairs},rounded)+'\n');
