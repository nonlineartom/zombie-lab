// Compare the solver and renderer inputs without including the audit cost
// in the per-step timings. Scratch storage can differ between algorithms.
import assert from 'node:assert/strict';

export function compareState(a,b,fa,fb) {
  const view=value=>Buffer.from(value.buffer,value.byteOffset,value.byteLength);
  const groups={flow:[a,b],contacts:[a.contacts,b.contacts],steps:[a.steps,b.steps],
    left:[a.steps.leftPlant,b.steps.leftPlant],right:[a.steps.rightPlant,b.steps.rightPlant],
    balance:[fa,fb],constraints:[a.constraints,b.constraints],routing:[a.field,b.field]};
  const checks=[];
  for(const [group,[ref,fast]] of Object.entries(groups)){
    if(!ref)continue;
    for(const key of Object.keys(ref))if(ArrayBuffer.isView(ref[key])){
      checks.push({name:group+'.'+key,ref,fast,key,A:null,B:null});
    }
  }
  return tick=>{
    for(const q of checks){
      const A=q.ref[q.key],B=q.fast[q.key];
      if(A!==q.A||B!==q.B){q.A=A;q.B=B;q.a=view(A);q.b=view(B)}
      if(!q.a.equals(q.b))assert.fail('State diverged at tick '+tick+', '+q.name);
    }
    for(const key of ['pair','resting','walls','fixed']){
      const u=a.constraints[key],v=b.constraints[key];
      assert.equal(u.count,v.count);
      for(const side of ['a','b']){
        const end=4*u.count;
        if(!view(u[side]).subarray(0,end).equals(view(v[side]).subarray(0,end)))
          assert.fail('Contact order diverged at tick '+tick+', '+key+'.'+side);
      }
    }
    const al=a.constraints.relief,bl=b.constraints.relief;
    if(al.stack.size||bl.stack.size)assert.deepEqual(al.stack,bl.stack);
    if(al.squeezed.size||bl.squeezed.size)assert.deepEqual(al.squeezed,bl.squeezed);
    assert.equal(a.seed,b.seed);
    assert.equal(fa.total,fb.total);
    assert.equal(fa.down,fb.down);
    assert.equal(a.steps.active,b.steps.active);
  };
}
