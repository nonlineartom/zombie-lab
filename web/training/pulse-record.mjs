// Record two prescribed, held-out loops. Only proxy positions and signal
// state are recorded. No camera drawing or motion editing happens here.
import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {district,waveHalf} from '../src/district.ts';
import {PackAcceleration} from '../src/packAcceleration.ts';
import {checkpoint,plan,scenario} from './pulse-check.mjs';
import {run} from './pulse-arena.mjs';

const [folder='results/pulse1',dest='results/pulse-record.json',checked]=process.argv.slice(2);
const model=await checkpoint(folder,'coupled');
const cfg=plan(model,model,false);
const modes=['rally','coupled','free','scramble'],scenes=[];
const summary=checked?JSON.parse(await readFile(checked,'utf8')):null;
for(const i of [29,77]){
  const t=scenario(cfg,i),n=t.n,frames=t.seconds*5+1;
  assert.equal(t.pose,'loop');assert.equal(t.mix,'wild');
  const scene={n,frames,half:n>2000?waveHalf:50,seed:t.seed,runs:{}};
  let roles,target,first;
  for(const mode of modes){
    const raw=new Int16Array(3*n*frames),z=new Int16Array(2*n);
    const meter=new PackAcceleration(n);
    const player=[];
    let j=0;
    const capture=({f,px,py,rising,slowing,neighbour,frame})=>{
      if(rising)assert.deepEqual(meter.sample(f.x,f.y,px,py),rising);
      const step=(frame??-1)+1;
      player.push([Math.round(100*px),Math.round(100*py)]);
      assert.equal(j,step*3*n);
      for(const p of [f.x,f.y]){
        for(let k=0;k<n;k++){
          const cm=Math.round(100*p[k]);
          // Consecutive position deltas share a slot one frame apart.
          const slot=k+(p===f.y?n:0);
          raw[j++]=cm-z[slot];z[slot]=cm;
          assert.ok(Math.abs(cm)<16000);
        }
      }
      for(let k=0;k<n;k++){
        const q=(neighbour?.[k]??-1)+1;
        assert.ok(q>=0&&q<=n&&q<8192);
        raw[j++]=q|(rising?.[k]?8192:0)|(slowing?.[k]?16384:0)|(f.hunt.call[k]>.55?32768:0);
      }
    };
    const {start,stats,x,y}=run({...t,weights:model.weights},mode,true,capture);
    target??=player;first??=start;roles??=start[3];
    assert.equal(j,raw.length);
    assert.deepEqual(player,target);assert.deepEqual(start,first);
    for(let k=0;k<n;k++)assert.ok(z[k]===Math.round(100*x[k])&&z[k+n]===Math.round(100*y[k]));
    const packed=gzipSync(Buffer.from(raw.buffer),{level:8});
    assert.ok(gunzipSync(packed).equals(Buffer.from(raw.buffer)));
    scene.runs[mode]={values:packed.toString('base64'),stats};
    if(summary){
      const group=JSON.parse(await readFile(join(dirname(checked),'batch-'+(i-i%6)+'.json'),'utf8'));
      const exact=group[i%6];assert.equal(exact.seed,t.seed);
      for(const [k,value] of Object.entries(stats))assert.equal(exact[mode][k],value);
    }
    console.log(n,mode,'frames',frames,'compressed bytes',packed.length);
  }
  scene.roles=[...roles];scene.target=target;scenes.push(scene);
}
const record={generation:model.step,modes,scenes,district};
await writeFile(dest+'.tmp',JSON.stringify(record)+'\n');await rename(dest+'.tmp',dest);
