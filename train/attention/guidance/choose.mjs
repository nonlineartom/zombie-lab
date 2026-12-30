// Run from the repository root. This command reads inputs and prints JSON.
// Only --measure runs the selected disturbance against matching silence.
import {parseArgs} from 'node:util';
import {readFileSync} from 'node:fs';
import {TrailAdvisor} from '../../../web/src/trailAdvisor.ts';
import {clearTrail} from '../../../web/src/attentionPath.ts';
import {profiles} from '../../../web/src/attentionModel.ts';
import {seeds} from '../profiles/weights.mjs';
import {scenario,paths,finish} from './world.mjs';
import {measure} from './measure.mjs';

const {values:args}=parseArgs({options:{
  seed:{type:'string',default:'58002'},walkers:{type:'string',default:'6000'},
  cost:{type:'string',default:'1'},fit:{type:'string'},paths:{type:'string'},
  mix:{type:'string',default:'balanced'},signals:{type:'string',default:'call'},
  x:{type:'string',default:'0'},y:{type:'string',default:'0'},
  measure:{type:'boolean'},all:{type:'boolean'},help:{type:'boolean'},
}});
if(args.help){
  console.log(`node train/attention/guidance/choose.mjs [options]
  --seed N          layout seed, default 58002
  --walkers N       1 to 6000 reduced walkers
  --fit N           attention weights 661, 947 or 1511
  --mix S           balanced, one name or five comma-separated weights
                    obsessive,impulsive,social,suspicious,instigator
  --signals S       call, body or off
  --cost N          inward penalty, 1 for standard or 3 for cautious
  --x N --y N       reference location in metres
  --paths FILE      JSON array of {x,y,endX,endY,radius,level}
  --all             include predictions for every available path
  --measure         run the best trail and a matched silent control`);
  process.exit(0);
}

const seed=Number(args.seed),n=Number(args.walkers),cost=Number(args.cost);
const fit=args.fit===undefined?seed%3:seeds.indexOf(Number(args.fit));
const ref={x:Number(args.x),y:Number(args.y)};
const mix=args.mix.includes(',')?args.mix.split(',').map(Number):args.mix;
const options={mix,signals:args.signals};
if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('Use a 32-bit unsigned seed');
if(!Number.isInteger(n)||n<1||n>6000)throw Error('Use 1–6000 walkers');
if(fit<0)throw Error('Unknown fit');
if(!Number.isFinite(cost)||cost<0)throw Error('Use a nonnegative cost');
if(!(Math.max(Math.abs(ref.x),Math.abs(ref.y))<=(n>3000?72.5:48.5)))throw Error('Invalid reference');
const build=()=>scenario(seed,n,fit,ref,options);
const flow=build();
if(!flow.swarm.flock.clear(ref.x,ref.y,0,0))
  throw Error('Reference must be within the open district');
const proposals=args.paths?JSON.parse(readFileSync(args.paths,'utf8')):paths(flow,seed,24,ref);
if(!Array.isArray(proposals)||!proposals.length||
    proposals.some(p=>!p||!clearTrail(flow,p)))throw Error('Provide at least one unobstructed and finite trail');
const advisor=new TrailAdvisor(JSON.parse(readFileSync('evidence/hunt/attention/guidance/advisor.json','utf8')));
const ranked=advisor.rank(flow,ref,proposals,cost).map(r=>({
  trail:proposals.indexOf(r.path)+1,path:r.path,predictedGain:r.gain,predictedInward:r.inward,
  predictedDiversions:r.diverted,predictedValue:r.value,
}));
const best=ranked[0],sight=flow.swarm.flock.seen.slice();
const report={seed,walkers:n,fit:seeds[fit],reference:ref,signals:args.signals,cost,
  initiallySighted:sight.reduce((a,b)=>a+b,0),
  profiles:Object.fromEntries(profiles.map((name,i)=>[name,flow.attention.profile.filter(p=>p===i).length])),
  proposalCount:ranked.length,recommendation:best.predictedValue>0?best.trail:'silent',best,
  ranking:args.all?ranked:undefined};
if(args.measure){
  const observed=measure(build(),finish(flow,null,ref),sight,best.path,ref);
  report.measuredBestTrail={...observed,penalisedValue:observed.gain-cost*observed.inward};
}
console.log(JSON.stringify(report,(_,x)=>typeof x==='number'?+x.toFixed(6):x,2));
