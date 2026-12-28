import {strict as assert} from 'node:assert';
import {TouchSchedule} from '../src/solverPreset.ts';
const mj={mjtDisableBit:{mjDSBL_SENSOR:{value:8192}},mjtSensor:{mjSENS_TOUCH:{value:0}}};
const instant={nsensor:1,nsensordata:1,nhistory:0,sensor_type:[0],sensor_dim:[1],
 sensor_delay:[0],sensor_noise:[0],sensor_plugin:[-1],sensor_history:[0],sensor_interval:[0,0]};
function setup(patch={},flags=16){
 const opt={disableflags:flags},schedule=new TouchSchedule({model:{...instant,opt,...patch},mj});
 return {opt,schedule};
}
const fallbacks=[{nsensor:0,nsensordata:0},{nsensordata:2},{nhistory:1},{sensor_type:[1]},
 {sensor_dim:[2]},{sensor_delay:[.01]},{sensor_noise:[.1]},{sensor_plugin:[0]},
 {sensor_history:[1]},{sensor_interval:[.05,0]},{sensor_interval:[0,.05]}];
for(const patch of fallbacks){
 const {opt,schedule:s}=setup(patch);
 assert.equal(s.enabled,false);s.begin();assert.equal(opt.disableflags,16);s.restore();assert.equal(opt.disableflags,16);
}
for(const flags of [0,16,8192,8192|16]){
 const {opt,schedule:s}=setup({},flags);
 assert.ok(s.enabled);
 for(let j=0;j<2;j++){
   s.begin();s.begin();assert.equal(opt.disableflags,flags|8192);
   s.restore();s.restore();assert.equal(opt.disableflags,flags);
 }
 assert.throws(()=>{
   s.begin();
   try{opt.disableflags|=2;throw Error('early exit')}
   finally{s.restore()}
 },/early exit/);
 assert.equal(opt.disableflags,flags|2);
}
console.log('TouchSchedule guards and flag restoration passed');
