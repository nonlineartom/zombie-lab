// Put a trained controller onto a fixed physical fixture or a chosen launch
// from its recorded test set. It is always simulated again from the floor.
import {read,save} from './palms-pool.mjs';
import {inclineStart} from '../src/incline.ts';
const [source,model,out,seed]=process.argv.slice(2);
if(!source||!model||!out)throw Error('Usage: palms-combine.mjs <fixture> <model> <output> [seed]');
const s=await read(source),p=await read(model);
if(s.id!==5)throw Error('Expected teenager');
const {weights=[],response,push,elevated,flank,route}=p;
const physics=['id','grade','scale','width','lip','rocks','reference','x','y','yaw','speed','playerX','playerY','seed','seconds'];
const cfg=Object.fromEntries(physics.filter(k=>s[k]!==undefined).map(k=>[k,s[k]]));
if(seed!==undefined)Object.assign(cfg,inclineStart(s,Number(seed)),{seed:Number(seed)});
await save(out,{...cfg,weights,response,push,elevated,flank,route});
