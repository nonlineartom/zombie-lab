// Copy one verified controller, its physical launch profile and scenery.
// This file intentionally contains no sampled body states or actions.
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {terrain} from './palms-terrain.mjs';

export function toLive(cfg){
 if(cfg.id!==5)throw Error('Expected the teenager');
 const {h:height,origin,width,banks,slabs,edges}=terrain(cfg);
 if(edges.length)throw Error('This test layout has tilted shoulder boxes. Export requires their extended probe.');
 const profile=slabs.map(({x,z,dx,dz})=>({x,z,dx,dz}));
 const {id,reference,seed,x,y,yaw,speed,playerX,playerY,seconds,weights,response,push,elevated,flank,route}=cfg;
 return {id,reference,seed,x,y,yaw,speed,playerX,playerY,seconds,height,origin,width,banks,profile,weights,response,push,elevated,flank,route};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const source=process.argv[2]??'teen-crawl';
 const cfg=JSON.parse(await readFile(new URL('../../evidence/palms/'+source+'.json',import.meta.url),'utf8'));
 await writeFile(new URL(process.argv[3]??'../public/incline.json',import.meta.url),JSON.stringify(toLive(cfg))+'\n');
}
