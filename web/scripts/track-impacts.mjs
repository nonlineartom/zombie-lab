// Diagnostic only. Select the bodies from a saved discovery with &chain=.
// Each impact has to occur again in the fresh simulation to earn a marker.
// This camera cannot set a position, velocity, contact or model parameter.
import {shoveMeter} from '../training/shock-arena.mjs';
import assert from 'node:assert/strict';

export function trackImpacts(pool,selection){
  const ids=selection.split(',').map(Number),f=pool.flow;
  assert.ok(ids.length>=2&&ids.length<=8&&new Set(ids).size===ids.length);
  assert.ok(ids.every(i=>Number.isInteger(i)&&pool.proxyIds.includes(i)));
  const touches=[];
  const meter=shoveMeter(f.count,({i,j,t,chain,force,x,y})=>{
    const k=touches.length;
    if(chain!==k+1||ids[k]!==pool.proxyIds[j]||ids[k+1]!==pool.proxyIds[i])return;
    if(k&&(!(t-touches[k-1].t>.036)||t-touches[k-1].t>=1.45))return;
    const e={t,force,from:ids[k],to:ids[k+1],fromX:f.x[j],fromY:f.y[j],x,y};
    touches.push(e);console.log('Measured contact',JSON.stringify(e));
  });
  meter.attach(f.wild,f);
  return {
    clock:meter.attach.clock,
    sample(){return {actors:ids.map(id=>pool.proxyIds.indexOf(id)),touches}},
    verify(){assert.equal(touches.length,ids.length-1,'Selected chain did not repeat in this film')}
  };
}
