import { profiles, type Profile } from './attentionModel.ts';
import { draw } from './persona.ts';

export type AttentionMix = 'balanced' | Profile | readonly [number,number,number,number,number];

export function checkMix(mix:AttentionMix){
  if(typeof mix==='string'){
    if(mix!=='balanced'&&!profiles.includes(mix))throw Error('Unknown attention profile');
    return mix;
  }
  const sum=mix.reduce((s,x)=>s+x,0);
  if(mix.length!==5||!Number.isFinite(sum)||sum<=0||mix.some(x=>x<0))
    throw Error('Invalid attention mix');
  return [...mix] as const;
}

// Independent of the four pursuit roles, their shuffles and the solver RNG.
// Each complete group of five ids gets a fresh seeded permutation.
export function profileIndex(seed:number,id:number,mix:AttentionMix='balanced'){
  if(typeof mix!=='string'){
    let x=draw(seed,id,180)*mix.reduce((s,w)=>s+w,0);
    for(let k=0;k<4;k++)if((x-=mix[k])<0)return k;
    return 4;
  }
  if(mix!=='balanced')return profiles.indexOf(mix);
  let index=id%5;
  for(let k=4;k>0;k--){
    const j=Math.floor(draw(seed,Math.floor(id/5),181+k)*(k+1));
    if(index===k)index=j;
    else if(index===j)index=k;
  }
  return index;
}
