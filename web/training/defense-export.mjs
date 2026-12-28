// Replace only the learned coefficients. Keep all physics code unchanged.
import {readFile,writeFile} from 'node:fs/promises';
import {defenseSize} from '../src/defense.ts';
const checkpoint=process.argv[2]??'../evidence/defense/chosen/best.json';
const {weights:w}=JSON.parse(await readFile(checkpoint,'utf8'));
if(w.length!==defenseSize||!w.every(Number.isFinite))throw Error('Unexpected policy layout');
const file=new URL('../src/defense.ts',import.meta.url),before=await readFile(file,'utf8');
const decl='export const defenseWeights:readonly number[] = [';
const start=before.indexOf(decl),end=before.indexOf('];',start);
if(start<0||end<0)throw Error('Defense policy source layout changed');
const half=defenseSize/2,body='\n  '+w.slice(0,half).join(',')+',\n  '+w.slice(half).join(',')+',\n';
await writeFile(file,before.slice(0,start+decl.length)+body+before.slice(end));
