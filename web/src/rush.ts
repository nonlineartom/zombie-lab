import type {Actor,Motion} from './hordeWorld.ts';
import type {PhysicalHunt} from './huntPhysical.ts';
import type {Sim} from './sim.ts';
import {Policy,type PolicyBundle} from './policy.ts';
import {createFastPolicy} from './fastPolicy.ts';

const clip=(v:number)=>Math.max(0,Math.min(1,v));
type Rig={id:string;policy:Policy};
type Runner={engine:ReturnType<typeof createFastPolicy>;top:number;bundle:PolicyBundle;source:string};
const stamp=(b:PolicyBundle,id:string)=>(b.meta.model_sha256 as Record<string,string>|undefined)?.[id];
function runner(bundle:PolicyBundle,terrain:boolean):Runner{
  const policy=new Policy(bundle);
  const id=bundle.policy_id;
  const source=terrain?(id==='hunt_rush11'?'engine_humanoid11':id==='hunt_dash'?'cast2_people5':''):(id==='hunt_rush'?'family_preview':'');
  if(!source||bundle.meta.assist_level!==0||
    (bundle.terrain??0)!==(terrain?51:0)||bundle.obs_version!==2||
    bundle.obs_dim!==(terrain?168:117)||bundle.act_dim!==26||
    !bundle.context||!bundle.test_vectors.length||!(policy.selfTest()<2e-4))throw Error('Invalid pursuit policy');
  const top=Math.min(bundle.context.trained.speed[1],bundle.speed_cmd);
  if(!(Number.isFinite(top)&&top>0))throw Error('Invalid pursuit speed');
  return {engine:createFastPolicy(policy),top,bundle,source};
}
function compatible(a:Runner,{id,policy:{bundle:b}}:Rig){
  const w=a.bundle;
  return b.policy_id===a.source&&stamp(b,id)&&stamp(b,id)===stamp(w,id)&&
    w.bodies?.includes(id)&&b.action_filter===w.action_filter&&
    b.context?.layout.join(',')===w.context?.layout.join(',')&&
    b.obs_dim===w.obs_dim&&b.act_dim===w.act_dim&&(b.terrain??0)===(w.terrain??0)&&
    b.tone===w.tone&&b.stoop===w.stoop&&b.stun===w.stun&&b.feeble===w.feeble&&
    b.vig_muscle===w.vig_muscle&&b.limp_flex===w.limp_flex;
}

// Warm-started PPO actors for two groups with different observation layouts.
// An open forward approach can use a burst. Leave grips, falls, hard turns
// and the last two metres to the ordinary gait and close attack policies.
export class Rush {
  private readonly runners:(Runner|undefined)[];
  readonly capable:Uint8Array;
  readonly blend:Float32Array;
  constructor(rigs:Rig[],flat?:PolicyBundle,terrain?:PolicyBundle,extraTerrain?:PolicyBundle){
    const pool:Runner[]=[];
    if(flat)pool.push(runner(flat,false));
    if(terrain)pool.push(runner(terrain,true));
    if(extraTerrain)pool.push(runner(extraTerrain,true));
    this.runners=rigs.map(r=>pool.find(a=>compatible(a,r)));
    this.blend=new Float32Array(rigs.length);
    this.capable=Uint8Array.from(this.runners,x=>+!!x);
  }
  run(i:number,z:Sim,a:Actor,p:Motion,m:PhysicalHunt,obs:Float32Array,action:Float32Array){
    const net=this.runners[i];
    if(!net||m.roles[i]!==1||!a.up||a.touching||a.supported||z.out>0||obs[105]<=0){
      this.blend[i]=0;return;
    }
    const dist=Math.hypot(a.x-p.x,a.y-p.y);
    const open=clip((dist-1.96)/1.32)*clip((obs[98]-.44)*2.4)*clip((.18-m.risk[i])*10);
    const demand=clip((m.effort[i]-.48)*3.2)*clip((obs[105]/z.speedScale-.53)*2.4);
    const gate=this.blend[i]=Math.min(open*demand,this.blend[i]+.085);
    if(gate<.02)return;
    // Use the exact same observation and change only the speed channel.
    // Taking a second observation could update muscle tone twice.
    const original=obs[105];
    obs[105]=Math.min(net.top,1.38+.53*demand)*z.speedScale;
    const quick=net.engine.act(obs);
    obs[105]=original;
    for(let j=0;j<action.length;j++)action[j]+=gate*(quick[j]-action[j]);
  }
}
