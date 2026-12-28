// Check a selected launch against the original and matched ablations and
// extend each to 12 s. There is no early stopping or prepared initial pose.
import {palmsLab} from './palms-lab.mjs';
import {read,save} from './palms-pool.mjs';
import assert from 'node:assert/strict';
for(const key of process.argv.slice(2)){
 const src=await read(key),prior=await read('load2/best'),lab=await palmsLab(src);
 const rows={};
 try{
   for(const [policy,extra]of Object.entries({trained:{},raw:{push:undefined,route:undefined},originalArms:{omitArms:true},
         withoutPressure:{push:undefined},load2:{push:prior.push,route:prior.route}})){
      const h=lab.reset({...src,...extra,audit:true});
      const status=()=>{
         const t=h.report,s=h.pack.sims[0];
         assert.equal(t.initial,0);assert.equal(t.external,0);assert.ok(t.excess<1e-6);
         assert.equal(s.warningCount(),0);
         return {up:s.posture().up,standing:t.deckRun>0,contact:h.trial.strike?.part,hit:h.trial.strike?.t,
            first:t.firstDeck,onDeck:t.deck,fall:t.fall,stun:t.stunTime};
      };
      for(let k=0;k<450;k++)h.tick();
      const horizon=status();
      if(policy==='trained')assert.ok(horizon.up&&horizon.onDeck>=.4&&!horizon.fall&&!horizon.stun);
      for(let k=0;k<150;k++)h.tick();
      const later=status();
      rows[policy]={horizon,later};
      console.log(key,policy,[horizon,later].map(t=>[+t.up,+t.standing,+t.onDeck.toFixed(3),+t.fall.toFixed(3),+t.stun.toFixed(2)]));
   }
 }finally{lab.dispose()}
 await save(key+'-later',{key,rows});
}
