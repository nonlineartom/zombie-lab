// Collect real observation sequences from the current solver.
import {loadCast,Horde} from '../../web/src/hordeWorld.ts';
import loadMujoco from '../../web/node_modules/@mujoco/mujoco/mujoco.js';
import {readFile,writeFile} from 'node:fs/promises';
const cast=await loadCast(f=>readFile(new URL('../../web/public/lab/'+f,import.meta.url),'utf8'));
const h=new Horde(await loadMujoco(),cast,7);
h.reset(7);
const samples=[];
h.pack.sims.forEach((sim,j)=>{
 const act=sim.observe.bind(sim);
 sim.observe=(...args)=>{
   const ob=act(...args);
   if(h.ticks%3===0)samples.push(new Uint8Array(ob.slice().buffer));
   return ob;
 };
});
for(let i=0;i<750;i++)h.tick();
console.log(samples.length,'observations');
await writeFile(new URL('./testdata.bin',import.meta.url),Buffer.concat(samples));
h.dispose();
