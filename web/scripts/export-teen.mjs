// Export the learned motor weights and starting conditions only. Each
// replay begins before the first step and solves the entire pile afresh.
import {readFile,writeFile} from 'node:fs/promises';
import {handWeights} from '../src/handSupport.ts';
import {piles} from '../src/climbRuns.ts';
import assert from 'node:assert/strict';
const base=new URL('../public/ramps.json',import.meta.url);
const fixtures=JSON.parse(await readFile(base));
for(const {key,control} of piles){
  const take={hands:'first-teen',three:'mount51',push:'grasp55',boost:'teen205'}[key];
  const read=async name=>JSON.parse(await readFile(new URL('../../evidence/reach/'+name+'.json',import.meta.url)));
  const {cfg,weights,gate,range}=await read(take);
  assert.equal(cfg.active,5);assert.equal(weights.length,handWeights);
  assert.ok(weights.every(Number.isFinite));
  if(key==='boost'){
    const {rows}=await read(take+'-audit');
    const selected=rows.find(r=>r.mode==='trained');
    assert.equal(cfg.height,2.05);
    assert.ok(selected.hits?.part.endsWith('_hand')&&selected.best.active&&selected.supported>.05);
    assert.ok(selected.loaded.length===2&&!selected.stun&&selected.standing);
    for(const k of ['original','armsOff','bare','floorReach','firstOnly','secondOnly']){
      assert.equal(rows.find(r=>r.mode===k).hits,null);
    }
    fixtures[control]=cfg;
    fixtures[key]={...cfg,hands:{weights,gate,range}};
    continue;
  }
  const trials=await read(take+'-controls');
  const best=trials.find(a=>a.mode==='trained');
  assert.ok(best.hit&&best.held>=3&&best.powered>.2&&best.driveRise>.05&&best.box===cfg.height);
  // In the three-body run the original arm outputs still climb. Masking
  // the palm inputs instead keeps the walker below the box.
  for(const mode of ['original',key==='three'?'palmsOff':'armsOff','bare'])assert.equal(trials.find(a=>a.mode===mode).held,0);
  fixtures[control]=cfg;
  fixtures[key]={...cfg,hands:{weights,gate,range}};
}
const encoded=JSON.stringify(fixtures,null,2)+'\n';
if(process.argv.includes('--check'))assert.equal(await readFile(base,'utf8'),encoded);
else await writeFile(base,encoded);
