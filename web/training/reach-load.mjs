// Independent 200 Hz criterion. Count an impact only if a hand on the
// player and a foot loading a passive body are in the same solver substep.
export function reachWatch(h,height){
  const {mj,data:d,model:m,sims:[s]}=h.pack;
  const weight=s.totalMass*9.81,dt=s.dt;
  const actors=Array.from({length:m.ngeom},(_,i)=>h.rootIndex[s.bodyRoot[s.geomBody[i]]]);
  const name=actors.map((_,i)=>h.joints[s.geomBody[i]].replace(s.suffix,''));
  const feet=name.map(n=>n.endsWith('_foot')),hands=name.map(n=>n.endsWith('_hand'));
  return (capture=false)=>{
    const report=h.report;
    const a=report.reach??={steps:0,accepted:0,run:0,longest:0,total:0,impulse:0,maxN:0,peakLift:0,
      peakZ:0,best:null,loads:{},first:null,last:null,contacts:[]};
    a.steps++;
    const q=d.qpos,x=q[s.rootQ],lift=q[s.rootQ+2]-s.restPelvis;
    if(x< -1.45){a.run=0;return}
    const ct=d.contact;
    let floor=0,up=0,vertical=0,hand=0,feetZ=0,loadOn,by,part,where,deep=0;
    for(let j=0;j<d.ncon;j++){
      const c=ct.get(j);
      try{
        if(c.dist>0)continue;
        const me=actors[c.geom2]===0?c.geom2:actors[c.geom1]===0?c.geom1:-1;
        if(me<0)continue;
        const sign=me===c.geom2?1:-1,other=sign===1?c.geom1:c.geom2;
        if(actors[other]===0)continue;
        const player=s.geomBody[other]===s.playerBody;
        if(!player&&!feet[me])continue;
        mj.mj_contactForce(m,d,j,h.f6);
        const f=h.f6.GetView(),R=c.frame;
        const force=sign*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/weight;
        if(player){
          if(!hands[me]||f[0]<=.001)continue;
          hand+=f[0];part=name[me];deep=Math.max(deep,-c.dist);
          where=[...c.pos];
          continue;
        }
        if(force<=.005||Math.abs(R[2])<.32)continue;
        const b=actors[other];
        if(!(b>0)){floor+=force;continue}
        if(c.pos[2]<.07)continue;
        if(force>vertical){
          vertical=force;by=name[me];feetZ=c.pos[2];loadOn=b;
        }
        up+=force;
        const l=a.loads[b]??={t:0,impulse:0,height:0,last:0};
        l.impulse+=dt*force*weight;l.height=Math.max(l.height,c.pos[2]);
        if(force>.10&&l.last!==d.time){l.last=d.time;l.t+=dt}
      }finally{c.delete()}
    }
    ct.delete();
    if(up>.10){
      a.peakLift=Math.max(a.peakLift,lift);
      a.peakZ=Math.max(a.peakZ,feetZ);
    }
    if(!hand){a.run=0;return}
    const onPlatform=d.xpos[3*s.playerBody+2]+.15>=height+.12&&d.xpos[3*s.playerBody]>.05;
    const active=up>.13&&lift>.075&&s.out===0&&s.pelvisR()[8]>.6&&onPlatform;
    const c={t:d.time,part,where,hand,deep,foot:by,on:loadOn,feetZ,up,floor,lift,active};
    if(capture)a.contacts.push(c);
    a.first??=c;a.last=c;a.total+=dt;
    if(!active){a.run=0;return}
    a.accepted+=dt;a.run+=dt;a.longest=Math.max(a.longest,a.run);
    a.impulse+=hand*dt;
    if(hand>a.maxN){a.maxN=hand;a.best=c}
  };
}
