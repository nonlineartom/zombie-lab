// Local policy improvement. Estimate the sensitivity of contact, posture,
// and loop errors to feedback weights by re-solving nearby controls, then
// line-search the damped least squares step on the actual simulator.
import {evaluate,fitReflex} from './sprint-cycle.mjs';
import {rng} from './sprint-learn.mjs';
import {read,save} from './sprint-lab.mjs';
import assert from 'node:assert/strict';
function dot(x,y){
  let s=0;
  for(let i=0;i<x.length;i++)s+=x[i]*y[i];
  return s;
}
function solve(J,E,lambda){
  const n=J.length,A=J.map(x=>Float64Array.from(J,y=>dot(x,y))),b=Float64Array.from(J,x=>-dot(x,E));
  for(let i=0;i<n;i++){
    A[i][i]+=lambda;
    for(let j=i+1;j<n;j++){
      const f=A[j][i]/A[i][i];
      b[j]-=b[i]*f;
      for(let k=i;k<n;k++)A[j][k]-=A[i][k]*f;
    }
  }
  for(let i=n-1;i>=0;i--){
    for(let j=i+1;j<n;j++)b[i]-=A[i][j]*b[j];
    b[i]/=A[i][i];
  }
  return b;
}
const [name,raw]=process.argv.slice(2);
const args=JSON.parse(raw),{source,width,seed=23415,steps=34,columns=65,head=.73,flight=.015,v=.025}=args;
const src=await read(source),{cfg}=src,opts={...src.opts,...args},start=performance.now();
if(width)await fitReflex(cfg,src.weights,width,src);
assert(cfg.reflex);
const {u}=rng(seed),{trial,X,Q,H,T}=await evaluate(cfg,opts);
const change=(x,i,h)=>{const y=x.slice();y[i]+=h;return y};
function errors({a,b,m},run){
  if(run.n<=b+1)return null;
  const e=[],dx=X[b*45]-X[a*45],dy=X[b*45+1]-X[a*45+1];
  for(let h=0;h<15;h++){
    const weight=h===11||h===14?1.36:1;
    for(let k=0;k<3;k++){
      const i=a*45+h*3+k,j=b*45+h*3+k;
      e.push(weight*(X[j]-X[i]-(k===0?dx:k===1?dy:0)));
      e.push(weight*v*(X[j+45]-X[j-45]-X[i+45]+X[i-45])/.04);
    }
    let q=0;
    for(let k=0;k<4;k++)q+=Q[a*60+h*4+k]*Q[b*60+h*4+k];
    for(let k=0;k<4;k++)e.push(.24*(Q[a*60+h*4+k]-Math.sign(q)*Q[b*60+h*4+k]));
  }
  for(let i=a;i<=b;i++)e.push(.44*Math.max(0,head-T[i]));
  for(const [start,end] of [[a,m],[m,b]]){
    let z=-1;
    for(let i=start;i<end;i++)z=Math.max(z,Math.min(H[i*2],H[i*2+1]));
    e.push(16*Math.max(0,flight-z));
  }
  e.push(1.7*Math.max(0,1.83-Math.hypot(dx,dy)/((b-a)*.02)));
  return e;
}
let w=width?Array(cfg.reflex.units.length*26).fill(0):src.weights,origin=trial(w),base=origin.cycle;
let damping=.012,j=0,round=0,best=Infinity;
async function update(){
  const e=errors(base,origin.run),err=dot(e,e);
  if(err<best){
    best=err;
    const c=origin.cycle;
    await save(name,{j,score:-best,opts,cfg,weights:w,cycle:c,run:origin.run});
    console.log(round,j,...[best,c.a,c.b,c.pace,c.l1*1000,c.l2*1000,c.rms*1e3,c.max*1e3,c.feet*1e3,c.v,Math.min(...T.subarray(c.a,c.b+1)),(performance.now()-start)/1e3].map(x=>+x.toFixed(4)));
  }
  return e;
}
let e=await update();
for(round=1;round<=steps;round++){
  const J=[],indices=[];
  for(let i=0;i<columns;i++){
    let index;
    do{index=Math.floor(u()*w.length)}while(indices.includes(index));
    indices.push(index);
    const h=(u()<.5?-1:1)*(1e-5+u()**3*.00045);
    const {run}=trial(change(w,index,h));j++;
    const d=errors(base,run);
    J.push(e.map((x,k)=>d?(d[k]-x)/h:0));
  }
  let moved=false;
  for(const l of [1,30,.03]){
    const move=solve(J,e,damping*l);
    const cap=Math.min(1,.32/Math.max(...move.map(Math.abs)));
    for(const scale of [1,.35,.12,.04,.012,.004,.001]){
      const cand=w.slice();
      for(let i=0;i<indices.length;i++)cand[indices[i]]=Math.min(.88,Math.max(-.88,cand[indices[i]]+cap*scale*move[i]));
      const attempt=trial(cand),c=attempt.cycle;j++;
      if(!c||c.a!==base.a||c.b!==base.b)continue;
      const next=errors(base,attempt.run);
      if(next&&dot(next,next)<best){
        origin=attempt;w=cand;moved=true;
        damping=Math.min(8,Math.max(1e-5,damping*(scale>.3?.61:1.6)));
        e=await update();break;
      }
    }
    if(moved)break;
  }
  if(!moved)damping=Math.min(12,damping*2.5);
}
assert.deepEqual(trial(w).cycle,origin.cycle);
console.log('exact',j,'evaluations',((performance.now()-start)/1e3).toFixed(1));
