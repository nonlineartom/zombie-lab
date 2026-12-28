import {laboratory,checkStart,checkEnd,encode} from './siege.mjs';
import {panels} from './siege-panel.mjs';
const lab=await laboratory();
for(const token of process.argv.slice(2)){
  const [tag,seed,mode]=token.split('/');
  if(!Object.hasOwn(panels,tag))throw Error('Unknown group '+tag);
  const h=await lab({...panels[tag],mode,dense:!panels[tag].press});
  const {data:d,sims:s}=h.pack;
  const heights=()=>s.map(a=>[0,1,2].map(k=>d.qpos[a.rootQ+k]));
  h.reset(+seed);
  const start=checkStart(h),path=h.trial.stack;
  try{
    let trail=[],tall=null,duration=0;
    for(let k=0;k<750;k++){
      h.tick();
      const read=path.stats(),v=read.path;
      if(!v.length)continue;
      const mask=[v[0].top,...v.map(a=>a.base)];
      const heightsNow=heights();
      const row={ids:mask,time:h.time,up:mask.map(i=>h.actors[i].up),xyz:mask.map(i=>heightsNow[i]),links:v.map(l=>[l.z,l.share,l.sole])};
      if(read.depth>=5){trail.push(row);duration+=.02}
      if(Math.abs(read.when-h.time)<.001)tall=row;
    }
    checkEnd(h);
    console.log(encode({tag,seed,mode,start,duration,tall,first:trail.at(0)?.time,last:trail.at(-1)?.time,peak:h.trial.bestLift,touch:h.trial.strike}));
  }finally{h.dispose()}
}
