// PyTorch export for local attention. Inference uses caller-owned per-track
// memory. The arrays on this object are scratch space for one synchronous run.
export const profiles = ['obsessive','impulsive','social','suspicious','instigator'] as const;
export type Profile = typeof profiles[number];
export const HIDDEN = 12;
const obs = ['pulse','level','pair','speed','alignment','checked'];
const state = ['credible','novel','recent','rejected','moving'];
const features = [...state,'level','distance','direct','neighbours','support','continuing',
  'confidence','range','seen','pressure','pace','urgency'];
const sigmoid = (v:number) => 1 / (1 + Math.exp(-v));

type Layer = (x:Float32Array, offset?:number) => Float32Array;

function object(value:unknown):Record<string,unknown>{
  if(!value || typeof value!=='object')throw Error('Invalid attention export');
  return value as Record<string,unknown>;
}

export function linear(weights:unknown, bias:unknown, n:number, m:number, silu=false):Layer{
  if(!Array.isArray(weights)||weights.length!==m||!weights.every(row=>
    Array.isArray(row)&&row.length===n&&row.every(Number.isFinite))||
    !Array.isArray(bias)||bias.length!==m||!bias.every(Number.isFinite))
    throw Error('Invalid attention layer');
  const w=new Float32Array(weights.flat()),b=new Float32Array(bias),y=new Float32Array(m);
  if(!w.every(Number.isFinite)||!b.every(Number.isFinite))throw Error('Invalid attention weights');
  return (x,offset=0)=>{
    for(let i=0,k=0;i<m;i++){
      let v=b[i];
      for(let j=0;j<n;j++)v+=x[offset+j]*w[k++];
      y[i]=silu?v*sigmoid(v):v;
    }
    return y;
  };
}

export class AttentionModel {
  readonly sensor=new Float32Array(obs.length);
  readonly input=new Float32Array(features.length);
  private readonly ih:Layer;
  private readonly hh:Layer;
  private readonly read:Layer;
  private readonly first:Layer;
  private readonly second:Layer;
  private readonly final:Layer;

  constructor(data:unknown){
    const d=object(data),m=object(d.memory),p=object(d.policy);
    if(d.schema!==1 || JSON.stringify([d.profiles,d.obs,d.state,d.features])!==
      JSON.stringify([profiles,obs,state,features]))throw Error('Unknown attention schema');
    this.ih=linear(m['gru.weight_ih_l0'],m['gru.bias_ih_l0'],obs.length,HIDDEN*3);
    this.hh=linear(m['gru.weight_hh_l0'],m['gru.bias_hh_l0'],HIDDEN,HIDDEN*3);
    this.read=linear(m['read.weight'],m['read.bias'],HIDDEN,state.length);
    this.first=linear(p['0.weight'],p['0.bias'],features.length,40,true);
    this.second=linear(p['2.weight'],p['2.bias'],40,24,true);
    this.final=linear(p['4.weight'],p['4.bias'],24,10);
  }

  observe(h:Float32Array,offset=0){
    const x=this.ih(this.sensor),y=this.hh(h,offset);
    // PyTorch GRU order is reset, update, proposal. The reset gate acts
    // after the recurrent affine transform including its bias.
    for(let i=0;i<HIDDEN;i++){
      const r=sigmoid(x[i]+y[i]),z=sigmoid(x[HIDDEN+i]+y[HIDDEN+i]);
      const candidate=Math.tanh(x[2*HIDDEN+i]+r*y[2*HIDDEN+i]);
      h[offset+i]=candidate+z*(h[offset+i]-candidate);
    }
    const out=this.read(h,offset);
    for(let i=0;i<out.length;i++)out[i]=sigmoid(out[i]);
    return out;
  }

  // Columns 0..4 are advantages over staying, 5..9 are call values.
  score(){return this.final(this.second(this.first(this.input)))}
}
