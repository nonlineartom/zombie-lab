// A take selects terrain, a starting state and motor weights. Every action
// and every contact starting with the first substep is simulated live.
const slopes=[
  {key:'bank',asset:'incline',label:'Steep bank'},
  {key:'advance',asset:'advance',label:'Handhold'},
  {key:'five',asset:'five',label:'Five slopes'},
  {key:'transfer',asset:'transfer',label:'Switchback'},
  {key:'recover',asset:'transfer-rise',label:'Recovery'},
  {key:'load',asset:'transfer-load',label:'Palm push'},
  {key:'hold',asset:'transfer-brace',label:'High brace'},
  {key:'steady',asset:'banks-steady',label:'Double brace'},
  {key:'catch',asset:'banks-lift',label:'Backstep'},
] as const;
export const inclineFile=(key?:string)=>slopes.find(s=>s.key===key)?.asset;
export const piles=[
  {key:'hands',control:'walk',label:'48 cm pile'},
  {key:'three',control:'base51',label:'51 cm pile'},
  {key:'push',control:'base55',label:'55 cm pile'},
  {key:'boost',control:'base205',label:'2.05 m reach'}
] as const;
const moving=[
  {key:'live',label:'Eleven moving',asset:'active-climb'},
  {key:'balance',label:'Keep balance',asset:'active-balance'}
] as const;
export const activeFile=(key?:string)=>moving.find(s=>s.key===key)?.asset;
export const climbRuns=[...piles,...moving,...slopes];

// The camera never enters the policy. Each close view keeps the supporting
// hand or leading sole visible. Paired controls start at the same angle.
const lenses:Record<string,readonly [number,number,number]>={
  hands:[3.26,.095,.95], three:[3.36,.10,.992], push:[3.28,.075,.918],
  bank:[3.33,.068,.82], advance:[3.44,.075,.76], five:[3.51,-.09,.723],
  transfer:[3.41,.03,.805], recover:[3.48,-.093,.798], load:[3.91,.30,.66],
  hold:[3.045,.247,.71], steady:[3.51,.12,.55], catch:[3.635,.056,.58],
  boost:[3.975,-.106,1.332], live:[4.25,.31,1.64], balance:[4.25,.31,1.64], cutaway:[3.88,.29,.65]
};
export const climbLens=(key:string)=>lenses[key]??[.36,.05,.92];
