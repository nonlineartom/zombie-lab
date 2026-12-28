// Same ordered physics steps, irregular delivery. A pressure spike can
// exhaust the short lookahead with no display-frame drop at all.
import assert from 'node:assert/strict';
import {FlowClock} from '../src/flowClock.ts';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b].join(' vs '));
const clock=new FlowClock();
near(clock.bound(.240,true),.02);
near(clock.advance(.016,1,true),.016);
near(clock.advance(.016,3,true),.016*7/6);
clock.reset();near(clock.advance(.016,3,true),.016);
clock.bound(.08,true);near(clock.advance(.02,5,false),.02);near(clock.advance(.02,5,true),.02);
for(const hz of [30,50,60,90,120]){
 const dt=1/hz;
 for(const buffered of [false,true]){
   clock.reset();
   let elapsed=0,tick=0,prior=0;
   for(let k=0;k<8*hz;k++){
     let queued=k>=hz&&k<hz*1.12?0:6;
     elapsed+=clock.advance(dt,queued,buffered);
     while(elapsed>=.02&&queued>0){tick++;queued--;elapsed-=.02}
     elapsed=clock.bound(elapsed,buffered);
     const now=tick*.02+elapsed;
     assert.ok(now>=prior-1e-8&&now-prior<=dt*7/6+1e-8);
     assert.ok(now<=(k+1)*dt+1e-8);
     prior=now;
   }
   if(buffered)near(prior,8);
   else assert.ok(prior<7.93);
 }
}
console.log('Buffered timing passed at 30, 50, 60, 90 and 120 Hz.');
