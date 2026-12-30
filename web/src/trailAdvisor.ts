// Optional planning aid for offline crowd experiments. Reading a forecast
// never emits a pulse, overrides a walker or mutates the simulation.
import { linear } from './attentionModel.ts';
import { clearTrail, encodePath, fields, pathFeatures, type Reference, type Trail } from './attentionPath.ts';
import type { CrowdFlow } from './crowdFlow.ts';

export type Forecast = {
  path:Trail;
  gain:number;      // Sum of changes in range for initially sighted walkers
  inward:number;    // Expected inward movement among everyone else
  diverted:number;  // Expected number passing the displacement test
  value:number;
};

export class TrailAdvisor {
  private readonly a:ReturnType<typeof linear>;
  private readonly b:ReturnType<typeof linear>;
  private readonly c:ReturnType<typeof linear>;
  constructor(checkpoint:unknown){
    const d=checkpoint as {schema:number;inputs:string[];outputs:string[];weights:Record<string,unknown>};
    if(d?.schema!==1||JSON.stringify(d.inputs)!==JSON.stringify(pathFeatures)||
       JSON.stringify(d.outputs)!==JSON.stringify(['delta','inward','diverted'])||!d.weights)
      throw Error('Unknown trail forecast schema');
    const w=d.weights;
    this.a=linear(w['0.weight'],w['0.bias'],fields,48,true);
    this.b=linear(w['2.weight'],w['2.bias'],48,32,true);
    this.c=linear(w['4.weight'],w['4.bias'],32,3);
  }

  // Reusable output buffer. Copy values before the next call.
  estimate(v:Float32Array){
    const y=this.c(this.b(this.a(v)));
    y[1]=Math.max(0,y[1])+Math.log1p(Math.exp(-Math.abs(y[1])));
    y[2]=1/(1+Math.exp(-y[2]));
    return y;
  }

  forecast(flow:CrowdFlow,ref:Reference,path:Trail,inwardCost=1):Forecast{
    if(!Number.isFinite(inwardCost)||inwardCost<0)throw Error('Invalid inward cost');
    if(!clearTrail(flow,path)||!Number.isFinite(ref.x)||!Number.isFinite(ref.y))
      throw Error('Invalid or obstructed trail');
    let gain=0,inward=0,diverted=0;
    encodePath(flow,ref,path,(_,v)=>{
      const result=this.estimate(v);
      if(v[0])gain+=result[0];
      else inward+=result[1];
      diverted+=result[2];
    });
    return {path,gain,inward,diverted,value:gain-inwardCost*inward};
  }

  rank(flow:CrowdFlow,ref:Reference,paths:readonly Trail[],inwardCost=1){
    return paths.map(path=>this.forecast(flow,ref,path,inwardCost)).sort((p,q)=>q.value-p.value);
  }
}
