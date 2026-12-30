import assert from 'node:assert/strict';
import {ClosingStep,closingChoices,originalMoves} from '../src/closingStep.ts';
import {cutChoices,cutMoves} from '../src/cutMoves.ts';

assert.deepEqual(cutChoices.slice(0,4),closingChoices);
assert.deepEqual(cutMoves.slice(0,4),originalMoves);
assert.equal(new Set(cutMoves.map(v=>v.join('/'))).size,9);
assert.equal(cutChoices.length,9);
const c=new ClosingStep(1,[],8,9,cutMoves);
const p={x:4,y:0},a=[{x:0,y:0,up:true}],s=[{out:0}];
const m={roles:[3],flock:{seen:[1]},risk:[0],angle:[0],aim:[1,1,1.4]};
assert.throws(()=>new ClosingStep(1,[],9,8,[[1.1,0]]),/Invalid closing/);
assert.throws(()=>new ClosingStep(1,[],9,8,[[.8,3]]),/Invalid closing/);
c.read=()=>new Float32Array(64);
for(const [k,[speed,turn]] of cutMoves.entries()){
  for(const line of [-.4,0,.4]){
    c.reset();
    m.angle[0]=line;
    c.update(m,a,s,[{}],p,()=>k);
    assert.ok(Math.abs(c.pace(0,.6,1.2)-(.6+.6*speed))<1e-6);
    assert.ok(Math.abs(m.angle[0]-line*(turn===0?1:turn<0?.26:1.68))<1e-6);
    s[0].out=.35;
    c.update(m,a,s,[{}],p,()=>assert.fail('Should not choose while down'));
    assert.equal(c.pace(0,.6,1.2),.6);
    s[0].out=0;
  }
}
c.reset();
assert.throws(()=>c.update(m,a,s,[{}],p,()=>9),/Unknown closing/);
console.log('All nine combinations preserve speed limits, both turn signs and interruption.');
