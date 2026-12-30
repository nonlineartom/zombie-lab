import {ambushTeam} from './ambush.ts';
import {physicalBudgets} from './physicalBudget.ts';
import {blend,lineup} from './persona.ts';

// Master links can change the pack draw and spectator settings, never
// replace the frame URL or inject film options.
export function huntLink(defaults:string,q:URLSearchParams){
  const base=new URLSearchParams(defaults);
  if(!base.has('hunt'))throw Error('Expected a pack scene');
  const four=ambushTeam(base)!==undefined;
  const team=q.get('team');
  const order=lineup(q,base);
  if(order)base.set('roles',order);
  if(four&&(team==='1'||team==='2'))base.set('team',team);
  if(q.has('hunt'))base.set('hunt',blend(q.get('hunt'),four));
  for(const key of ['seed','shuffle']){
    const value=q.get(key);
    if(value!==null&&/^\d{1,10}$/.test(value))base.set(key,String(+value>>>0));
  }
  const size=q.get('crowd');
  if(base.has('crowd')){
    if(size&&['100','500','1000','3000','6000'].includes(size))base.set('crowd',size);
    const near=q.get('near');
    if(near&&physicalBudgets.some(n=>String(n)===near))base.set('near',near);
    // A missing flag in a shared link means the default. Give changes
    // that remove a default flag their own round-trippable names.
    if(q.has('fixed')){
      base.set('fixed','1');base.delete('handoff');base.delete('forward');
    }
    if(q.has('uniform')){
      base.set('uniform','1');base.delete('waves');
    }else if(q.has('surges'))base.set('surges','1');
  }
  if(base.get('cast')==='all'&&q.has('surges')){
    base.set('surges','1');
    if(q.has('soloTiming'))base.set('soloTiming','1');
  }
  const view=q.get('view'),who=q.get('who');
  if(view&&['track','close','wide','eyes'].includes(view))base.set('view',view);
  if(view==='close'&&who&&/^\d{1,2}$/.test(who))base.set('who',who);
  for(const flag of ['quiet','scatter','untagged','sight'])if(q.has(flag))base.set(flag,'1');
  if(base.get('shuffle')==='0')base.delete('shuffle');
  const diff=new URLSearchParams(),original=new URLSearchParams(defaults);
  base.forEach((value,key)=>{if(original.get(key)!==value)diff.set(key,value)});
  return {query:base.toString(),suffix:diff.size?'&'+diff.toString():''};
}
