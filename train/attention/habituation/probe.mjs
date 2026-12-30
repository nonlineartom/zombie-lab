// One paired exercise with the archived fits. No renderer or training needed.
import {parseArgs} from 'node:util';
import {matched,compare,bands,B,near} from './trial.mjs';
import {load,sensitised,seeds} from './weights.mjs';

const usage=`node train/attention/habituation/probe.mjs [options]
Compare identical starting poses after different sound histories.

  --seed 82000          Layout seed
  --fit 317             Paired model set (317, 593 or 883)
  --shape moving        moving or fixed
  --history 5           Prior encounters (0–12, latest six remembered)
  --reports empty       empty, unchecked or confirmed
  --gap 4               Seconds since the last pulse (at least 2.5)
  --sound same          same, similar or novel on the final encounter
  --excitement 1        Reward for a familiar sound (0–1)
  --joining 1           Extra reward for an aligned call (0–1)
  --recall-only         Omit the optional renewal model
  --id 33               Also report one walker (0–47)
  --json                Return numbers and id lists as JSON`;

export function probe(args){
  const text=['seed','fit','shape','history','reports','gap','sound','excitement','joining','id'];
  const opts=Object.fromEntries(text.map(key=>[key,{type:'string'}]));
  for(const k of ['help','recall-only','json'])opts[k]={type:'boolean'};
  const {values:v}=parseArgs({args,options:opts});
  if(v.help)return usage;
  const number=(key,defaultValue,min,max,whole=false)=>{
    const value=v[key]??String(defaultValue),x=Number(value);
    if(!value.trim()||!Number.isFinite(x)||x<min||x>max||(whole&&!Number.isInteger(x)))
      throw Error('Invalid --'+key);
    return x;
  };
  const one=(key,choices)=>{
    const value=v[key]??choices[0];
    if(!choices.includes(value))throw Error('Invalid --'+key);
    return value;
  };
  const seed=number('seed',82000,0,0xffffffff,true),fit=number('fit',317,0,1000,true);
  if(!seeds.includes(fit))throw Error('Unknown fit');
  const id=v.id===undefined?null:number('id',0,0,47,true);
  const history=number('history',5,0,12,true),gap=number('gap',4,2.5,86400);
  const shape=one('shape',['moving','fixed']),reports=one('reports',['empty','unchecked','confirmed']);
  const sound=one('sound',['same','similar','novel']),recallOnly=!!v['recall-only'];
  if(recallOnly&&(v.excitement!==undefined||v.joining!==undefined))
    throw Error('Excitement and joining require the renewal model');
  const w=recallOnly?load(fit):sensitised(fit);
  w.excitement=number('excitement',1,0,1);
  w.joining=number('joining',1,0,1);
  const opt={fixed:shape==='fixed',history,gap,found:reports==='confirmed',unchecked:reports==='unchecked',
    sound:{same:undefined,similar:near,novel:B}[sound]};
  const quiet=matched(seed,w,{silent:true});
  const test=o=>compare(matched(seed,w,o),quiet);
  const first=test({...opt,history:0}),last=test(opt),muted=test({...opt,mute:'persistent'});
  const count=(a,key)=>a.reduce((s,r)=>s+r[key],0);
  const summary=rows=>{
    const group=xs=>({n:xs.length,held:count(xs,'held'),both:count(xs,'committed')});
    return {all:group(rows),...Object.fromEntries(bands.map(b=>[b,group(rows.filter(x=>x.band===b))]))};
  };
  const flips=(a,b)=>a.filter(x=>x.held&&!b[x.id].held).map(x=>x.id);
  const result={seed,fit,shape,reports,history,gap,sound,recallOnly,
    excitement:recallOnly?0:w.excitement,joining:recallOnly?0:w.joining,
    first:summary(first),after:summary(last),muted:summary(muted),
    lostSinceFirst:flips(first,last),joinedSinceFirst:flips(last,first),
    heldOnlyWithCalls:flips(last,muted),heldOnlyWhenMuted:flips(muted,last)};
  if(id!==null){
    const row=last[id],read=r=>({held:!!r.held,detour:!!r.diverted,expected:r.expected});
    result.walker={id,profile:row.profile,band:row.band,weight:row.rate,comparisons:row.history,
      first:read(first[id]),after:read(row),muted:read(muted[id])};
  }
  if(v.json)return JSON.stringify(result,null,2);
  const lines=[seed+' · fit '+fit+' · '+shape+' · '+history+' prior · '+reports+
    ' · '+gap+' s gap · '+sound+' sound','Each cell shows sustained choices / sustained choices with detours.',
    'Group (size)      First      After      Muted'];
  for(const band of ['all',...bands]){
    const cell=k=>String(result[k][band].held+'/'+result[k][band].both).padEnd(11);
    lines.push((band+' ('+result.first[band].n+')').padEnd(18)+cell('first')+cell('after')+cell('muted').trimEnd());
  }
  const list=a=>a.length?a.join(', '):'none';
  lines.push('Dropped since first · '+list(result.lostSinceFirst),'Joined since first · '+list(result.joinedSinceFirst),
    'Held only with persistent calls · '+list(result.heldOnlyWithCalls),
    'Held only when those calls were muted · '+list(result.heldOnlyWhenMuted));
  if(result.walker)lines.push(JSON.stringify(result.walker,null,2));
  return lines.join('\n');
}
if(import.meta.main){
  try{console.log(probe(process.argv.slice(2)))}
  catch(error){console.error(error.message+'\n'+usage);process.exitCode=1}
}
