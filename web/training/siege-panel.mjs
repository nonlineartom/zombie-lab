// Controlled crowd comparison. One permutation for every controller within
// each roster. The "mixed" roster has the same seeds and different bodies.
import {modes,batch} from './siege.mjs';
import {extraRigs,mixedRigs,bigRigs} from '../src/packIntent.ts';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const eleven=[0,1,2,3,4,5,6,7,8,9,10];
const normal=[...eleven,...extraRigs],mixed=[...eleven,...mixedRigs];
const base={policy:'platform',brace:true};
export const panels={
  raw23:{assembly:normal,policy:'raw'},lift23:{assembly:normal,policy:'lift'},
  brace23:{assembly:normal,...base},mixed23:{assembly:mixed,...base},
  footing23:{assembly:normal,...base,senseFeet:true},
  grounding23:{assembly:mixed,...base,senseFeet:true},
  packed47:{assembly:[...eleven,...bigRigs],...base,senseFeet:true},
  press47:{assembly:[...eleven,...bigRigs],...base,senseFeet:true,press:true},
  brace11:base,lift11:{policy:'lift'},original11:{policy:'raw'},
};
export const standard={first:4013553,count:12,spacing:50893,seconds:15};
export function schedule({groups=['raw23','lift23','brace23','mixed23'],models=modes,...options}={}){
  const {first,count,spacing,seconds}={...standard,...options};
  const tasks=[];
  for(const tag of groups){
    assert(Object.hasOwn(panels,tag));
    for(const mode of models)for(let i=0;i<count;i++){
      const seed=first+i*spacing;
      tasks.push({...panels[tag],tag,seconds,dense:true,mode,seed});
    }
  }
  return tasks;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const cfg=JSON.parse(process.argv[2]??'{}');
  await batch(schedule(cfg),cfg.threads||5);
}
