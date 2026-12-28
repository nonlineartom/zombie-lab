// Search for a physically navigable pile with more than one successful
// approach. Every drop starts disjoint. The walker always uses the unmodified
// teenager rig. Nothing controls a passive body or changes a launch in flight.
import {ledgeLab,read,root} from './ledge.mjs';
import {writeFile} from 'node:fs/promises';
import {handWeights} from '../src/handSupport.ts';
import assert from 'node:assert/strict';

const [label='landing',arg='{}']=process.argv.slice(2);
const {height=.46,deck=1.21,seed=3254741,policy='footing',n=120,layout='pair'}=JSON.parse(arg);
const surface={
  // Feet facing the incoming walkway. All bodies start above the floor
  // with free roots and settle for the same duration as the originals.
  fan:[[2,-.43,-.16,.50,90,90],[0,-1.18,-.30,1.04,0,82],[2,-1.17,.32,1.54,0,79],[6,-.52,.06,2.18,-88,90],[3,-.16,-.15,2.74,90,90]],
  valley:[[2,-.59,-.10,.52,90,90],[2,-1.20,-.32,1.16,2,74],[2,-1.23,.27,1.74,-1,76]],
  flank:[[2,-.27,-.1,.50,90,90],[0,-1.02,-.15,1.12,-4,89],[6,-.38,.22,1.73,-90,90]],
  raised:[[2,-.27,-.1,.82,90,90],[0,-1.02,-.15,1.44,-4,89],[6,-.38,.22,2.05,-90,90]],
  pairside:[[2,-1.09,-.29,.44,0,85],[2,-1.10,.29,1.0,0,85],[0,-.49,-.16,1.60,90,90],[2,-.25,.16,2.22,-90,90]],
  pair:[[2,-.43,-.17,.52,90,90],[2,-1.09,-.245,1.20,0,75],[3,-1.06,.245,1.79,0,76]],
  side:[[0,-.38,-.14,.45,90,90],[2,-1.23,.18,.60,-90,90],[6,-.79,-.01,1.31,0,72]],
  shelf:[[9,-.5,-.16,.52,90,90],[2,-1.08,-.24,1.17,0,72],[0,-1.08,.24,1.65,0,72],[3,-.24,.17,2.45,-90,90]],
  low:[[2,-.43,-.19,.46,90,90],[0,-.90,.02,1.12,0,77],[6,-.2,.18,1.68,-90,90]],
  hump:[[3,-.54,-.19,.47,90,90],[2,-1.34,.0,.64,-90,90],[5,-.89,.06,1.11,0,78],[6,-.35,.16,1.72,-90,90]],
  stair:[[0,-.42,-.16,.51,90,90],[3,-.86,.16,1.22,-90,90],[2,-1.3,-.16,1.91,90,90],[6,-.64,.09,2.85,0,70]]
};
const {cfg:from}=await read('first-teen');
const cfg={...from,height,active:5,layout:surface[layout],policy,playerX:deck,playerY:0,seed};
assert.ok(cfg.layout);
const base=Array(handWeights).fill(0);
const {h,reset,run}=await ledgeLab({cfg,weights:base,gate:.032,range:2.03,allowRecovery:.24});
let state=seed;
const rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
const records=[];
const save=async()=>{
 const sorted=records.slice().sort((a,b)=>b.score-a.score);
 const summary={n:records.length,name:label,pile:layout,deck,height,policy,
   carry:records.filter(a=>a.loaded.length>=2).length,close:records.filter(a=>a.maxX>-.1).length,
   mounted:records.filter(a=>a.held>.35).length,powered:records.filter(a=>a.powered>.07).length,stun:records.filter(a=>a.stun>0).length};
 const out={summary,records:sorted};
 await writeFile(new URL(label+'-screen.json',root),JSON.stringify(out));
 await writeFile(new URL(label+'.json',root),JSON.stringify({cfg:sorted[0].cfg,weights:base,gate:.032,range:2.03}));
 console.log(JSON.stringify({...summary,best:sorted[0].i,max:sorted[0].score}));
};
try{
 const s=h.pack.sims[0],q=h.pack.data.qpos;
 assert.equal(h.cast[0].id,'hoodie_teen');
 for(let i=0;i<n;i++){
   const x=-2.82-1.1*rnd(),y=.82*(rnd()-.5),yaw=(.5-rnd())*.21-y*.23,speed=.68+.46*rnd(),playerY=(rnd()-.5)*.34;
   const cand={...cfg,x,y,yaw,speed,playerY};
   Object.assign(h.fixture,cand);reset(base);
   for(let k=0;k<325;k++){
     h.tick();
     if(s.out>0||h.report.low>0&&h.time>h.report.low+.43||q[s.rootQ]<x-.4||h.streak>94)break;
   }
   const a=run(h.time);a.maxX=Math.max(a.maxX,a.x);
   const {loaded,maxZ,maxX,fall,held,peak,active,powered,armJ,driveTime,driveRise,driveTravel,motorNs,stun,top,activeNs,t}=a;
   const score=Math.min(3,loaded.length)*.82+Math.min(.8,maxX)*3.7+2.5*maxZ+Math.min(.48,top)*9+
     Math.min(.4,held)*10+3*driveRise+3*driveTravel+4*Math.min(.3,powered)+
     .55*Math.min(1,motorNs/20)+1.4*Math.min(.6,a.clear)-Math.min(1,stun*10)-.13*Math.max(peak-21,0);
   records.push({cfg:cand,score,i,loaded,maxZ,maxX,held,fall,stun,peak,active,powered,armJ,driveTime,driveRise,driveTravel,motorNs,top,activeNs,t});
   if(i%16===15||i+1===n)await save();
 }
}finally{h.dispose()}
