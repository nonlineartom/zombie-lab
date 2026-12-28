import {pileLab} from './pile.mjs';
const options=JSON.parse(process.argv[2]??'{}');
const {run,h}=await pileLab(options);
let state=options.start??321;
const rnd=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296};
try{
 for(let k=0;k<(options.count??60);k++){
  const seed=state,speed=.79+rnd()*.50,x=(options.x??-3.12)-rnd()*(options.dx??1.04),y=(options.y??0)+(rnd()-.5)*(options.dy??.72),yaw=(rnd()-.5)*(options.dyaw??.42);
  const policy=(options.policies??['footing','raw','pressure','brace'])[k%(options.policies?.length??4)];
  const u=run({seed,speed,x,y,yaw,policy,ground:options.ground},options.seconds??5.4);
  console.log(JSON.stringify(u));
 }
}finally{h.dispose()}
