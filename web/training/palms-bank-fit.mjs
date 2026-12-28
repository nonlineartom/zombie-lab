// Fit paired return differences instead of wins alone. This removes the
// benefit of recognising starts that any policy already handles equally.
// Three independent channels trade off safe passage, useful load, and
// simultaneous motion under load. Train/validation use only lower-half seeds.
import assert from 'node:assert/strict';
import {rand,read,save} from './palms-pool.mjs';
import {selectRoute} from './palms-route.mjs';
const [file,target,config='{}']=process.argv.slice(2);
const {seed=90481,trees=32,folds=4,features=16,menu=[],shapes=[[6,10],[8,6],[6,20]],safety=.99,support=false,focus=false,additional}=JSON.parse(config);
const {data,layers,models,push,count}=await read(file);
assert.equal(data.length,count);
const use=menu.length?menu:models.map((_,i)=>i);
if(additional){
 const more=await read(additional);
 assert.deepEqual(more.push,push);
 const required=new Set([...use,...more.data.map(r=>r.load2)]);
 for(const i of required)assert.deepEqual(more.layers[i],layers[i]);
 data.push(...more.data);
}
assert.equal(new Set(data.map(r=>r.id)).size,data.length);
assert.ok(data.every(r=>r.id>=0&&r.id<2**31));
const size=use.length,channels=3*size;
const clip=x=>Math.min(1,Math.max(x,0));
const good=t=>!!(t[1]&&t[3]>=.05&&t[4]>=8);
const heavy=t=>good(t)&&t[3]>=.12&&t[4]>=20&&t[13]>=3;
const rising=t=>good(t)&&t[5]>=.02;
function objectives(t){
 const [deck,clean,hit,plant,impulse,stride,recovery,travel,lift,stun,prog,at,rise,work,fall]=t;
 const complete=deck+.32*clean+.09*hit+.06*prog-.12*fall-.08*clip(stun)+.04*deck*clip((8-at)*.5);
 const bearing=.32*clip(plant/.15)+.22*clip(impulse/30)+.15*clip(work/6);
 const balance=clean*(.67*good(t)+.52*heavy(t)+bearing*.52);
 const moving=good(t)?(.7*rising(t)+.42*clip(stride/.055)+.30*clip(rise/.04)+.18*clip(recovery/.06)+.14*clip(lift/.03)):0;
 if(focus){
   // Concentrate the movement score on sustained vertical effort. A
   // stationary catch, an airborne rise or a stumble earns no such bonus.
   const strong=rising(t)&&heavy(t)&&rise>=.02;
   const climbing=good(t)?1.6*strong+1.25*rising(t)+.45*clip(stride/.045)+.25*clip(lift/.03):0;
   return [complete,balance,climbing];
 }
 return [complete,balance,moving];
}
const samples=data.map((r,i)=>{
 const u=use.map(k=>objectives(r.a[k]));
 const y=new Float64Array(channels);
 for(let k=0;k<3;k++){
   const mean=u.reduce((z,v)=>z+v[k],0)/size;
   for(let j=0;j<size;j++)y[k*size+j]=u[j][k]-mean;
 }
 return {x:r.x,y,i};
});
function train(rows,[depth,min],seed,n){
 const rng=rand(seed),featuresTotal=rows[0].x.length;
 const grow=(a,d)=>{
   const N=a.length,total=new Float64Array(channels),bucket=new Float64Array(channels);
   for(const r of a)for(let k=0;k<channels;k++)total[k]+=r.y[k];
   const leaf=()=>({value:total.map(v=>v/(N+3))});
   if(!d||N<2*min)return leaf();
   const cols=new Set();while(cols.size<Math.min(features,featuresTotal))cols.add(Math.floor(rng()*featuresTotal));
   let best=.003,axis=-1,cut=0;
   for(const j of cols){
     const s=a.slice().sort((p,q)=>p.x[j]-q.x[j]);
     if(s[0].x[j]===s[N-1].x[j])continue;
     bucket.fill(0);
     for(let h=1;h<=N-min;h++){
       const y=s[h-1].y;
       for(let k=0;k<channels;k++)bucket[k]+=y[k];
       if(h<min||s[h-1].x[j]===s[h].x[j])continue;
       let gain=0;
       const ratio=h/N;
       for(let k=0;k<channels;k++){
         const z=bucket[k]-total[k]*ratio;
         gain+=z*z*(k<size?1:k<2*size?.58:.42);
       }
       gain*=N/(h*(N-h));
       if(gain>best){best=gain;axis=j;cut=(s[h-1].x[j]+s[h].x[j])*.5}
     }
   }
   if(axis<0)return leaf();
   const lt=[],ge=[];
   for(const r of a)(r.x[axis]<cut?lt:ge).push(r);
   return {axis,cut,left:grow(lt,d-1),right:grow(ge,d-1)};
 };
 return Array.from({length:n},()=>grow(rows.filter(()=>rng()<.84),depth));
}
function evaluate(forest,x){
 const y=new Float64Array(channels);
 for(let t of forest){
   while(!t.value)t=x[t.axis]<t.cut?t.left:t.right;
   for(let k=0;k<channels;k++)y[k]+=t.value[k];
 }
 return y;
}
function combine(y,i,a,b){return y[i]+a*y[size+i]+b*y[2*size+i]}
function decide(y,a,b){
 let pick=0;
 for(let i=1;i<size;i++)if(combine(y,i,a,b)>combine(y,pick,a,b))pick=i;
 return use[pick];
}
function pack(t,a,b){
 if(!t.value)return [t.axis,+t.cut.toFixed(7),pack(t.left,a,b),pack(t.right,a,b)];
 return use.map((_,j)=>+combine(t.value,j,a,b).toFixed(5));
}
function metrics(select){
 const a=data.map((r,i)=>r.a[select(r,i)]),n=p=>a.filter(p).length;
 return {deck:n(t=>t[0]),clean:n(t=>t[1]),hit:n(t=>t[2]),help:n(good),heavy:n(heavy),rise:n(rising),
         strong:n(t=>rising(t)&&heavy(t)&&t[12]>=.02),fall:n(t=>t[14])};
}
const base=metrics(r=>r.load2);
const value=q=>focus?
 .72*q.deck+.45*q.clean+.10*q.hit-.09*q.fall+.58*q.help+1.8*q.heavy+4.7*q.rise+6.2*q.strong
 -9*Math.max(0,base.deck*safety-q.deck)-5*Math.max(0,base.clean*safety-q.clean):
 support?
 .8*q.deck+.65*q.clean+.1*q.hit-.14*q.fall+1.7*q.help+1.75*q.heavy+3*q.rise+1.6*q.strong
 -7*Math.max(0,base.deck*safety-q.deck)-4*Math.max(0,base.clean*safety-q.clean):
 1.65*q.deck+.62*q.clean+.11*q.hit-.21*q.fall+.99*q.help+.76*q.heavy+1.35*q.rise+.30*q.strong
 -4.5*Math.max(0,base.deck*safety-q.deck)-2*Math.max(0,base.clean*safety-q.clean);
