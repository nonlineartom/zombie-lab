import {windowInputs,pulseChoices,type DecideRush} from './rushWindow.ts';

export const windowHeads=['fall','down','rush','linked','reach','touch','advance'] as const;
const heads=windowHeads.length,inputSize=windowInputs+26,outputSize=heads*pulseChoices.length;
export const windowSize=(inputSize+1)*64+(64+1)*40+(40+1)*outputSize;
export interface WindowModel{
  name:'rush-window';heads:readonly string[];roster:readonly string[];
  layouts:number;limited:boolean;
  center:readonly number[];gain:readonly number[];
  gates:readonly number[];weights:readonly number[];
}

// A shared expectation, a contrast between ordinary and rhythmic pursuit,
// then a smaller contrast between easing off gently and the full swing.
const basis=[[1,-.70,0],[1,.35,-.30],[1,.35,.30]] as const;
export class WindowNet{
  private readonly index=new Map<string,number>();
  private readonly w:Float32Array;
  private readonly center:Float32Array;
  private readonly gain:Float32Array;
  private readonly x=new Float32Array(inputSize);
  private readonly h=new Float32Array(64);
  private readonly z=new Float32Array(40);
  private readonly v=new Float32Array(outputSize);
  private readonly y=new Float32Array(outputSize);
  constructor(model:WindowModel){
    if(model.name!=='rush-window'||model.heads.join('/')!==windowHeads.join('/')||
       model.roster.length!==26||new Set(model.roster).size!==26||
       model.weights.length!==windowSize||model.center.length!==windowInputs||
       model.gain.length!==windowInputs||model.gates.length!==36||
       !model.weights.every(Number.isFinite)||!model.center.every(Number.isFinite)||
       !model.gain.every(g=>g>0&&Number.isFinite(g))||!model.gates.every(Number.isFinite))
      throw Error('Invalid rush window network');
    model.roster.forEach((id,i)=>this.index.set(id,i+windowInputs));
    this.w=Float32Array.from(model.weights);
    this.center=Float32Array.from(model.center);this.gain=Float32Array.from(model.gain);
  }
  private layer(x:Float32Array,y:Float32Array,p:number,last=false){
    const b=p+x.length*y.length,w=this.w;
    for(let i=0;i<y.length;i++){
      let a=w[b+i];
      for(let j=0;j<x.length;j++)a+=x[j]*w[p++];
      y[i]=last?a:Math.tanh(a);
    }
    return b+y.length;
  }
  // Returned storage is reused. The model cannot change physics or
  // speed limits. Its predictions are consumed only at an opening.
  predict(id:string,state:Float32Array){
    const slot=this.index.get(id);
    if(slot===undefined||state.length!==windowInputs)throw Error('Unknown rush window input');
    const {x,h,z,v,y}=this;
    for(let i=0;i<windowInputs;i++)x[i]=Math.max(-5,Math.min(5,(state[i]-this.center[i])*this.gain[i]));
    x.fill(0,windowInputs);x[slot]=1;
    const offset=this.layer(x,h,0);
    const output=this.layer(h,z,offset);
    this.layer(z,v,output,true);
    for(let a=0;a<3;a++){
      const k=basis[a];
      for(let j=0;j<heads;j++){
        const t=v[j]+k[1]*v[j+heads]+k[2]*v[j+heads*2];
        y[a*heads+j]=j===heads-1?t:1/(1+Math.exp(-t));
      }
    }
    return y;
  }
}

export interface WindowRule{
  risk:number;cost:number;minGain:number;near:boolean;
}
export function selectRush(y:Float32Array,s:WindowRule){
  // Weigh the expected effect of changing pace against ordinary pursuit.
  // Also discourage joining in precarious stances, even when every
  // candidate has a similar predicted probability of falling.
  let best=s.minGain,action=0;
  for(let a=1;a<3;a++){
    const b=a*heads;
    const progress=.46*(y[b+6]-y[6])+.3*(y[b+4]-y[4])+.15*(y[b+5]-y[5]);
    const group=.5*(y[b+2]-y[2])+2*(y[b+3]-y[3]);
    const risk=y[b]+.35*y[b+1],delta=risk-y[0]-.35*y[1];
    const score=progress+group-s.risk*delta-s.cost*risk*(a===1?.68:1);
    if(score>best){best=score;action=a}
  }
  return action;
}
export function learnedChoice(estimate:WindowNet,rule:WindowRule):DecideRush{
  if(![rule.risk,rule.cost,rule.minGain].every(v=>v>=0&&Number.isFinite(v))||typeof rule.near!=='boolean')
    throw Error('Invalid choice profile');
  return (i,id,x)=>rule.near&&!x[57]?0:selectRush(estimate.predict(id,x),rule);
}

// All rules act at the same decision times. Even the fixed alternatives
// retain the ordinary local forecast, traffic cap and 200 ms withdrawal.
export type FixedRush='always'|'gentle'|'nearby'|'flock'|'careful';
export type WindowPolicy={fixed:FixedRush}|{model:WindowModel;rule:WindowRule};

export function windowChoice(policy:WindowPolicy):DecideRush{
  if('model' in policy)return learnedChoice(new WindowNet(policy.model),policy.rule);
  switch(policy.fixed){
    case 'always':return ()=>2;
    case 'gentle':return ()=>1;
    case 'nearby':return (i,id,x)=>x[57]>0?2:0;
    case 'flock':return (i,id,x)=>x[57]>0?1:0;
    case 'careful':return (i,id,x)=>x[57]>0&&x[32]<.085&&x[34]<.12?1:0;
    default:throw Error('Unknown rush rule');
  }
}
