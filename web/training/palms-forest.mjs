// Learn which residual is safe and productive from only the observation
// available when a side surface first enters range. Split on differences
// between returns for the *same* launch to avoid learning course difficulty.
import {rand,read,save} from './palms-pool.mjs';
import {selectRoute} from './palms-route.mjs';
const [source,name,options='{}']=process.argv.slice(2);
const {seed=64711,features=16,leaves=[10,22],depths=[5,8],trees=24,
   values=[.1,.35,.65,1.2],holdout=.21,use=[],all=false}=JSON.parse(options);
const {data,layers,models}=await read(source);
const chosen=use.length?use:models.map((_,i)=>i),count=chosen.length;
const raw=chosen.indexOf(0);
if(raw<0||models[0]!=='raw')throw Error('Keep original actor in the cohort');
const sat=x=>Math.min(1,Math.max(0,x));
const assist=t=>t[0]&&t[3]>=.05&&t[4]>=8;
const lift=t=>assist(t)&&t[5]>=.02;
function score(t,value){
 const [deck,clean,hit,plant,impulse,stride,recovery,,,stun,progress,first]=t;
 const supported=Number(assist(t));
 const press=.44*sat(plant/.12)*sat(impulse/15)+.27*sat(stride/.04)+.29*sat(recovery/.045);
 return deck+.27*clean+.10*hit+value*(.6*supported+deck*.62*press)-
    .13*sat(stun)+.10*progress+.06*deck*sat((7-first)/2);
}
function fit(rows,depth,min,value,trees){
 const rng=rand(seed),p=rows[0].x.length;
 const samples=rows.map(r=>{
   const y=chosen.map(i=>score(r.a[i],value)),base=y.reduce((s,z)=>s+z,0)/count;
   return {x:r.x,y:y.map(z=>z-base)};
 });
 const grow=(a,d)=>{
    const total=new Float64Array(count);
    for(const r of a)for(let i=0;i<count;i++)total[i]+=r.y[i];
    const leaf=()=>Array.from(total,v=>+(v/(a.length+1)).toFixed(5));
    if(d===0||a.length<2*min)return leaf();
    let best=-1,k=-1,cut=0;
    const cols=new Set();
    while(cols.size<Math.min(features,p))cols.add(Math.floor(rng()*p));
    for(const j of cols){
      const sorted=a.slice().sort((u,v)=>u.x[j]-v.x[j]);
      if(sorted[0].x[j]===sorted.at(-1).x[j])continue;
      const lo=new Float64Array(count);
      for(let h=1;h<=a.length-min;h++){
        for(let i=0;i<count;i++)lo[i]+=sorted[h-1].y[i];
        if(h<min||sorted[h-1].x[j]===sorted[h].x[j])continue;
        let gain=0;
        for(let i=0;i<count;i++){
          const diff=lo[i]-total[i]*h/a.length;
          gain+=diff*diff;
        }
        gain*=a.length/(h*(a.length-h));
        if(gain>best){best=gain;k=j;cut=(sorted[h-1].x[j]+sorted[h].x[j])/2}
      }
    }
    if(k<0||best<.0002)return leaf();
    const left=[],right=[];
    for(const r of a)(r.x[k]<cut?left:right).push(r);
    return [k,+cut.toFixed(7),grow(left,d-1),grow(right,d-1)];
 };
 const forest=Array.from({length:trees},()=>grow(samples.filter(()=>rng()<.84),depth));
 return {layers:chosen.map(i=>layers[i]),forest};
}
const rng=rand(seed+7),train=[],test=[];
for(const x of data)(rng()<holdout?test:train).push(x);
function metrics(rows,select){
 const counts=Array(count).fill(0),a=rows.map(r=>{const i=select(r);counts[i]++;return r.a[chosen[i]]});
 const n=f=>a.filter(f).length;
 return {n:a.length,deck:n(t=>t[0]),clean:n(t=>t[1]),reached:n(t=>t[2]),assist:n(assist),lift:n(lift),
   recover:n(t=>assist(t)&&t[6]>=.02),stun:n(t=>t[9]>0),counts};
}
const report=[];
const base=metrics(test,()=>raw);
console.log('original',base);
for(let i=1;i<count;i++)console.log(models[chosen[i]],metrics(test,()=>i));
let best=-Infinity,choice;
for(const depth of depths)for(const min of leaves)for(const value of values){
 const route=fit(train,depth,min,value,trees),m=metrics(test,r=>selectRoute(route,r.x));
 const s=1.30*m.deck+.53*m.clean+.16*m.reached+.54*m.assist+.26*m.lift+.13*m.recover-.29*m.stun-
    1.75*Math.max(0,base.deck-m.deck);
 const q={depth,min,value,score:s,...m};
 report.push(q);
 if(s>best){best=s;choice=q}
 console.log(depth,min,value,m.deck,m.clean,m.assist,m.lift,m.recover,s.toFixed(2));
}
console.log('chosen',choice);
const route=fit(data,choice.depth,choice.min,choice.value,trees);
await save(name,{weights:[],route,models:chosen.map(i=>models[i]),base,choice,source,seed});
if(all)await save(name+'-scores',report);
