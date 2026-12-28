// Independent seeds, matched initial poses. Compare visibility, forward
// progress, fall recovery, physical power and hand/mouth damage.
import {pool} from './attention-rollout.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {attentionWeights} from '../src/attention.ts';
const [file='-',count='4',name='assay',modes='walk,impact,fall']=process.argv.slice(2);
const weights=file==='-'?attentionWeights:JSON.parse(await readFile(file,'utf8')).weights;
const p=pool(Math.min(2,Number(process.env.JOBS??2)));
function metric(rr,k){
  if(k==='recovered')return rr.filter(r=>r.rose!==null).length+'/'+rr.length;
  const finite=rr.filter(r=>r[k]!=null);
  if(!finite.length)return '–';
  return (finite.reduce((s,r)=>s+Number(r[k]),0)/finite.length).toFixed(2);
}
const scenes=[];
for(const mode of modes.split(','))for(let who=0;who<11;who++){
  if(who===4&&mode==='fall')continue;
  for(let i=0;i<Number(count);i++)scenes.push({who,mode,seed:1192311+i+who*613,seconds:mode==='fall'?13:mode==='walk'?6:4.4,close:mode==='impact',fight:mode==='impact',fall:mode==='fall'});
}
try{
  const rows=await p.run(scenes.flatMap(r=>[{...r,weights:[]},{...r,weights}]));
  const out=scenes.map((scene,i)=>({scene,before:rows[i*2],after:rows[i*2+1]}));
  await writeFile('../evidence/gaze/'+name+'.jsonl',out.map(row=>JSON.stringify(row,(k,x)=>typeof x==='number'?+x.toFixed(6):x)).join('\n')+'\n');
  for(const mode of modes.split(',')){
    const sample=out.filter(r=>r.scene.mode===mode);
    const fields=mode==='fall'?['recovered','rose','standing','fell','peak']:mode==='impact'?['visible','damage','hands','mouths','latches','up','peak']:['visible','angle','rollSD','pitchSD','advance','up','peak'];
    console.log(mode,sample.length,fields.join('   '));
    for(let who=-1;who<11;who++){
      const pair=sample.filter(r=>who===-1||r.scene.who===who);
      if(!pair.length)continue;
      const a=pair.map(r=>r.before),b=pair.map(r=>r.after);
      console.log((who<0?'ALL':a[0].id).padEnd(16),...fields.map(k=>metric(a,k)+' → '+metric(b,k)));
    }
  }
}finally{p.close()}
