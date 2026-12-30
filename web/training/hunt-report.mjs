// Summaries and paired intervals. If both defense settings are present,
// average the two differences for each seed before resampling layouts.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {blend} from '../src/persona.ts';
import {summarize} from './hunt-yard.mjs';
import {differences,mean,rounded} from './matched.mjs';

const keys=['hit','damage','reached','contacts','attackers','hands','bites','latches','held','parries','shoves',
  'upright','falls','nearby','pincer','threat','travel','timeToHit','timeToTouch','farFalls','multi'];
const group=(rows,key)=>Map.groupBy(rows,key);
const fields=(xs,fn)=>Object.fromEntries(xs.map(k=>[k,fn(k)]));
const average=rows=>fields(keys,k=>mean(rows.map(r=>r[k])));
function summary(rows){
  const out=summarize(rows);
  for(const [mode,s] of Object.entries(out)){
    const subset=rows.filter(r=>r.mode===mode);
    Object.assign(s,average(subset));
    s.peak=Math.max(...subset.map(r=>r.peak));
    if(subset[0].choices)s.choices=subset[0].choices.map((_,i)=>subset.reduce((n,r)=>n+r.choices[i],0));
    if(subset[0].cover){
      // The pursuers take different paths, so these are descriptive and
      // the held estimate is scored again on each model's own sightings.
      const c=fields(Object.keys(subset[0].cover),k=>subset.reduce((a,r)=>a+r.cover[k],0));
      s.cover={...c,metres:c.reported?c.error/c.reported:null,heldMetres:c.reported?c.held/c.reported:null,
        recoveredWithinTwo:c.losses?c.found/c.losses:null};
    }
    s.byLayout=Object.fromEntries([...group(subset,r=>r.scatter?'scattered':'grouped')]
      .map(([k,q])=>[k,average(q)]));
    if(subset[0].pattern)s.byMovement=Object.fromEntries([...group(subset,r=>r.pattern)]
      .map(([k,q])=>[k,{n:q.length,...average(q)}]));
    const bodies=subset.flatMap(r=>r.bodies);
    s.byRig=Object.fromEntries([...group(bodies,b=>b.id)].map(([id,g])=>[id,
      {falls:mean(g.map(r=>r.falls)),far:mean(g.map(r=>r.falls-r.fallenNear)),
        pressure:mean(g.map(r=>r.pressure))/(rows[0].seconds*50)}]));
  }
  return out;
}
function paired(rows,one,two,match=r=>r.mode){
  const groups=group(rows,r=>r.seed);
  const deltas=Array.from(groups.values(),arr=>{
    const a=arr.filter(r=>match(r)===one),b=arr.filter(r=>match(r)===two);
    assert.ok(a.length&&a.length===b.length);
    const before=average(b),after=average(a);
    return fields(keys,k=>after[k]-before[k]);
  });
  return {layouts:deltas.length,interval:differences(deltas,fields(keys,k=>r=>r[k]))};
}
function describe(rows){
  const modes=[...new Set(rows.map(r=>r.mode))];
  const layout=group(rows,r=>r.seed+'/'+r.guard);
  for(const arr of layout.values()){
    assert.deepEqual(arr.map(r=>r.mode),modes);
    for(const r of arr){
      assert.equal(r.scatter,arr[0].scatter);
      assert.equal(r.pattern,arr[0].pattern);
      assert.equal(r.actors,arr[0].actors);
      assert.equal(r.seconds,arr[0].seconds);
    }
  }
  const result={summary:summary(rows),huntMinus:fields(modes.filter(m=>m!=='hunt'),m=>paired(rows,'hunt',m))};
  if(modes.includes('sight')&&modes.includes('last'))result.sightMinusLast=paired(rows,'sight','last');
  return result;
}
// Route comparisons are always on the same map with identical start poses.
// The moving player will also react to changed threats via its usual policy.
function motion(rows,other){
  const groups=group(rows,r=>r.seed+'/'+r.guard),res=[];
  for(const arr of groups.values()){
    const a=arr.find(r=>r.mode==='hunt'),b=arr.find(r=>r.mode===other);
    assert.ok(a&&b&&a.route.length===b.route.length);
    const changed=a.identities.filter((v,i)=>v!==b.identities[i]).length;
    if(other!=='shuffle'&&blend(other)==='mixed')assert.equal(changed,0);
    const samples=[];
    for(const t of [1,3,6,12,16]){
      if(t>a.seconds)continue;
      const i=t*5-1,va=a.route[i],vb=b.route[i],d=[];
      assert.equal(va.length,2*(a.actors+1));
      for(let k=2;k<va.length;k+=2)d.push(Math.hypot(va[k]-vb[k],va[k+1]-vb[k+1]));
      samples.push({t,metres:mean(d),overHalf:d.filter(v=>v>.5).length/d.length});
    }
    const first=r=>r.events.find(e=>e.damage>0);
    const fa=first(a),fb=first(b);
    assert.equal(!!fa,!!a.hit);assert.equal(!!fb,!!b.hit);
    // A miss has no first attacker. Keep it separate from a change of
    // attacker among chases where both packs made contact.
    const struck=r=>new Set(r.events.filter(e=>e.damage>0).map(e=>e.i));
    const sa=struck(a),sb=struck(b);
    const union=sa.union(sb).size;
    res.push({changed,samples,hitPair:!!fa&&!!fb,changedHit:!!fa!==!!fb,
      first:fa?.i!==fb?.i,kind:fa?.kind!==fb?.kind,
      timing:Math.abs((fa?.t??a.seconds)-(fb?.t??b.seconds)),damage:Math.abs(a.damage-b.damage),
      union,distinct:sa.symmetricDifference(sb).size});
  }
  const both=res.filter(r=>r.hitPair),either=res.filter(r=>r.union);
  const fraction=(list,key)=>list.length?mean(list.map(r=>+r[key])):null;
  return {n:res.length,reassigned:mean(res.map(r=>r.changed)),
    hits:{both:both.length,onlyOne:res.filter(r=>r.changedHit).length,neither:res.length-either.length,
      firstAttackerChangedWhenBothHit:fraction(both,'first'),
      firstAttackKindChangedWhenBothHit:fraction(both,'kind'),
      firstTimeMeanAbsoluteDeltaWhenBothHit:fraction(both,'timing'),
      attackerSetDistanceWhenEitherHit:either.length?mean(either.map(r=>r.distinct/r.union)):null,
      damageMeanAbsoluteDelta:mean(res.map(r=>r.damage))},
    samples:res[0].samples.map(({t},i)=>({t,metres:mean(res.map(r=>r.samples[i].metres)),
      overHalf:mean(res.map(r=>r.samples[i].overHalf))}))};
}

