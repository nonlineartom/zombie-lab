import {readFile} from 'node:fs/promises';
const read=async path=>(await readFile(path,'utf8')).trim().split('\n').map(l=>JSON.parse(l));
const sum=(rows,f)=>rows.reduce((a,r)=>a+Number(f(r)),0);
const mean=(rows,f)=>sum(rows,f)/rows.length;
const q=(rows,f,p)=>rows.map(f).sort((a,b)=>a-b)[Math.floor(p*(rows.length-1))];
for(const f of process.argv.slice(2)){
  const rows=await read(f),lab=rows[0].id!==undefined;
  const data=lab&&process.env.BYID?[rows,...Array.from({length:11},(_,i)=>rows.filter(r=>r.who===i))]:[rows];
  for(const rr of data)if(rr.length){
    const summary={file:f,id:rr===rows?'all':rr[0].id,n:rr.length,hands:sum(rr,x=>x.hands),mouths:sum(rr,x=>x.mouths),
      damage:sum(rr,x=>x.damage),damaged:sum(rr,x=>x.damage>0),grips:sum(rr,x=>x.latches),contact:sum(rr,x=>x.latches>0),
      parries:sum(rr,x=>x.parries),shoves:sum(rr,x=>x.shoves),holdAvg:mean(rr,x=>x.maxHold),hold90:q(rr,x=>x.maxHold,.90),
      pull:mean(rr,x=>x.gripPull),long:sum(rr,x=>x.maxHold>=.12)};
    if(lab)Object.assign(summary,{upright:mean(rr,x=>x.up),fell:sum(rr,x=>!x.finished),lunge:sum(rr,x=>x.maxClosing>1.1&&x.delta>.35&&x.damage>0),
      impact:mean(rr,x=>x.hitSpeed),speed:mean(rr,x=>x.maxClosing),distance:mean(rr,x=>x.gap),power:mean(rr,x=>x.power),power90:q(rr,x=>x.power,.90),
      claw:mean(rr,x=>x.claw)});
    console.log(JSON.stringify(summary,(k,x)=>typeof x==='number'?+x.toFixed(4):x));
  }
}