const scores=[];
console.log('baseline',JSON.stringify(base));
for(const [j,shape] of shapes.entries()){
 const out=new Array(data.length);
 for(let i=0;i<folds;i++){
    const f=train(samples.filter(r=>r.i%folds!==i),shape,seed+j*56+i,Math.min(24,trees));
    for(const s of samples)if(s.i%folds===i)out[s.i]=evaluate(f,s.x);
 }
 const motion=focus?[.3,.6,1,1.5,2.2,3,4,6,8,12,18]:[0,.30,.65,1.1,1.8,2.7];
 for(const a of [0,.16,.35,.53,.72,1,1.35,2,2.8])for(const b of motion){
    const m=metrics((_,i)=>decide(out[i],a,b));
    scores.push({shape,a,b,value:+value(m).toFixed(4),...m});
 }
 console.log('folds',shape,JSON.stringify(scores.filter(s=>s.shape===shape).sort((a,b)=>b.value-a.value)[0]));
}
scores.sort((a,b)=>b.value-a.value);
const top=scores[0];
const forest=train(samples,top.shape,seed*3+255,trees);
const route={layers:use.map(j=>layers[j]),forest:forest.map(t=>pack(t,top.a,top.b))};
const packed=JSON.parse(JSON.stringify(route));
let mismatch=0;
for(const s of samples)if(use[selectRoute(packed,s.x)]!==decide(evaluate(forest,s.x),top.a,top.b))mismatch++;
console.log('chosen',JSON.stringify(top),'quantisation changes',mismatch,'of',data.length);
await save(target,{weights:[],route,push,choice:top,models:use.map(j=>models[j]),source:file,seed});
await save(target+'-no-pressure',{weights:[],route});
await save(target+'-scores',{config:JSON.parse(config),base,scores});
