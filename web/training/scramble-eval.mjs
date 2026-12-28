import {writeFile} from 'node:fs/promises';
import {pool,rand,read,root} from './scramble-lab.mjs';
const [name,opts='{}',...sources]=process.argv.slice(2);
const {bank='bank1',id=8,h=.96,x=-4.46,dx=.70,y=.18,dy=.58,yaw=.22,speed=1.13,ds=.3,
  playerX=.9,playerY=0,seconds=5.9,count=64,seed=934611,workers=2,quick=false}=JSON.parse(opts);
const world={bank,id,h},r=rand(seed);
const cfgs=Array.from({length:count},()=>({x:x-dx*r(),y:y+dy*(r()-.5),speed:speed+ds*(r()-.5),yaw:yaw*(r()-.5),seed:Math.floor(r()*1e9),playerX,playerY}));
const p=pool(workers);
const mean=a=>a.reduce((v,x)=>v+x,0)/a.length;
const summary=[];
try{
for(const source of sources.length?sources:['raw']){
  const weights=source==='raw'?undefined:(await read(source)).weights;
  const rows=await p.run(cfgs.map(cfg=>({world,cfg,seconds,quick,weights})));
  const got=f=>rows.filter(f).length;
  const report={source,count,one:got(t=>t.seen.length>=1),two:got(t=>t.seen.length>=2),three:got(t=>t.seen.length>=3),four:got(t=>t.seen.length>=4),
    high:got(t=>t.alt>=.25),lift:got(t=>t.highZ>=.15),deck:got(t=>t.deck>=10),walk:got(t=>t.deck>=10&&t.seen.length>=2),
    reach:got(t=>t.deck>=10&&t.seen.length>=2&&t.hit&&t.upright),stood:got(t=>t.upright),meanX:mean(rows.map(t=>t.furthest)),alt:mean(rows.map(t=>t.alt)),peak:Math.max(...rows.map(t=>t.peak))};
  summary.push({report,weights,rows});
  console.log(JSON.stringify(report,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
  await writeFile(new URL(name+'.json',root),JSON.stringify({world,seconds,quick,seed,cfgs,summary}));
}
}finally{await p.close()}
