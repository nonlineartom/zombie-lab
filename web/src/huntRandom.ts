// Mulberry32. Pack training scenarios and the playable four-body setup
// share a seed stream separate from the regular yard and gait streams.
export function huntRandom(seed:number){
  let v=seed>>>0;
  return ()=>{
    v=(v+0x6D2B79F5)|0;
    let a=Math.imul(v^(v>>>15),v|1);
    a^=a+Math.imul(a^(a>>>7),a|61);
    return ((a^(a>>>14))>>>0)/4294967296;
  };
}
