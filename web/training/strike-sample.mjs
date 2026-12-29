// Save *one* row for four alternatives from an identical approach. The
// predictor sees the start only. All eight labels come from the solver.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rename,open} from 'node:fs/promises';
import {join} from 'node:path';
import {pool,random} from './interaction-rollout.mjs';
import {bank} from './attack-learn.mjs';
import {strikeInputs} from '../src/strike.ts';
const sat=x=>Math.min(1,Math.max(0,x));
export function targets(r){
  return [+(r.damage>0),r.firstHit==null?0:sat(1-(r.firstHit-(r.onset?.t??0))/2.65),sat(r.damage/20),
    +(r.latches>0),+(r.mouths>0),+(r.up<1),sat(r.hands/3),sat(r.gripPull/3)];
}
export function approaches(n,start=3000000,all=false){
  const rand=random(975381^start);
  return bank(0,n,41412^start).map((scene,i)=>{
    const approach=rand()<.57?.38+1.28*rand():0;
    const rig=all?{who:i%26,role:(i+Math.floor(i/26))%4}:{};
    const role=rig.role??scene.role;
    const pace=[1.43,1.81,1.26,1.18][role]*(.78+rand()*.42);
    return {...scene,...rig,pace,seed:start+i,approach,entry:true,seconds:approach>0?4.4:3.2};
  });
}
if(import.meta.main){
  const [out,main,hold,bite,count='31200']=process.argv.slice(2);
  const n=+count,workers=Number(process.env.JOBS||5),batch=176;
  const experts=[undefined,...await Promise.all([main,hold,bite].map(async p=>JSON.parse(await readFile(p)).weights))];
  const scenes=approaches(n,3000000,true);
  await mkdir(out,{recursive:true});
  const lab=pool(workers,true);
  const rows=await open(join(out,'rows.tmp'),'w');
  let kept=0,none=0;
  try{
    for(let k=0;k<n;k+=batch){
      const slice=scenes.slice(k,k+batch);
      const results=await lab.run(slice.flatMap(x=>experts.map(attack=>({...x,attack}))));
      const chunk=[];
      for(let j=0;j<slice.length;j++){
        const a=results.slice(j*4,j*4+4),o=a[0].onset;
        for(const r of a){
          assert.deepEqual(r.onset,o,'options diverged before first decision');
          assert.ok(r.maxForce<650.001&&r.hands<=r.handContacts&&r.mouths<=r.mouthContacts);
        }
        if(!o||slice[j].seconds-o.t<1.2){none++;continue}
        // The index is a split key, never a feature.
        chunk.push(k+j,...o.x,...a.flatMap(targets));kept++;
      }
      assert.ok(chunk.every(Number.isFinite));
      await rows.writeFile(Buffer.from(Float32Array.from(chunk).buffer));
      console.log(k+slice.length,'/',n,'approaches,',kept,'matched');
    }
  }finally{await rows.close();await lab.close()}
  assert.equal(kept+none,n);
  await rename(join(out,'rows.tmp'),join(out,'rows.f32'));
  await writeFile(join(out,'manifest.json'),JSON.stringify({n,kept,none,cast:26,inputs:strikeInputs,experts:experts.slice(1)})+'\n');
}
