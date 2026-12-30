// Equal starting pose, requested pace, player commands and random draws.
// The physical interaction can move the defender differently in each run.
import {individual} from './contactTrial.mjs';
import {liveHunt} from './huntPolicy.ts';
import {personas} from './persona.ts';

// The hand experiment qualified on individual approaches only. Keep
// its weights here in the comparison worker, outside the live pack.
import leadModel from '../../evidence/hunt/lead-neural.json' with {type:'json'};

const {strike,attack,lunges,styles}=liveHunt({mix:'mixed',shuffle:0,quiet:false});
export const motions=['drift','weave','hold'];
export const duration=4.4;
export function approach(who,seed,motion,defend,role){
  if(!motions.includes(motion)||!Number.isInteger(seed)||seed<0||seed>4294967295){
    throw Error('Invalid contact trial');
  }
  return {who,seed,role,strike,attack,lunges,styles,pace:1.19,approach:.42,seconds:duration,
    attention:true,entry:true,stationary:motion==='hold',dodge:motion==='weave'?.71:0,
    defense:defend?'learned':undefined};
}
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function pose(pack,n){
  return {pos:Float32Array.from(pack.data.xpos.subarray(0,3*n)),
    rot:Float32Array.from(pack.data.xquat.subarray(0,4*n))};
}
export function comparison(mj,assets){
  let lab,binding;
  function select(id){
    const who=assets.cast.findIndex(z=>z.id===id);
    if(who<0)throw Error('Missing body '+id);
    if(binding?.id===id)return who;
    lab?.close();lab=individual(mj,assets);
    const {s,pack,fight}=lab.body(who),{model,data}=pack;
    const names=Array.from({length:model.nbody-model.nmocap},(_,i)=>mj.mj_id2name(model,1,i)??'');
    const g=mj.mj_name2id(model,5,'head'+s.suffix);
    const skull=g<0?null:{x:data.geom_xpos[3*g],y:data.geom_xpos[3*g+1],
      z:data.geom_xpos[3*g+2],r:model.geom_size[3*g]};
    binding={id,names,rest:pose(pack,names.length),player:s.playerBody,
      suffix:s.suffix,root:s.pelvis,skull,crawler:s.crawler,
      canLead:!s.crawler&&fight.arms[0].every(a=>a.hand.g>=0)};
    return who;
  }
  function run({id,seed,motion,defend,lead=''}) {
    const who=select(id),rows=[];
    if(!['','left','right'].includes(lead))throw Error('Unknown lead');
    const preference=binding.canLead&&lead?{...leadModel,side:+(lead==='right')}:undefined;
    const {fight}=lab.body(who);
    let first;
    for(const role of personas.keys()){
      const frames=[],events=[];
      fight.onImpact=(event,side)=>events.push({...event,side});
      const capture=(pack,s,f)=>{
        const v=pack.data.qvel,stats=f.stats();
        frames.push({...pose(pack,binding.names.length),vx:v[s.pxV],vy:v[s.pyV],
          t:pack.data.time,plan:f.choices()[0],fight:stats,up:s.crawler||s.posture().up});
      };
      const scene=approach(who,seed,motion,defend,role);
      const r=lab.run({...scene,capture,lead:preference});
      if(preference&&r.lead!==preference.side)throw Error('Unexpected lead assignment');
      if(frames.length!==Math.round(duration*50)+1||events.reduce((v,e)=>v+e.damage,0)!==r.damage||
         r.maxForce>650.001||r.hands>r.handContacts||r.mouths>r.mouthContacts){
        throw Error('Unverified contact sequence');
      }
      if(!first)first={frame:frames[0],onset:r.onset};
      if(!same(first.frame.pos,frames[0].pos)||!same(first.frame.rot,frames[0].rot)||
          first.onset?.t!==r.onset?.t||r.onset&&!same(first.onset.x.slice(0,32),r.onset.x.slice(0,32))){
        throw Error('Unequal approaches');
      }
      rows.push({role,frames,events,first:r.onset?.t??null,damage:r.damage});
    }
    return {binding,rows,seed,motion,defend,duration};
  }
  return {run,close:()=>lab?.close()};
}
