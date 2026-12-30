import {readFile} from 'node:fs/promises';
import {obstacles} from '../src/arena.ts';
import {PackReach} from '../src/packReach.ts';
import {FollowThrough,reasons} from '../src/follow.ts';
import {FollowNet} from '../src/followNet.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {laboratory} from './hunt-yard.mjs';
import {score} from './hunt-assists.mjs';

// Install on reset. The two candidates never see one another's measured
// successes and cannot alter the underlying contacts, limits or defence.
const load=async n=>JSON.parse(await readFile(new URL('../public/hunt-'+n+'.json',import.meta.url),'utf8'));
export async function participants(arena,{presence,follow,clean=false}){
  const all=arena==='cast';
  const config=liveHunt({mix:'mixed',quiet:false,shuffle:0},await load('rush'),all?await load('dash'):undefined,arena);
  const lab=await laboratory({...config,all,clearScatter:true,ambush:arena==='ambush'?'rotate':undefined});
  const selector=follow?new FollowNet(follow):undefined;
  function play(t,on){
    let active=0,changes=0,opportunities=0;
    const beforeTick=h=>{
      const f=h.fight;
      f.reach=f.follow=undefined;
      if(!on)return;
      if(presence){
        f.reach=new PackReach(h.actors,obstacles,presence.weights);
        f.reach.detail=false;
      }
      if(selector)f.follow=new FollowThrough(h.actors,obstacles,(x,i,prior,reason)=>{
        if(clean&&reasons[reason]!=='strike')return prior;
        const next=selector.choose(x,prior);
        opportunities++;changes+=+(next!==prior);
        return next;
      });
    };
    const afterTick=h=>{if(h.fight.reach?.active.some(v=>v>0))active++};
    const {initial,pose,row:r}=lab.run({...t,beforeTick,afterTick,trace:true});
    const {hit,hp,multi,chain,triple,hits,follows}=score(r);
    let damage=0;
    const attackers=new Set();
    for(const e of r.events){
      if(!e.damage)continue;
      damage+=e.damage;attackers.add(e.i);
      if(damage>=100)break;
    }
    const stats={hit,hp,multi,chain,triple,hits,follows,attackers:attackers.size,
      first:r.firstHit??r.seconds,grips:r.latches,bites:r.bites,falls:r.falls,upright:r.upright,
      nearby:r.nearby,exposed:+(!!active||!!opportunities),changed:+(!!active||!!changes),
      active:active/(50*r.seconds),changes,opportunities};
    return {stats,initial,pose,events:r.events,identities:r.identities};
  }
  return {play,close:lab.close};
}
