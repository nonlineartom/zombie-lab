// Offline only: fork an on-policy rollout to search rare states economically.
// All saved controllers below must reproduce when tested from t=0.
export function snapshot(w) {
  const {pack,trial,random}=w;
  const restorers=[];
  function save(obj,props){
    const data=structuredClone(Object.fromEntries(props.map(k=>[k,obj[k]])));
    restorers.push(()=>Object.assign(obj,structuredClone(data)));
  }
  function bytes(obj,props){
    for(const key of props){
      const data=obj[key].slice();
      restorers.push(()=>obj[key].set(data));
    }
  }
  const seed=random.checkpoint();
  restorers.push(()=>random.restore(seed));
  save(w,['actors','ticks','player','nextTouch','reached','pairs','contacts','crossedRamp','loads']);
  for(const u of w.urges)save(u,['left','going','factor']);
  for(const s of pack.sims){
    save(s,['still','moving','stirring','lowFor','tall','toned','out','groundZ','driveForce']);
    bytes(s,['prevAction','limit']);
  }
  bytes(pack.model,['actuator_forcerange','actuator_gainprm','actuator_biasprm']);
  const d=pack.data,tm=d.time;
  restorers.push(()=>{d.time=tm});
  bytes(d,['qpos','qvel','qacc','qacc_warmstart','ctrl','sensordata','site_xpos','xpos','xquat','xmat','geom_xpos','geom_xmat','subtree_com']);
  save(trial,['deposits','signal','history','previous','ptr','peaks','maxZ','best','bestLift','bestAssisted','lastSupport','contact','assisted','supports','bestEach','hand','attempt','progress','novelty']);
  save(trial,['strike','pushOff','supportByActor','supportPoint','spans','bearing','bearings','longest']);
  for(const layer of trial.feedback)save(layer,['outputs']);
  return ()=>{for(const r of restorers)r()};
}
