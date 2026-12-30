// One shared embedding per comparison. The readout sees a sum over up to
// six completed encounters, plus the listener's current social evidence.
import {linear} from './attentionModel.ts';

export const HISTORY=6;
export const WIDTH=12;
const fields=['comparable','tone','roughness','cadence','separation','age','empty','confirmed'];
const context=['plasticity','calls','social','support'];
const outputs=['investigateDelta','signalDelta','expectedReturn'];

export class RecallNet {
  private readonly p1:ReturnType<typeof linear>;
  private readonly p2:ReturnType<typeof linear>;
  private readonly v1:ReturnType<typeof linear>;
  private readonly v2:ReturnType<typeof linear>;
  private readonly v3:ReturnType<typeof linear>;
  readonly comparison=new Float32Array(fields.length);
  private readonly g1:ReturnType<typeof linear>;
  private readonly g2:ReturnType<typeof linear>;
  private readonly context=new Float32Array(3);

  constructor(data:unknown){
    const d=data as {schema:number;slots:number;pair:unknown;context:unknown;
      outputs:unknown;weights:Record<string,unknown>};
    if(d?.schema!==2||d.slots!==HISTORY||!d.weights||
      JSON.stringify([d.pair,d.context,d.outputs])!==JSON.stringify([fields,context,outputs]))
      throw Error('Unknown recall schema');
    const w=d.weights;
    this.p1=linear(w['pair.0.weight'],w['pair.0.bias'],fields.length,24,true);
    this.p2=linear(w['pair.2.weight'],w['pair.2.bias'],24,WIDTH,true);
    this.v1=linear(w['value.0.weight'],w['value.0.bias'],WIDTH,32,true);
    this.v2=linear(w['value.2.weight'],w['value.2.bias'],32,20,true);
    this.g1=linear(w['gate.0.weight'],w['gate.0.bias'],3,12,true);
    this.g2=linear(w['gate.2.weight'],w['gate.2.bias'],12,2);
    this.v3=linear(w['value.4.weight'],w['value.4.bias'],20,outputs.length);
  }

  accumulate(summary:Float32Array){
    const row=this.p2(this.p1(this.comparison));
    for(let i=0;i<WIDTH;i++)summary[i]+=row[i];
  }

  // Synchronous scratch result. Callers consume it before the next score.
  score(summary:Float32Array,plasticity:number,calls:number,social:number,support:number){
    const logits=this.v3(this.v2(this.v1(summary)));
    const peak=Math.max(logits[0],logits[1],logits[2]);
    const other=Math.exp(logits[0]-peak),good=Math.exp(logits[1]-peak),bad=Math.exp(logits[2]-peak);
    const score=(good-bad)/(other+good+bad);
    const x=this.context;x[0]=calls;x[1]=social;x[2]=support;
    const gates=this.g2(this.g1(x));
    logits[0]=score*plasticity*gates[0];logits[1]=score*plasticity*gates[1];
    logits[2]=score;
    return logits;
  }
}
