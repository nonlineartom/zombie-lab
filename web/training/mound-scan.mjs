// Independent starts only. No episode can change a pose, position, direction
// or speed once it has begun. Score by support, ascent, foot on box and impact.
import {moundLab} from './mound.mjs';
import {writeFile,readFile} from 'node:fs/promises';
const [name,definition,n='35',seed='4192']=process.argv.slice(2);
const folder=new URL('../../evidence/mound/',import.meta.url),base=JSON.parse(definition);
let r=Number(seed);
const rand=()=>((r=(Math.imul(1664525,r)+1013904223)>>>0)/4294967296);
const p=JSON.parse(await readFile(new URL(base.bank+'.json',folder),'utf8'));
const start=Math.min(...p.geoms.flatMap(g=>[g.a[0]-g.r,(g.b||g.a)[0]-g.r]));
const rigs=base.ids||[8,6,3,9,5,0,7,1,2];
const best={score:-1e9},rows=[];
for(const id of rigs){
  const {run,h}=await moundLab({...base,id});let top=-1e9;
  try{
    for(let i=0;i<Number(n);i++){
      const o={h:base.h,bank:base.bank,id,seed:(rand()*1e9)|0,x:Math.max(-9.4,start-.55-1.8*rand()),y:(rand()-.5)*1.22,
        playerX:.60+rand()*.77,playerY:(rand()-.5)*.68,speed:.75+.7*rand(),yaw:(rand()-.5)*.44,ground:true,
        policy:rand()<.5?'pressure':'raw',...(base.cfg||{})};
      const a=run({...o,quick:true},base.seconds||12);
      if(a.initial<-.0001)continue;
      const score=4*a.maxUpX+6*a.maxLift+3*a.bestZ+Math.min(8,a.loaded.length)*.45+Math.min(a.deckSteps,18)*.2+(a.deckSteps?10:0)+(a.hit?6:0)
        +(a.deckSteps&&a.hit?25:0)-.4*Math.max(0,a.peak-18)-Number(!!a.fall);
      const row={...o,score,trial:a};rows.push(row);
      if(score>top)top=score;
      if(score>best.score){
        Object.assign(best,row);
        await writeFile(new URL(name+'.json',folder),JSON.stringify(best));
        console.log(name,id,'x',a.maxUpX.toFixed(2),'z',a.bestZ.toFixed(2),'supports',a.loaded.length,'box',a.deckSteps,'touch',a.hit,'power',a.peak.toFixed(2));
      }
    }
  } finally {h.dispose()}
}
await writeFile(new URL(name+'-all.json',folder),JSON.stringify(rows,(k,v)=>typeof v==='number'?+v.toFixed(6):v));
