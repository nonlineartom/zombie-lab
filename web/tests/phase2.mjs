// Each test owns a MuJoCo heap. Keep them sequential so a laptop can run the
// entire suite while the game is open, and surface the exact failing command.
import {execFileSync} from 'node:child_process';
const tests=[
  'fastPolicyParity','studentSelector','specialists','gaze','attention','anatomy',
  'individual','footing','interaction','defense','defense-horde','combined',
  'platform','platform lift','siege-graph','siege-load','teen-surge','pack-launch','pressure','bodyRamp','teen-hands','teen-boost','active-climb','teen-results','incline','incline-transfer','incline-banks','skin-stone','solver-guards','solver-parity quick',
  'pursuit-flow','travel-wall','swarm-routes','swarm-flock','shove-chain','swarm-hot','swarm-packs','swarm-world','swarm-world packs 7 6 6000','swarm-world fever 81 6 1000','swarm-world draw 19 6 1000','swarm-behaviour swarm 1000 6 2051','crowdFlow 1000,6000 18','flow-clock','crowd-packet','stepover-culling','crowd-stepover','crowd-contact-relief','crowd-physical-fall','sprint-render',
  'crowd-traction 8 16 500 packs check','crowd-live-contacts 7 14 1000 23 strain=stampede strict','crush 1000 22',
  'crowd-constraints 1000 600','crowd-crossings 7 20','crowd-pose-overlap 1000 30 5','promotion-guards','promotion-combat',
  'promotion 1000 20 7 forward 2 3','promotion-specialists guards'
];
for(const test of tests){
  const [name,...args]=test.split(' ');
  const cmd=['--no-wasm-tier-up','tests/'+name+'.mjs',...args];
  console.log('\n$ node '+cmd.join(' '));
  const env=name==='promotion'?{...process.env,COMBINED:'1',NEAR:'23',TRAVEL:'1',GUARD:'1',EXPECT_SWAP:'1'}:process.env;
  execFileSync(process.execPath,cmd,{stdio:'inherit',env});
}
console.log('All '+tests.length+' Phase 2 checks passed.');
