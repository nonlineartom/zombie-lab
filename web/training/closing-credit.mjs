// Descriptive breakdown of the frozen full-pack results. Preserve the player
// health cap and the action ordering already used in closing-match.mjs.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {differences,mean,rounded} from './matched.mjs';

const root='../evidence/hunt/cut';
const read=name=>readFile(join(root,name+'.json'),'utf8').then(JSON.parse);
const test=await read('test');
const {learned}=test.selection;
const keys=['cleverHP','otherHP','cleverFalls','otherFalls'];
const byKey=f=>Object.fromEntries(keys.map(k=>[k,f(k)]));

// Only the per-Clever means were rounded to six decimals during export.
// The underlying outcomes are integer HP and whole falls.
function sum(value,n,total){
  const estimate=value*n;
  const v=Math.round(estimate);
  assert.ok(Number.isInteger(total)&&v>=0&&v<=total);
  assert.ok(Math.abs(v-estimate)<=n*5.01e-7);
  return v;
}
function breakdown(t){
  const n=[...t.roles].filter(r=>r==='c').length;
  assert.ok(n>0&&n<t.roles.length);
  function stats(key){
    const m=t.outcomes[key];
    const cleverHP=sum(m.hp,n,m.pack);
    const cleverFalls=sum(m.fall,n,m.teamFalls);
    return {cleverHP,otherHP:m.pack-cleverHP,cleverFalls,otherFalls:m.teamFalls-cleverFalls};
  }
  return {n,hold:stats('hold'),model:stats(learned)};
}
function describe(rows,expected){
  const pairs=rows.map(breakdown);
  const average=who=>byKey(k=>mean(pairs.map(t=>t[who][k])));
  const delta=differences(pairs,byKey(k=>t=>t.model[k]-t.hold[k]));
  for(const [a,b,total] of [['cleverHP','otherHP','pack'],['cleverFalls','otherFalls','teamFalls']]){
    const actual=delta[a].delta+delta[b].delta;
    assert.ok(Math.abs(actual-expected.advantage.hold[total].delta)<.000001);
  }
  return {layouts:pairs.length,meanClever:mean(pairs.map(t=>t.n)),usual:average('hold'),
    learned:average('model'),difference:delta};
}
const out={learned,cap:100,seconds:16,all:describe(test.rows,test.all),
  pilot:describe(test.rows.filter(t=>!t.pattern),test.pilot),
  commands:describe(test.rows.filter(t=>t.pattern),test.commands)};
assert.equal(out.all.layouts,out.pilot.layouts+out.commands.layouts);
const json=JSON.stringify(out,rounded,2)+'\n';
if(process.argv[2]==='--verify'){
  assert.deepEqual(JSON.parse(json),await read('credit'));
  console.log('Damage and falls reconciled for',out.all.layouts,'matched starts.');
}else{
  assert.equal(process.argv.length,2);
  await writeFile(join(root,'credit.json'),json);
  console.log(JSON.parse(json).all);
}
