import {liveHunt} from './huntPolicy.ts';
import type {HuntSettings} from './huntView.ts';
import { siegeCast } from './packIntent.ts';
import loadMujoco from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import { Horde, loadCast, type Frame, type Manual, type TickTotals } from './hordeWorld.ts';
import { BodyRamp, type RampFixture } from './bodyRamp.ts';
import { ActiveClimb, type GroupFixture } from './activeClimb.ts';
import { inclineFile, activeFile } from './climbRuns.ts';
import { Incline, type InclineConfig } from './incline.ts';
import { Promotion, type PromotionCamera } from './promotion.ts';

// Keep the full 200 Hz solver off the renderer. Only read-only poses leave the worker.
// Small, bounded batches let play, frame advance and film all use exactly the same world.
let h:Horde;
let pool:Promotion|undefined;
let cost:TickTotals|undefined;
interface Request {
  hunt?:HuntSettings;allCast?:boolean;ambush?:number;
  profile?:boolean;
  ramp?:string;bare?:boolean;
  handoff?:boolean;camera?:PromotionCamera;dense?:boolean;footing?:boolean;attention?:boolean;
  student?:boolean;specialists?:boolean;crowd?:number;fight?:boolean;platform?:boolean;raw?:boolean;variety?:boolean;
  meter?:boolean;reserve?:boolean;profileStyle?:'tuck'|'flow'|'steer';press?:boolean;transfer?:boolean;carry?:boolean;catchHand?:boolean;replant?:boolean;senseFeet?:boolean;field?:boolean;pace?:boolean;rise?:boolean;mixed?:boolean;drive?:boolean;clutch?:boolean;gain?:number;surge?:boolean;sprintOn?:boolean;rigs?:number;siege?:boolean;autoDefense?:boolean;travel?:boolean;swarm?:boolean;waves?:boolean;strain?:import('./wildCrowd.ts').Strain;expanded?:boolean;near?:number;lift?:boolean;pressure?:boolean;brace?:boolean;
  base?:string;seed?:number;scatter?:boolean;steps?:number;manual?:Manual;skip?:number
}
let impacts:NonNullable<Frame['impacts']>=[];
function frame():Frame{
  const f:Frame=h.frame();
  if(pool)f.handoff=pool.frame();
  if(impacts.length){f.impacts=impacts;impacts=[]}
  // Each queued frame needs its own snapshot, including when the browser
  // displays only the last one in a batch.
  if(cost)f.cost={...cost};
  return f;
}
function step(manual?:Manual){
  if(!cost){h.tick(manual);pool?.step();return}
  const start=performance.now();
  h.tick(manual,cost);
  if(pool){
    const before=performance.now();
    pool.step();cost.crowd+=performance.now()-before;
  }
  const elapsed=performance.now()-start;
  cost.worker+=elapsed;cost.ticks++;
  if(elapsed>20)cost.over++;
}
self.onmessage=async ({data:r}:{data:Request})=>{
  try{
    if(r.base){
      const [mj,assets]=await Promise.all([
        loadMujoco({locateFile:(f:string)=>f.endsWith('.wasm')?wasmUrl:f}),
        loadCast(async f=>{const response=await fetch(r.base+f);if(!response.ok)throw Error(f+' could not load');return response.text()},r.allCast)
      ]);
      const slope=inclineFile(r.ramp),group=activeFile(r.ramp);
      if(slope){
        const response=await fetch(new URL('../'+slope+'.json',r.base),{cache:'no-cache'});
        if(!response.ok)throw Error('Could not load the climbing policy');
        const cfg:InclineConfig=await response.json();
        h=new Incline(mj,assets,cfg,!!r.bare);
        r.seed??=cfg.seed;
      }else if(group){
        const load=async(name:string)=>{
          const resp=await fetch(new URL('../'+name+'.json',r.base),{cache:'no-cache'});
          if(!resp.ok)throw Error('Could not load '+name);
          return resp.json();
        };
        const f:GroupFixture=await load(group);
        const [walk,stance]=await Promise.all([load('platform'),load(f.base)]);
        h=new ActiveClimb(mj,assets,f,!!r.bare,walk.weights,stance.weights);
        r.seed??=f.seed;
      }else if(r.ramp){
        const response=await fetch(new URL('../ramps.json',r.base),{cache:'no-cache'});
        if(!response.ok)throw Error('Could not load body ramp fixtures');
        const fixtures:Record<string,RampFixture>=await response.json();
        if(!Object.hasOwn(fixtures,r.ramp))throw Error('Unknown body ramp');
        const fixture=fixtures[r.ramp];
        const loadWeights=async(name:string)=>{
          const res=await fetch(new URL('../'+name+'.json',r.base),{cache:'no-cache'});
          if(!res.ok)throw Error('Could not load '+name+' weights');
          return (await res.json()).weights;
        };
        const [pressure,scramble]=await Promise.all([
          fixture.policy==='pressure'||fixture.policy==='brace'?loadWeights(fixture.policy):undefined,
          fixture.scramble?loadWeights('scramble'):undefined
        ]);
        h=new BodyRamp(mj,assets,fixture,r.bare,{pressure,scramble});
        r.seed??=fixture.seed;
      }else{
        const trial=r.platform?(r.raw?{}:await (await fetch(new URL(r.lift?'../lift.json':'../platform.json',r.base),{cache:'no-cache'})).json()):undefined;
        const sprint=r.surge||r.reserve?await (await fetch(new URL('../teen-surge.json',r.base),{cache:'no-cache'})).json():undefined;
        if(sprint&&r.pace)Object.assign(sprint,await (await fetch(new URL('../teen-pace.json',r.base),{cache:'no-cache'})).json());
        const [specialist,reflex]=await Promise.all([
          r.clutch?(await fetch(new URL(r.replant?'../teen-replant.json':r.catchHand?'../teen-catch.json':r.carry?'../teen-group.json':r.transfer?'../teen-transfer.json':r.rise?'../teen-rise.json':'../teen-step.json',r.base),{cache:'no-cache'})).json():undefined,
          r.drive&&sprint?(await fetch(new URL(r.profileStyle==='steer'?'../teen-steer.json':r.profileStyle==='tuck'?'../teen-tuck.json':r.profileStyle==='flow'?'../teen-flow.json':'../teen-drive.json',r.base),{cache:'no-cache'})).json().then(c=>c.weights):undefined,
        ]);
        const climb=specialist?.layers;
        if(specialist?.aid&&r.brace)trial.weights=[...trial.weights,...specialist.aid];
        if(trial&&r.press)trial.press=true;
        if(trial&&r.field)trial.field=true;
        if(trial&&r.rigs)trial.monitor=true;
        if(trial&&r.dense)trial.dense=true;
        // Optional compact models are independent assets. A failed specialist
        // fetch must leave the family usable and vice versa.
        const optional=(file:string)=>fetch(new URL('../'+file,r.base),{cache:'no-cache'})
          .then(res=>res.ok?res.json():undefined).catch(()=>undefined);
        const [family,extra,rush,dash]=await Promise.all([
          r.student?optional('student.json'):undefined,
          r.student&&r.specialists?optional('specialists.json'):undefined,
          r.hunt?optional('hunt-rush.json'):undefined,
          r.hunt&&r.allCast?optional('hunt-dash.json'):undefined
        ]);
        const student=r.student?[...(family?[family]:[]),...(Array.isArray(extra)?extra:[])]:undefined;
        const pressure=trial&&r.pressure&&!r.raw&&!r.lift?(await (await fetch(new URL(r.brace?'../brace.json':'../pressure.json',r.base))).json()).weights:undefined;
        h=new Horde(mj,siegeCast(assets,r.rigs??0,r.mixed),r.seed!,trial,!!r.fight,r.crowd,r.attention,student,r.footing,r.variety,{ambush:r.ambush,hunt:r.hunt?liveHunt(r.hunt,rush,dash,r.crowd?'district':r.allCast?'cast':r.ambush!==undefined?'ambush':'yard'):undefined,sprint,climb,reflex,reserve:r.reserve,senseFeet:r.senseFeet,siege:r.siege,autoDefense:r.autoDefense,travel:r.travel,swarm:r.swarm,waves:r.waves,strain:r.strain,expanded:r.expanded,near:r.near,pressure,scheduledTouch:true,treads:!!r.crowd});
        if(r.crowd){
          const bank=await fetch(new URL('../promotion.bin',r.base));
          if(!bank.ok)throw Error('Missing promotion.bin');
          pool=new Promotion(h,await bank.arrayBuffer(),r.specialists);
        }
      }
      if(h.hunt&&h.fight&&!h.crowd){
        h.fight.onImpact=(hit,side)=>impacts.push({...hit,side});
      }
      self.postMessage({binding:h.binding()});
    }
    if(h.surge&&r.sprintOn!==undefined)h.surge.enabled=r.sprintOn;
    const frames:Frame[]=[];
    if(!r.profile||r.seed!==undefined)cost=undefined;
    if(r.profile)cost??={ticks:0,worker:0,neural:0,solve:0,crowd:0,over:0};
    if(r.seed!==undefined){
      if(h.hunt&&r.hunt)Object.assign(h.hunt.config,r.hunt);
      impacts=[];
      h.reset(r.seed,r.scatter);
      if(r.meter&&h.burst&&!h.surge?.enabled)h.measureWalk();
      pool?.reset(r.seed);frames.push(frame());
    }
    if(pool?.flow.wild&&r.gain!==undefined)pool.flow.wild.gain=r.gain;
    if(h.intents?.wild&&r.gain!==undefined)h.intents.wild.gain=r.gain;
    pool?.camera(r.camera);
    for(let i=0;i<(r.skip??0);i++)step();
    if(r.skip)impacts=[];
    for(let i=0;i<(r.steps??0);i++) {
      step(r.manual);frames.push(frame());
    }
    self.postMessage({frames},{transfer:frames.flatMap(f=>[f.pos.buffer,f.rot.buffer,...(f.handoff?[f.handoff.packed.buffer,f.handoff.ids.buffer,...(f.handoff.signals?[f.handoff.signals.buffer]:[]),...(f.handoff.traces?[f.handoff.traces.buffer]:[]),...(f.handoff.run?[f.handoff.run.buffer]:[])]:[])])});
  }catch(e){self.postMessage({error:String(e)})}
};
