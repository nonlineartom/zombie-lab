import type {Actor,Motion} from './hordeWorld.ts';
import type {PhysicalHunt} from './huntPhysical.ts';
import type {Sim} from './sim.ts';
import {Policy,type PolicyBundle} from './policy.ts';
import {createFastPolicy} from './fastPolicy.ts';

const clip=(v:number)=>Math.max(0,Math.min(1,v));
type Rig={id:string;policy:Policy};

// Warm-started PPO actor. Supervises only a fast runner's open, forward
// strides. The ordinary policy always handles a grip, a fall or a hard turn.
export class Rush {
  private readonly engine:ReturnType<typeof createFastPolicy>;
  private readonly capable:Uint8Array;
  readonly blend:Float32Array;
  private readonly top:number;
  constructor(rigs:Rig[],bundle:PolicyBundle){
    const stamp=(b:PolicyBundle,id:string)=>(b.meta.model_sha256 as Record<string,string>|undefined)?.[id];
    const policy=new Policy(bundle);
    if(bundle.policy_id!=='hunt_rush'||bundle.meta.assist_level!==0||bundle.terrain||
      bundle.obs_version!==2||bundle.obs_dim!==117||bundle.act_dim!==26||
      !bundle.context||!bundle.test_vectors.length||!(policy.selfTest()<2e-4))throw Error('Invalid pursuit policy');
    this.top=Math.min(bundle.context.trained.speed[1],bundle.speed_cmd);
    this.engine=createFastPolicy(policy);
    this.blend=new Float32Array(rigs.length);
    this.capable=Uint8Array.from(rigs.map(({id,policy:{bundle:b}})=>+!!(
      b.policy_id==='family_preview'&&stamp(b,id)&&stamp(b,id)===stamp(bundle,id)&&
      bundle.bodies?.includes(id)&&b.action_filter===bundle.action_filter&&
      b.context?.layout.join(',')===bundle.context?.layout.join(',')&&
      b.obs_dim===bundle.obs_dim&&b.act_dim===bundle.act_dim)));
  }
  run(i:number,z:Sim,a:Actor,p:Motion,m:PhysicalHunt,obs:Float32Array,action:Float32Array){
    if(!this.capable[i]||m.roles[i]!==1||!a.up||a.touching||a.supported||z.out>0||obs[105]<=0){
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
    obs[105]=Math.min(this.top,1.38+.53*demand)*z.speedScale;
    const quick=this.engine.act(obs);
    obs[105]=original;
    for(let j=0;j<action.length;j++)action[j]+=gate*(quick[j]-action[j]);
  }
}
