import {blend} from './persona.ts';

// Master links can change the pack draw and spectator settings, never
// replace the frame URL, enable a different solver or inject film options.
export function huntLink(defaults:string,q:URLSearchParams){
  const base=new URLSearchParams(defaults);
  if(!base.has('hunt'))throw Error('Expected a pack scene');
  if(q.has('hunt'))base.set('hunt',blend(q.get('hunt')));
  for(const key of ['seed','shuffle']){
    const value=q.get(key);
    if(value!==null&&/^\d{1,10}$/.test(value))base.set(key,String(+value>>>0));
  }
  const size=q.get('crowd');
  if(base.has('crowd')&&size&&['100','500','1000','3000','6000'].includes(size))base.set('crowd',size);
  const view=q.get('view'),who=q.get('who');
  if(view&&['track','close','wide','eyes'].includes(view))base.set('view',view);
  if(view==='close'&&who&&/^\d{1,2}$/.test(who))base.set('who',who);
  for(const flag of ['quiet','scatter','untagged'])if(q.has(flag))base.set(flag,'1');
  if(base.get('shuffle')==='0')base.delete('shuffle');
  const diff=new URLSearchParams(),original=new URLSearchParams(defaults);
  base.forEach((value,key)=>{if(original.get(key)!==value)diff.set(key,value)});
  return {query:base.toString(),suffix:diff.size?'&'+diff.toString():''};
}
