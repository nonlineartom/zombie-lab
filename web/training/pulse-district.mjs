// Confirm the rhythm in the district including articulated bodies,
// camera exchanges and control input. Validate marks independently
// from six successive position samples, also for the no-rhythm control.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {districtLab} from './hunt-district.mjs';
import {mean,rounded} from './matched.mjs';

const [out='results/district-focus.json',sizes='1000,6000',duration='12',source]=process.argv.slice(2);
const weights=source?JSON.parse(await readFile(source,'utf8')).weights:undefined;
const run=await districtLab();
function chase(config,rhythm){
  const n=config.crowd-23,valid=new Uint8Array(n),history=[],counts=[];
  let prev=0;
  function observe({packet,f,p,transfer}){
    if(transfer)valid[transfer.proxy]=0;
    if(!packet.steps||packet.steps===prev||packet.steps%6)return;
    prev=packet.steps;
    const row={x:f.x.slice(),y:f.y.slice()};
    history.push(row);
    if(history.length>6)history.shift();
    const [a,b,,,c,d]=history;
    let rising=0;
    for(let j=0;j<n;j++){
      const down=f.knockdown[j]>=0;
      if(down)valid[j]=0;
      else if(j!==transfer?.proxy)valid[j]=Math.min(6,valid[j]+1);
      let mark=0;
      if(valid[j]===6){
        const dx=p.x-c.x[j],dy=p.y-c.y[j];
        const vx=5*(d.x[j]-c.x[j]),vy=5*(d.y[j]-c.y[j]),s=Math.hypot(vx,vy);
        const old=Math.hypot(5*(b.x[j]-a.x[j]),5*(b.y[j]-a.y[j]));
        mark=+(s>.48&&s-old>.2&&(vx*dx+vy*dy)/Math.max(.01,Math.hypot(dx,dy))>.27);
      }
      assert.equal((packet.traces[j]>>4)&1,rhythm?mark:0);
      rising+=mark;
    }
    if(history.length===6)counts.push(rising);
  }
  const {last,pose,...result}=run({...config,rhythm,weights,observe});
  assert.ok(counts.length>0&&Math.max(...counts)>0);
  return {last,pose,result:{...result,rhythm,meanRushing:mean(counts),counts}};
}
const report=[];
for(const crowd of sizes.split(',').map(Number)){
  for(const drive of [false,true]){
    const scene={crowd,seconds:+duration,drive,seed:drive?7:81,shuffle:drive?3:0,mix:drive?'wild':'mixed'};
    const regular=chase(scene,false),active=chase(scene,true);
    const distances=Array.from(active.last.x,(x,i)=>Math.hypot(x-regular.last.x[i],active.last.y[i]-regular.last.y[i]));
    // Only compare indexed positions with a fixed roster. The two mobile
    // simulations can exchange different bodies with the solver.
    if(!drive)assert.ok(mean(distances)>.04);
    if(drive&&scene.seconds>=12)assert.ok(active.result.events.length>0&&regular.result.events.length>0);
    report.push({regular:regular.result,active:active.result,...(drive?{}:{meanDistance:mean(distances)})});
    console.log(crowd,drive?'mobile':'static','measured acceleration',regular.result.meanRushing,
      active.result.meanRushing,'handoffs',active.result.events.length);
  }
}
await writeFile(out,JSON.stringify(report,rounded,2)+'\n');
