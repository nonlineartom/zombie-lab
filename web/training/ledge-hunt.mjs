// Search only launch velocities (speed requests), position and bearing. Never
// touch qpos, qvel, the controller or the support surface after the reset.
import {pileLab} from './pile.mjs';
import {readFile,writeFile} from 'node:fs/promises';
const [session,o]=process.argv.slice(2),params=JSON.parse(o);
const folder=new URL('../../evidence/reach/',import.meta.url);
const get=async file=>JSON.parse(await readFile(new URL('../pile/'+file+'.json',folder)));
const {height=.60,playerX=1.4,count=400,random=1077,file='low-46',seconds=6.5,active=5,layout,kind='ramp'}=params;
let r=random;
const draw=()=>((r=(Math.imul(r,1664525)+1013904223)>>>0)/4294967296),jitter=()=>2*(draw()+draw()+draw()-1.5);
const base={...await get(file),height,playerX,active};
if(layout)base.layout=layout;
const {h,reset}=await pileLab(base),s=h.pack.sims[0],q=h.pack.data.qpos;
const pool=[],archive=new Map();
const keep=async obj=>{
  pool.push(obj);pool.sort((a,b)=>b.score-a.score);if(pool.length>24)pool.pop();
  const id=[obj.loaded.join('-'),Math.floor(obj.maxLift*12),Math.floor(obj.maxUpX*4)].join('.');
  if(!archive.has(id)||archive.get(id).score<obj.score)archive.set(id,obj);
  if(pool[0]===obj){
    console.log(JSON.stringify(obj));
    await writeFile(new URL(session+'.json',folder),JSON.stringify(obj));
  }
};
try{
for(let i=0;i<count;i++){
 const entry=pool.length>10&&draw()<.64?(draw()<.26?[...archive.values()][Math.floor(draw()*archive.size)]:pool[Math.floor(draw()**2*9)]):null;
 let o=entry?{...entry.cfg}:{...base};
 if(i&&!entry){
   o.x=-2.97-draw()*1.45; o.y=(draw()-.5)*.78; o.yaw=-.33*o.y+jitter()*.10;
   o.speed=active===5?.62+draw()*.51:.81+draw()*.55;o.playerY=(draw()-.5)*.36;
   o.policy=['raw','pressure','footing','brace'][Math.floor(draw()*4)];
 }else if(i){
   const st=draw()**2+.05;
   o.x=Math.min(-2.92,o.x+.115*st*jitter());
   o.y+=.035*st*jitter();o.yaw+=.042*st*jitter();o.playerY+=.038*st*jitter();
   if(draw()<.6)o.speed=Math.min(1.4,Math.max(.64,o.speed+.1*st*jitter()));
   if(draw()<.15)o.policy=['raw','pressure','footing','brace'][Math.floor(draw()*4)];
 }
 reset(o);const a=h.report;
 for(let j=0;j<seconds*50;j++){
   h.tick();
   if((a.low&&h.time>a.low+.18&&q[s.rootQ]<-.57)||(q[s.rootQ]<o.x-.4)||h.trial.strike)break;
 }
 if(a.passiveMax||s.warningCount())throw Error('Unstable physics');
 const hand=h.trial.hand,gap=hand.gap,hit=h.trial.strike;
 const score=3*a.maxUpX+3.7*a.maxLift+2.6*a.bestZ-3.3*gap+Math.min(a.loaded.length,3)*.55+.48*(h.trial.longest||0)+
   .13*h.trial.novelty-.1*Math.max(0,a.peak-19)+(hit?17:0)+(kind==='launch'?
   2*a.maxUpX+1.25*Math.min(.5,a.maxX)+3.6*a.maxLift+Math.min(a.deckSteps*.12,3)+(a.low?-1:0):0);
 await keep({score,i,cfg:o,...a,gap,hand,hit,peakZ:h.trial.maxZ});
}
}finally{h.dispose()}
await writeFile(new URL(session+'-pool.json',folder),JSON.stringify(pool));