const [input,output]=process.argv.slice(2);
const rows=(await readFile(input,'utf8')).trim().split('\n').map(JSON.parse);
const modes=[...new Set(rows.map(r=>r.mode))];
assert.ok(modes.includes('hunt'));
keys.push('hpLost','depleted');
if(rows[0].events)keys.push('survival','attackersToZero');
for(const r of rows){
  r.timeToHit=r.firstHit??r.seconds;
  r.timeToTouch=r.firstTouch??r.seconds;
  r.multi=+(r.attackers>1);
  r.hpLost=Math.min(100,r.damage);
  r.depleted=+(r.damage>=100);
  if(r.events){
    let sum=0,end=r.seconds;
    const attackers=new Set();
    for(const e of r.events){
      if(e.damage>0)attackers.add(e.i);
      sum+=e.damage;
      if(sum>=100){end=e.t;break}
    }
    assert.equal(Math.min(100,sum),r.hpLost);
    r.survival=end;
    r.attackersToZero=attackers.size;
  }
  r.farFalls=r.bodies.reduce((n,b)=>n+b.falls-b.fallenNear,0);
  if(!r.guard)assert.equal(r.shoves+r.parries,0);
}
const report={actors:rows[0].actors,seconds:rows[0].seconds,layouts:new Set(rows.map(r=>r.seed)).size,
  modes,...describe(rows)};
if(new Set(rows.map(r=>r.guard)).size===2){
  const same=Array.from(group(rows,r=>r.seed).values()).every(arr=>arr.length===modes.length*2);
  if(same){
    report.defense=fields(modes,m=>paired(rows.filter(r=>r.mode===m),true,false,r=>r.guard));
    report.guarded=describe(rows.filter(r=>r.guard));
    report.open=describe(rows.filter(r=>!r.guard));
  }
}
if(rows[0].route)report.motion=fields(modes.filter(m=>m!=='hunt'),m=>motion(rows,m));
report.columns=['seed','guard','scatter','mode',...(rows[0].pattern?['pattern']:[]),...keys];
report.samples=rows.map(r=>report.columns.map(k=>r[k]));
for(const [m,r] of Object.entries(report.summary)){
  console.log(m,JSON.stringify(fields(['n','hit','damage','attackers','latches','upright','falls','farFalls','pincer','threat'],k=>r[k]),rounded));
}
console.log('Layouts',report.layouts,'guarded pairs',!!report.guarded);
await writeFile(output,JSON.stringify(report,rounded)+'\n');
