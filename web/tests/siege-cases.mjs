import {Horde} from '../src/hordeWorld.ts';
import {siegeCast} from '../src/packIntent.ts';
import {checkStart,checkEnd} from '../training/siege.mjs';
const trials={
  push:{strain:'cell67',seed:3911767},
  stack:{strain:'cell66',seed:2231284,brace:true},
  lift:{strain:'mix',seed:3453730,brace:true},
  pile:{strain:'stampede',seed:4471590,brace:true,rigs:23},
  surge:{strain:'cell66',seed:3708195,surge:true},
  run:{strain:'tangle',seed:3453730,surge:true,rigs:23},
  walk:{strain:'tangle',seed:3453730,surge:true,rigs:23,sprintOn:false},
  contact:{strain:'stampede',seed:9311601,surge:true,drive:true,dense:false,field:true,rigs:23},
  off:{strain:'stampede',seed:9311601,surge:true,drive:true,dense:false,field:true,rigs:23,sprintOn:false},
  fever:{strain:'fever',seed:9296743,surge:true,drive:true,dense:false,field:true,rigs:23},
  charge:{strain:'cell66',seed:9296743,surge:true,drive:true,pace:true,dense:false,field:true,rigs:23},
  glance:{strain:'cell66',seed:9296743,surge:true,drive:true,pace:true,dense:false,field:true,rigs:23,sprintOn:false},
  rise:{strain:'tangle',seed:20197917,brace:true,rigs:23,mixed:true,clutch:true,rise:true},
  vault:{strain:'tangle',seed:20197917,brace:true,rigs:23,mixed:true,clutch:true},
  steer:{strain:'cell42',seed:31274193,surge:true,drive:true,pace:true,dense:false,field:true,profileStyle:'steer',rigs:23},
  tuck:{strain:'cell42',seed:31213645,surge:true,drive:true,pace:true,dense:false,field:true,profileStyle:'tuck',rigs:23},
  flow:{strain:'stampede',seed:31032001,surge:true,drive:true,pace:true,dense:false,field:true,profileStyle:'flow',rigs:23},
  breakaway:{strain:'cell42',seed:31107686,surge:true,drive:true,pace:true,dense:false,field:true,rigs:47},
  cluster:{strain:'fever',seed:4013553,brace:true,press:true,rigs:47,dense:false,senseFeet:true},
  wave:{strain:'draw',seed:4420697,brace:true,rigs:23,mixed:true,clutch:true,senseFeet:true,transfer:true,profileStyle:'flow',burst:true,meter:true},
  waveWalk:{strain:'draw',seed:4420697,brace:true,rigs:23,mixed:true,clutch:true,senseFeet:true,transfer:true,profileStyle:'flow',meter:true},
  launch:{strain:'tangle',seed:20197917,brace:true,rigs:23,mixed:true,clutch:true,transfer:true,burst:true},
  wedge:{strain:'tangle',seed:4420697,brace:true,rigs:47,press:true,senseFeet:true,dense:false},
  trial:{strain:'stampede',seed:4420697,brace:true,rigs:23,senseFeet:true,mixed:true},
  roam:{strain:'cell59',seed:4420697,brace:true,rigs:23,senseFeet:true,mixed:true},
  dash:{strain:'cell66',seed:31137960,surge:true,drive:true,pace:true,dense:false,field:true,rigs:23},
  replant:{strain:'tangle',seed:20197917,brace:true,rigs:23,mixed:true,clutch:true,carry:true,catchHand:true,replant:true},
  catch:{strain:'tangle',seed:20197917,brace:true,rigs:23,mixed:true,clutch:true,carry:true,catchHand:true},
  relay:{strain:'tangle',seed:20197917,brace:true,rigs:23,mixed:true,clutch:true,transfer:true},
  carry:{strain:'tangle',seed:20197917,brace:true,rigs:23,mixed:true,clutch:true,carry:true},
  toes:{strain:'fever',seed:4013553,brace:true,rigs:23,senseFeet:true},
  floor:{strain:'tangle',seed:20197917,brace:true,rigs:23,mixed:true},
  control:{seed:22133,dense:false,siege:false}
};
export async function siegeCase(code,mj,assets,read,length){
  if(!Object.hasOwn(trials,code))throw Error(code);
  const r={platform:true,rigs:11,dense:true,siege:true,sprintOn:true,...trials[code]};
  if(!r.surge){
    r.reserve=true;r.sprintOn=!!r.burst;r.drive=r.pace=true;
  }
  r.pressure=r.brace;r.lift=!r.brace;
  const platform=await read(r.lift?'lift':'platform');
  const climbing=r.clutch?await read(r.replant?'teen-replant':r.catchHand?'teen-catch':r.carry?'teen-group':r.transfer?'teen-transfer':r.rise?'teen-rise':'teen-step'):undefined;
  if(climbing?.aid)platform.weights.push(...climbing.aid);
  const h=new Horde(mj,siegeCast(assets,r.rigs,r.mixed),r.seed,{...platform,monitor:true,dense:r.dense,field:r.field,press:r.press},false,0,false,undefined,false,false,
    {scheduledTouch:true,strain:r.strain,siege:r.siege,pressure:r.brace?(await read('brace')).weights:undefined,
     reserve:r.reserve,sprint:r.surge||r.reserve?{...await read('teen-surge'),...r.pace?await read('teen-pace'):{}}:undefined,reflex:r.drive?(await read(r.profileStyle?'teen-'+r.profileStyle:'teen-drive')).weights:undefined,
     senseFeet:r.senseFeet,climb:climbing?.layers});
  const poses=[],loads=[];
  try{
    if(h.surge)h.surge.enabled=r.sprintOn;
    h.reset(r.seed);checkStart(h);
    if(r.meter&&!r.sprintOn)h.measureWalk();
    for(let t=0;t<=length;t++){
      const f=h.frame();
      poses.push(...f.pos,...f.rot);
      loads.push([f.trial.stack,f.surge??null]);
      if(t<length)h.tick();
    }
    checkEnd(h);
    return {request:r,seed:r.seed,expected:Float32Array.from(poses),loads,hit:h.trial.strike?.t};
  }finally{h.dispose()}
}
