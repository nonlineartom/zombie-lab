// Run through tests/sprint-render.mjs with the deployed rigs. Decode both
// the original walk/run atlas and the actual corrected joint palette for
// exactly the same root transforms. Track points remaining below 21 mm.
import assert from 'node:assert/strict';

function readFoot(mesh,compile,frames,correct){
  const u=compile(mesh.material).uniforms,attr=mesh.geometry.attributes;
  const n=u.traceSize.value,tab=u.traceTexture.value.image.data,q=u.traceSprint?.value;
  const pos=attr.position,idx=attr.traceIndices,wt=attr.traceWeights,verts=[];
  const count=q?q.w+q.z+1:frames;
  for(let i=0;i<n;i++)for(let t=0;t<count;t++){
    if(tab[4*(t*n+i)+1]<32768+8192*.031){verts.push(i);break}
  }
  assert.ok(verts.length>0);
  const sk=u.traceJoints.value.image,cols=sk.width*4,joints=sk.data;
  const current=new Float64Array(3*verts.length),old=current.slice().fill(Infinity);
  return function sample(flow,i,totals){
    const phase=attr.tracePhase,walk=phase.getX(0),row=phase.getY(0);
    const ik=correct&&phase.getZ(0)===1,blend=q?phase.getW(0):0;
    const run=blend?q.w+((walk*q.x+q.y)%1)*q.z:0;
    let low=Infinity,drift=0,based=0;
    const x=flow.x[i],y=flow.y[i],c=Math.cos(flow.yaw[i]),s=Math.sin(flow.yaw[i]);
    for(let j=0;j<verts.length;j++){
      const h=verts[j],p=j*3;
      for(let g=0;g<3;g++){
        let value=0;
        if(ik){
          const X=pos.getX(h),Y=pos.getY(h),Z=pos.getZ(h);
          for(let m=0;m<4;m++){
            const w=wt.getComponent(h,m);
            if(w===0)continue;
            const k=row*cols+idx.getComponent(h,m)*12+g*4;
            value+=w*(joints[k]*X+joints[k+1]*Y+joints[k+2]*Z+joints[k+3]);
          }
        }else{
          const a=4*(Math.floor(walk)*n+h)+g,b=4*(Math.floor(run)*n+h)+g;
          const lo=tab[a]+walk%1*(tab[a+n*4]-tab[a]);
          const hi=tab[b]+run%1*(tab[b+n*4]-tab[b]);
          value=(lo+blend*(hi-lo)-32768)/8192;
        }
        current[p+g]=value;
      }
      const a=current[p],b=current[p+2],z=current[p+1];
      current[p]=x+c*a+s*b;current[p+2]=y+s*a-c*b;
      low=Math.min(low,z);
      if(z<.021&&old[p+1]<.021){
        drift+=Math.hypot(current[p]-old[p],current[p+2]-old[p+2]);based++;
      }
    }
    old.set(current);
    assert.ok(Number.isFinite(low)&&low>-.045&&low<.11,'lost the floor '+low);
    if(based){totals.slip+=drift/based;totals.count++}
  };
}

export function groundCheck({draw,flow,loops,batches,camera,compile,sprintStrides}){
  const cases=[
    ['forward',()=>[.5,0,0]],
    ['lateral',()=>[.02,.31,0]],
    ['retreat',()=>[-.36,.01,0]],
    ['turn',()=>[0,0,1.6]],
    ['shove',t=>[t>.6&&t<.83?-1.05:t<.6?.42:.04,t>1.7&&t<1.93?1.05:0,t<1?.4:0]],
    ['stop',t=>[t<.54?.62:0,0,0]],
    ['sprint',t=>[1.65,0,0,Math.min(1,t*2)]]
  ];
  camera.position.set(0,.9,4);camera.lookAt(0,.9,0);
  const results={};
  for(const [name,pattern] of cases){
    const totals=[{slip:0,count:0},{slip:0,count:0}];
    for(const [k,loop] of loops.entries()){
      if(k===4||name==='sprint'&&!sprintStrides[k])continue;
      const i=flow.rig.indexOf(k),show={proxy:i,other:i};
      flow.x[i]=flow.y[i]=flow.yaw[i]=flow.waves.run[i]=0;
      flow.phase[i]=.08*k%1;
      draw.reset();
      draw.update(camera,flow,show);
      const mesh=batches()[0];
      const readers=totals.map((_,j)=>readFoot(mesh,compile,loop.end-loop.start+1,j===1));
      for(let j=0;j<150;j++){
        const t=j/60,[x,y,yaw,run=0]=pattern(t);
        const speed=Math.hypot(x,y),c=Math.cos(flow.yaw[i]),s=Math.sin(flow.yaw[i]);
        // Exercise shortened recovery strides and the two-stride teen trace.
        const forward=speed?(x*c+y*s)/speed:0;
        const distance=loop.distance+run*(sprintStrides[k]-loop.distance);
        const cadence=Math.min(2.1,speed*(1+.42*Math.min(1,1-forward))/distance);
        flow.x[i]+=x/60;flow.y[i]+=y/60;flow.yaw[i]+=yaw/60;flow.waves.run[i]=run;
        flow.phase[i]=(flow.phase[i]+cadence/60)%1;
        const root=[flow.x[i],flow.y[i],flow.yaw[i],flow.phase[i],flow.waves.run[i]];
        draw.update(camera,flow,show,t);
        assert.equal(mesh.count,1);
        assert.deepEqual([flow.x[i],flow.y[i],flow.yaw[i],flow.phase[i],flow.waves.run[i]],root);
        if(j===79){
          // A pause or a second view must not advance a transfer.
          const phase=mesh.geometry.getAttribute('tracePhase');
          const {data,width}=compile(mesh.material).uniforms.traceJoints.value.image;
          const a=phase.getY(0)*width*4;
          const row=data.slice(a,a+width*4);
          draw.update(camera,flow,show,t);
          assert.deepEqual(data.subarray(a,a+width*4),row);
        }
        readers[0](flow,i,totals[0]);readers[1](flow,i,totals[1]);
      }
    }
    if(name==='sprint'&&!totals[0].count)continue;
    const [plain,locked]=totals.map(q=>1000*q.slip/q.count);
    assert.ok(totals[1].count>.80*totals[0].count,'lost support '+name);
    assert.ok(locked<plain*.74+.04,'ground drift '+name+' '+locked+' vs '+plain);
    results[name]=[+plain.toFixed(2),+locked.toFixed(2)];
  }
  console.log('Mean low-sole drift per sample (mm), atlas vs grounded',results);
}

