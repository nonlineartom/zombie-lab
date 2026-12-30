// Optional preference for investigating sounds likely to recur. It has no
// access to a listener's name, true source data or other walkers' histories.
import {linear} from './attentionModel.ts';
import {HISTORY} from './recallNet.ts';

const features=['comparable','tone','roughness','cadence','separation','age'];
const context=['excitability','calls','social','level','moving','recent','checked'];
const outputs=['approach','signal','renewal'];

export class RenewalNet {
  private readonly p1:ReturnType<typeof linear>;
  private readonly p2:ReturnType<typeof linear>;
  private readonly r1:ReturnType<typeof linear>;
  private readonly r2:ReturnType<typeof linear>;
  private readonly r3:ReturnType<typeof linear>;
  private readonly v1:ReturnType<typeof linear>;
  private readonly v2:ReturnType<typeof linear>;
  private readonly x=new Float32Array(5);
  private readonly pool=new Float32Array(10);

  constructor(data:unknown){
    const d=data as {schema:number;slots:number;pair:unknown;context:unknown;
      outputs:unknown;weights:Record<string,unknown>};
    if(d?.schema!==1||d.slots!==HISTORY||!d.weights||
      JSON.stringify([d.pair,d.context,d.outputs])!==JSON.stringify([features,context,outputs]))
      throw Error('Unknown renewal schema');
    const w=d.weights;
    this.p1=linear(w['pair.0.weight'],w['pair.0.bias'],6,20,true);
    this.p2=linear(w['pair.2.weight'],w['pair.2.bias'],20,10,true);
    this.r1=linear(w['renew.0.weight'],w['renew.0.bias'],10,24,true);
    this.r2=linear(w['renew.2.weight'],w['renew.2.bias'],24,12,true);
    this.r3=linear(w['renew.4.weight'],w['renew.4.bias'],12,1);
    this.v1=linear(w['value.0.weight'],w['value.0.bias'],5,20,true);
    this.v2=linear(w['value.2.weight'],w['value.2.bias'],20,3);
  }

  // Synchronous scratch space. Evaluate once at the start of a new bout.
  begin(){this.pool.fill(0)}
  accumulate(pair:Float32Array){
    const z=this.p2(this.p1(pair));
    for(let i=0;i<this.pool.length;i++)this.pool[i]+=z[i];
  }
  probability(){
    return 1/(1+Math.exp(-this.r3(this.r2(this.r1(this.pool)))[0]));
  }

  score(probability:number,affinity:number,calls:number,social:number,
        level:number,moving:number,recent:number,checked:number){
    const x=this.x;
    x[0]=calls;x[1]=level;x[2]=moving;x[3]=recent;x[4]=checked;
    const y=this.v2(this.v1(x));
    y[0]=probability*(affinity*y[0]+calls*social*y[1]);
    y[1]=probability*affinity*y[2];y[2]=probability;
    return y;
  }
}
