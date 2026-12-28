import {pileLab} from './pile.mjs';
const opts=JSON.parse(process.argv[2]||'{}');
for(const active of opts.active??[8,4,6,7,5,0]){
 for(const layout of opts.layouts??['low','long','bridge']){
 try{
 const {run,h}=await pileLab({...opts,layout,active});
 try{
 const policies=active===4?['raw']:opts.policies??['raw','footing','pressure'];
 for(const policy of policies)for(let k=0;k<(opts.reps??3);k++){
   const x=(opts.x??-3.6)+k*.15,trial=run({...opts,policy,x,seed:k,speed:active===4?1.3:1.15,y:(k%3-1)*.06},active===4?opts.crawl??19:opts.seconds??5.25);
   console.log(JSON.stringify(trial,(k,v)=>typeof v==='number'?+v.toFixed(5):v));
 }
 }finally{h.dispose()}
 }catch(e){console.error(layout,active,e.message)}
 }
}
