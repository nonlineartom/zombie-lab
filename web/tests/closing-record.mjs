import assert from 'node:assert/strict';
import {candidates,verifyReplay,forecastOptions,cue} from '../training/closing-record.mjs';

const y=new Float32Array(36);
y[1]=.527;y[3]=.4751;y[5]=.0308;y[6]=.0768;
y[28]=-.66;y[30]=.18;y[32]=1;
const forecast=forecastOptions(y);
assert.deepEqual(forecast,[[53,475,31,77],[0,0,0,0],[0,0,0,0],[-66,180,1000,0]]);

const selection={learned:'steady',fixed:'short'};
const modes=['usual','learned','fixed','random'];
const src=[],entries=[];
for(const mode of ['wild','hunt'])for(const scatter of [true,false])for(const gain of [true,false]){
  const idx=src.length,seed=8-idx,who=idx%3?25:0;
  const base={seed,mode,scatter,seconds:1},roles=Array(26).fill(0);
  roles[who]=3;
  const outcomes={},routes={};
  for(const [j,key] of ['hold','steady','short','random'].entries()){
    const choice=[0,3,2,1][j];
    const hit=j===1?gain:!gain;
    const chosen=[0,0,0,0];chosen[choice]++;
    outcomes[key]={pack:hit?7:0,mask:hit?1<<who:0,chosen};
    const steps=roles.map((_,i)=>i===who?[[0,choice,42,-918,2000,3,forecast]]:[]);
    routes[modes[j]]={roles,steps,xy:Array(270).fill(0),events:hit?[[245,who,'hand',7,0,0]]:[]};
  }
  src.push({...base,roles:roles.map(x=>x?'c':'a').join(''),guard:true,outcomes});
  entries.push({...base,who,at:0,gain,start:Array(54).fill(0),routes:{1:routes}});
}
const t=src[2];
const pool=[...src,{...t,guard:false},{...t,pattern:'circle'},{...t,seed:1},{...t,seed:55}];
const picks=(gain)=>candidates(pool,'steady','wild',false,gain).map(({t,ids})=>[t.seed,ids]);
assert.deepEqual(picks(true),[[1,[25]],[6,[25]],[55,[25]]]);
assert.deepEqual(picks(false),[[5,[0]]]);
const group={n:26,closing:true,fixed:'short',modes,entries};
verifyReplay(group,src,selection);
for(const mutate of [
  s=>s.routes[1].learned.events[0][1]=2,
  s=>s.routes[1].fixed.steps[0][0][1]=1,
  s=>s.routes[1].random.steps[0][0][0]=70,
  s=>s.routes[1].learned.steps[0][0][5]=0,
  s=>s.routes[1].random.steps[0][0][6][1][2]=1001,
  s=>s.routes[1].usual.xy.pop(),
  s=>s.gain=false,
  s=>s.at=200,
  s=>s.who=1,
]){
  const copy=structuredClone(group);
  mutate(copy.entries[0]);
  assert.throws(()=>verifyReplay(copy,src,selection),assert.AssertionError);
}
const trial=structuredClone(group),second=structuredClone(src);
trial.split=true;
trial.modes=['previous','learned','usual','fixed','random'];
const extra=forecastOptions(new Float32Array(81));
assert.equal(extra.length,9);
for(const [j,s] of trial.entries.entries()){
  const routes=s.routes[1],outcomes=second[j].outcomes;
  for(const r of Object.values(outcomes))r.chosen.push(0,0,0,0,0);
  for(const r of Object.values(routes)){
    const step=r.steps[s.who][0];step[5]=7;step[6]=extra;
  }
  routes.learned.steps[s.who][0][1]=7;
  outcomes.steady.chosen[3]=0;outcomes.steady.chosen[7]=1;
  routes.previous=structuredClone(routes.usual);
  outcomes.previous=structuredClone(outcomes.hold);
}
verifyReplay(trial,second,selection);
const example=trial.entries[0],pair=example.routes[1];
assert.deepEqual(cue(pair,example.who,true),{i:0,at:0,gap:245});
const time=pair.learned.events[0];
time[0]=0;assert.equal(cue(pair,0,true),undefined);
time[0]=5001;assert.equal(cue(pair,0,true),undefined);
time[0]=245;
pair.previous.events.push([140,6,'hand',100,0,0]);
assert.equal(cue(pair,0,true),undefined);
pair.previous.events.pop();
pair.previous.steps[0][0][1]=4;
second[0].outcomes.previous.chosen=[0,0,0,0,1,0,0,0,0];
assert.throws(()=>verifyReplay(trial,second,selection),assert.AssertionError);
console.log('Matched Clever examples, gain and loss, decision times and damage reproduced.');
