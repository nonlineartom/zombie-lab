import assert from 'node:assert/strict';
import {sensitised,seeds} from './weights.mjs';
import {group,A} from './trial.mjs';
for(const fit of seeds){
 const w=sensitised(fit);
 let before=0,after=0,late=0,peak=0;
 for(let seed=900;seed<920;seed++){
  const {f,a}=group(48,seed,w,{rate:.02});
  for(let j=0;j<5;j++){
    for(let i=0;i<48;i++){
      a.hear(i,{key:j+1,x:11,y:6,signature:A,level:.94});assert(a.reject(i,j+1));
    }
    a.advance(8);
  }
  for(let i=0;i<48;i++)f.adopt(i,(i%8-3.5)*1.35,((i/8|0)-2.5)*1.35,0,0,0,0);
  for(let t=0;t<128;t++){
    if(t>=40&&t<=120&&t%8===0)a.emit({key:7,x:11-(t-40)/9,y:6,signature:A,level:.98,radius:36});
    if(t===72)for(let i=0;i<48;i++)assert(a.reject(i,7));
    f.step(.05,13,0);
    if(t===71)before+=a.focus.filter(x=>x>0).length;
    if(t===79)after+=a.focus.filter(x=>x>0).length;
    if(t>=88&&t%4===3){
      const n=a.focus.filter(x=>x>0).length;peak=Math.max(peak,n);late+=n;
    }
  }
 }
 assert(before>0&&after===0&&late===0&&peak===0);
 console.log({fit,before,after,peak,late});
}
