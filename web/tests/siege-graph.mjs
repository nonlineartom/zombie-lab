// Deterministic tests for the contact meter only. Synthetic contacts here
// never enter the playable experiment or any learned policy.
import assert from 'node:assert/strict';
import {BodyStack} from '../src/bodyStack.ts';

const n=47,stack=new BodyStack(n);
const actors=Array.from({length:n},(_,i)=>({id:i===5?'hoodie_teen':'other',up:true}));
const sims=Array.from({length:n},(_,i)=>({
  rootQ:0,data:{qpos:[0,0,.3+.25*i]},model:{qpos0:[0,0,1]},crawler:false,
}));
let time=0;
function read(edges,reps=1){
  for(let i=0;i<reps;i++){
    stack.begin();
    for(const [top,base,z,load=.39,a='l_shin',b='chest'] of edges)stack.add(top,base,a,b,z,load,0,0);
    stack.sample(time+=.02,actors,sims);
  }
  return stack.stats();
}
// Taking the highest first link under #4 would block #5. The second,
// lower link leads to a longer valid chain.
const fork=[[5,4,1.4],[4,3,1.38],[3,0,.2],[4,2,.81],[2,1,.27],[1,0,.24]];
assert.equal(read(fork,2).depth,0);
const pile=read(fork);
assert.equal(pile.depth,4);
assert.deepEqual(pile.path.map(x=>x.base),[4,2,1]);
assert.equal(read([]).depth,0);
assert.equal(read(fork,2).depth,0);
assert.equal(read(fork).depth,4);
assert.equal(pile.path.length,3);
assert.equal(read([[4,4,.4],[0,5,.5],[5,4,.1,.149],[4,1,.41,.28,'r_hand'],[5,2,.3,.25,'l_foot','r_foot']],4).depth,0);
assert.equal(stack.stats().peak,4);
const simultaneous=read([[5,4,1.18,.44,'r_foot'],[5,2,1.09,.39,'l_foot'],[5,4,1.42,.6,'r_thigh']],3);
assert.equal(simultaneous.both,.02);assert.equal(simultaneous.high,1.18);
assert.equal(simultaneous.footTime,.02);
assert.equal(read([]).both,.02);
stack.reset();
assert.equal(stack.stats().peak,0);
assert.equal(stack.stats().pairs,0);

// Body numbers separated by 32 must not alias in a 47-body cutaway.
sims[33].data.qpos[2]=.61;
const feet=[[5,33,.67,.22,'l_foot'],[5,1,.59,.11,'r_foot'],[5,1,.57,.13,'l_foot']];
const two=read(feet,3);
assert.deepEqual(two.teenBases,[1,33]);assert.equal(two.steps,2);
assert.equal(two.plants.length,2);
assert.equal(two.plants[0].right,false);assert.equal(two.plants[0].z,.57);
assert(Math.abs(two.teenFoot-.46)<1e-9);
assert(Math.abs(two.teenPeak-.55)<1e-9);
const change=read([[5,1,.71,.25,'r_foot']]);
assert(change.plants[0].right);
assert.equal(two.plants.length,2);
const catchHand=read([[5,12,.9,.11,'l_hand'],[5,12,.92,.14,'l_hand']]);
assert.equal(catchHand.hands.length,1);assert.equal(catchHand.depth,0);
assert.deepEqual(catchHand.palmBases,[12]);assert.equal(catchHand.handTime,.02);
assert.equal(catchHand.hands[0].share,.25);
assert.deepEqual(catchHand.teenBases,[1,33]);
const clear=read([]);
assert.equal(clear.teenFoot,0);assert.deepEqual(clear.teenBases,[1,33]);
stack.reset();actors[5].up=false;
assert.equal(read(feet,3).depth,2);
assert.equal(stack.stats().steps,0);
assert.deepEqual(stack.stats().teenBases,[]);
console.log('47-body load graph, competing chains, persistence and two-foot measurements passed');
