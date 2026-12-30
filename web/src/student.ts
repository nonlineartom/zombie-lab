// Each smaller, behaviour-cloned copy is paired to its own original model.
// Originals always own falls, recovery, close contact and unknown rigs.
import { Policy, type PolicyBundle } from './policy.ts';
import { createFastPolicy } from './fastPolicy.ts';
import type { Sim } from './sim.ts';

type Engine = ReturnType<typeof createFastPolicy>;
const weightsOK = (a:number[],b:number[])=>a.length===b.length && a.every((x,i)=>x===b[i]);

// Refuse a stale student if the teacher changes, even when shapes still match.
function compatible(teacher:PolicyBundle,student:PolicyBundle) {
  return (student.meta?.distillation as {teacher?:string}|undefined)?.teacher===teacher.policy_id
    && student.meta?.teacher===teacher.meta?.checkpoint
    && (!student.meta.teacher_exported || student.meta.teacher_exported===teacher.meta.exported)
    && typeof student.meta?.teacher==='string' && student.meta.distillation!=null
    && student.policy_id.startsWith('student_') && student.activation===teacher.activation
    && student.obs_dim===teacher.obs_dim && student.act_dim===teacher.act_dim
    && student.obs_version===teacher.obs_version && student.obs_clip===teacher.obs_clip
    && student.spec_version===teacher.spec_version && student.action_filter===teacher.action_filter
    && weightsOK(teacher.obs_mean,student.obs_mean) && weightsOK(teacher.obs_std,student.obs_std)
    && student.context?.layout.join(',')===teacher.context?.layout.join(',')
    && student.bodies?.join(',')===teacher.bodies?.join(',')
    && student.test_vectors.length>=1 && student.test_vectors.every(v=>
      v.obs.length===student.obs_dim && v.action.length===student.act_dim)
    && student.layers.length===3 && student.layers.every((l,i)=>l.in===(i?student.layers[i-1].out:student.obs_dim)
      && Number.isInteger(l.out) && l.out>=1 && (i===2?l.out===student.act_dim:l.out<=teacher.layers[i].out));
}

export class StudentSelector {
  private readonly teacher:Engine[];
  private readonly sims:Sim[];
  private readonly ready:Uint8Array;
  private readonly chest:Int32Array;
  private readonly students:(Engine|undefined)[];
  private readonly hold:Uint8Array;
  private readonly margin:Uint8Array;
  private failed=false;
  private decisions=0;
  private compact=0;
  private switches=0;
  private active=0;
  private eligible=0;

  constructor(sims:Sim[], policies:Policy[], bundles?:PolicyBundle|readonly PolicyBundle[]) {
    if(policies.length!==sims.length)throw Error('Expected one original policy per body');
    this.sims=sims;
    this.teacher=policies.map(createFastPolicy);
    const n=sims.length;
    this.ready=new Uint8Array(n);
    this.students=Array(n).fill(undefined);
    this.hold=new Uint8Array(n);
    // The specialist walkers have unusual reach or asymmetric balance.
    // Allow their full controllers an extra metre to prepare for impact.
    this.margin=Uint8Array.from(policies,(p,i)=>p.id==='family_preview'||sims[i].crawler?0:1);
    this.chest=new Int32Array(n);
    for(const bundle of !bundles?[]:Array.isArray(bundles)?bundles:[bundles]){
      try {
        const original=policies.find(p=>p.id===bundle.meta?.distillation?.teacher);
        if(!original||!compatible(original.bundle,bundle))throw Error('Incompatible student');
        const policy=new Policy(bundle);
        if(!(policy.selfTest()<1e-3))throw Error('Student validation failed');
        const engine=createFastPolicy(policy);
        for(const [i,s] of sims.entries()){
          if(this.students[i])continue;
          if(policies[i]!==original && !compatible(policies[i].bundle,bundle))continue;
          const chest=s.mj.mj_name2id(s.model,1,'chest'+s.suffix);
          if(chest<0 || s.obsDim!==bundle.obs_dim || s.nAct!==bundle.act_dim)continue;
          this.chest[i]=9*chest+8;
          this.students[i]=engine;this.eligible++;
        }
      }catch{
        this.failed=true;
      }
    }
    this.reset();
  }
  private disable(engine:Engine){
    this.failed=true;
    for(let i=0;i<this.students.length;i++)if(this.students[i]===engine){
      this.students[i]=undefined;this.eligible--;this.active-=this.ready[i];this.ready[i]=0;
    }
  }

  reset(){
    this.ready.fill(0);this.hold.fill(0);
    this.active=this.decisions=this.compact=this.switches=0;
  }
  // Call for each participant in a new contact, excluding ground support.
  // Keep the full net for a further 0.4 s after the last collision.
  contact(i:number){
    if(i>=0&&i<this.hold.length)this.hold[i]=20;
  }
  private clear(i:number,ob:Float32Array,report?:{x:number;y:number}){
    if(this.hold[i]){this.hold[i]--;return false}
    const s=this.sims[i],q=s.data.qpos as Float64Array;
    // Use the observed range, never a routing waypoint or a hidden player's range.
    const x=q[s.rootQ]-(report?.x??q[s.pxQ]),y=q[s.rootQ+1]-(report?.y??q[s.pyQ]);
    const range=(this.ready[i]?2.2:3)+this.margin[i];
    if(x*x+y*y<range*range)return false;
    const upright=(s.data.xmat as Float64Array)[this.chest[i]];
    // These rigs stoop even in stable walking. Across the six bodies the
    // chest up-axis cosine at the 1st percentile of a flat walk was .61–.70.
    // The crawler's usual orientation is horizontal. Require its own belly
    // posture (below), and reject rolls or an elevated root.
    const unstable=s.crawler?Math.abs(ob[1])>.45||ob[3]>.55:upright<.55||ob[2]>-.83;
    if(s.out>0 || s.stirring || s.groundZ>.01 || unstable
        || Math.abs(ob[6])>1.35 || ob[7]**2+ob[8]**2+ob[9]**2>1.2 || !s.posture().up){
      this.hold[i]=10;return false;
    }
    return true;
  }
  act(i:number,obs:Float32Array,report?:{x:number;y:number}):Float32Array{
    this.decisions++;
    const engine=this.students[i],compact=engine&&this.clear(i,obs,report)?1:0;
    if(this.ready[i]!==compact){
      this.switches++;this.active+=compact-this.ready[i];this.ready[i]=compact;
    }
    if(compact&&engine){
      try{
        const a=engine.act(obs);
        if(a.every(Number.isFinite)){this.compact++;return a}
      }catch{ /* Fall through to the original network for this very step. */ }
      this.disable(engine);
    }
    return this.teacher[i].act(obs);
  }
  stats(){
    let mask=0;
    for(let i=0;i<this.ready.length&&i<32;i++)if(this.ready[i])mask|=1<<i;
    return {active:this.active,mask,eligible:this.eligible,decisions:this.decisions,
      compact:this.compact,switches:this.switches,failed:this.failed};
  }
}
