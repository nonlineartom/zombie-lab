import {encodePath} from '../../../web/src/attentionPath.ts';
import {reference,finish,diverted} from './world.mjs';

export function simple(flow,path,ref=reference){
  let exposure=0,radial=0;
  encodePath(flow,ref,path,(_,x)=>{
    // Average the three sampled levels and radial bearings. Unseen walkers
    // only count against a proposal when the sound would draw them inward.
    for(const k of [17,20,23]){
      const level=x[k]<.12?0:x[k];
      exposure+=x[0]*level/3;
      radial+=level*(x[0]?x[k+2]:Math.min(0,x[k+2]))/3;
    }
  });
  return {exposure,radial};
}

export function measure(flow,silent,sight,p,ref=reference){
  const n=flow.count,run=finish(flow,p,ref);
  let gain=0,inward=0,physical=0,visibleTurns=0,heard=0,net=0,outside=0;
  for(let i=0;i<n;i++){
    const delta=run.end[i]-silent.end[i];
    net+=delta;
    if(sight[i])gain+=delta;
    else{
      inward+=Math.max(0,-delta);
      outside+=+(delta<=-.5);
    }
    heard+=run.heard[i];
    const test=diverted(i,n,silent,run,p,ref);
    physical+=test;visibleTurns+=test*sight[i];
  }
  return {gain,inward,value:gain-inward,net,physical,visibleTurns,heard,outside};
}
