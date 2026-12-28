// Frame intervals, simulated time and actual submitted geometry. This
// measures the application as a whole, not GPU execution time.
import type { Frame } from './hordeWorld.ts';
import type { buildView } from './hordeView.ts';
type View=Awaited<ReturnType<typeof buildView>>;
type Counters={t:number;sim:number;presented:number;visible:number;draws:number;triangles:number;compact:number;handoffs:number;steer:number};
type Item=Counters & {cost?:Frame['cost']};
// Subtract snapshots to avoid bias from duplicate or skipped video frames.
// Time spent waiting for the renderer or posting messages is excluded.
function tickCosts(sample:Item[]){
  const a=sample.find(x=>x.cost)?.cost,b=sample.at(-1)?.cost;
  if(!a||!b||a.ticks>=b.ticks)return;
  const ticks=b.ticks-a.ticks;
  return {ticks,ms:(b.worker-a.worker)/ticks,net:(b.neural-a.neural)/ticks,
    solve:(b.solve-a.solve)/ticks,flow:(b.crowd-a.crowd)/ticks,over:b.over-a.over};
}
function metrics(sample:Item[]){
  const delta=sample.slice(1).map((r,i)=>r.t-sample[i].t).sort((a,b)=>a-b);
  const q=(p:number)=>delta[Math.max(0,Math.ceil(delta.length*p)-1)];
  const mean=(k:keyof Counters)=>sample.reduce((sum,r)=>sum+r[k],0)/sample.length;
  const last=sample.at(-1)!,wall=(last.t-sample[0].t)*.001;
  const stalled=sample.slice(1).filter((r,i)=>r.presented<=sample[i].presented+1e-7).length;
  return {wall,sim:last.sim-sample[0].sim,stalled,frames:delta.length,fps:delta.length/wall,p50:q(.50),p95:q(.95),p99:q(.99),
    slow:delta.filter(x=>x>34).length,peakVisible:Math.max(...sample.map(r=>r.visible)),visible:mean('visible'),draws:mean('draws'),
    triangles:mean('triangles'),compact:mean('compact'),handoffs:last.handoffs,msFlow:mean('steer'),tick:tickCosts(sample)};
}
type Result={pixels:number;all:ReturnType<typeof metrics>;first:ReturnType<typeof metrics>;final:ReturnType<typeof metrics>};
export function sampleWindow(seconds:number,warm:number,onDone:(result:Result)=>void,progress?:(left:number)=>void){
  const data:Item[]=[];
  let start=0,complete=false;
  return (now:number,view:View,frame:Frame,presented=frame.t)=>{
    if(complete)return;
    if(!start)start=now;
    if(now-start<warm*1000)return;
    const r=view.perf(),m=r.mass;
    data.push({t:now,sim:frame.t,presented,cost:frame.cost,visible:m?.visible??0,draws:r.calls,triangles:r.triangles,
      compact:frame.student?.active??0,handoffs:frame.handoff?.count??0,steer:m?.steer??0});
    const elapsed=(now-data[0].t)*.001;
    if(elapsed<seconds||data.length<10){progress?.(Math.ceil(seconds-elapsed));return}
    complete=true;
    onDone({pixels:r.pixels,all:metrics(data),first:metrics(data.slice(0,Math.ceil(data.length*.5))),
      final:metrics(data.slice(Math.floor(data.length*.5)))});
  };
}
// Only the standalone development harness requests an export.
export function measure(param:URLSearchParams){
  const seconds=Number(param.get('seconds')??20),warm=Number(param.get('warm')??2);
  return sampleWindow(seconds,warm,result=>{
    void fetch('./measure/'+encodeURIComponent(param.get('measure')!),{method:'POST',body:JSON.stringify(result)});
  });
}
