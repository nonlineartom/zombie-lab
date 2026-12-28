// Preserve exact float64 coefficients selected by the offline search. Rebuilding
// the preview after this updates the optional mode only.
import {readFile,writeFile} from 'node:fs/promises';
import {attentionSize,neckSize} from '../src/attention.ts';
const file=process.argv[2];
if(!file)throw Error('Provide the selected checkpoint');
const {weights}=JSON.parse(await readFile(file,'utf8'));
if(![neckSize,attentionSize].includes(weights.length)||!weights.every(Number.isFinite))throw Error('Invalid coefficient layout');
const target=new URL('../src/attention.ts',import.meta.url);
const src=await readFile(target,'utf8');
const rows=[];
for(let i=0;i<weights.length;i+=11)rows.push('  '+weights.slice(i,i+11).join(',')+',');
const result=src.replace(/export const attentionWeights:number\[\] = \[[^;]*\];/,'export const attentionWeights:number[] = [\n'+rows.join('\n')+'\n];');
if(!result.includes(rows[0]))throw Error('Could not locate the policy field');
await writeFile(target,result);
