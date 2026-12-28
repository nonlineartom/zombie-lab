// A shared feedback layer, applied after locomotion, before the usual filter
// and torque limits. Inputs use only local geometry, pressure and proprioception.
// No animation phases, prescribed foot positions, contact forces or velocity edits.
import type { Pack } from './pack.ts';
const clamp=(x:number)=>Math.max(0,Math.min(x,1));
const signed=(x:number)=>Math.max(-1,Math.min(x,1));
const F=24, outputs=['hip_y','knee','ankle_y','hip_x','lumbar_y'];
const amp=[.40,.41,.39,.18,.24];
export const footingSize=F*outputs.length;
// Selected in the eleven-body arena. See evidence/footing/yard/selected.json.
// Keep full precision so the solver can replay the evaluation deterministically.
export const footingWeights:number[]=[
  0.13927566023553978,0.5829025853219889,0.6225905649136608,0.3212086090955997,-0.79086969168796,0.9870846476091716,-0.5550583326199018,-0.5347404326649361,
  0.5016754503705512,-0.28082543106643487,0.4862039592217864,0.11495398866664101,-0.24006955617422573,-0.23813940631366043,-0.012371328158647091,-0.121877684470454,
  -0.02145368969550237,-0.01011546036920981,0.011537506035023683,-0.020463990404492358,0.008722371011921758,-0.06817549066394388,-0.04857131910061821,-0.02043722579863937,
  0.6182168791811392,-0.29843260023251106,0.030577871051166935,-0.4570623231822193,0.3861875326604357,0.0103122206141956,-0.011526364161669963,0.141667356154619,
  0.6744216793386512,0.36291529591415717,-0.1874783331634446,0.09114103399226751,0.45412248476818057,-0.3631512395364595,-0.37757289808964944,-0.09129876990885487,
  -0.037899867994803646,-0.036918235133083885,-0.022572767986477067,-0.04034654052450421,0.04697923580181619,0.07376275097847594,0.00004238635676712208,-0.014517294620679147,
  0.26229179793635327,-0.16300316877495372,-0.030493170899237317,0.03598413314461385,-0.20372174354079275,0.88042280121672,0.7914702659140985,0.042784170975895604,
  0.5672887337705346,0.6333300363029881,0.22307549862156476,0.10805945568026623,0.33581045725006664,0.1776086153786251,-0.14697645877601517,0.11233374336853263,
  0.03581552273534194,0.035600415282183676,0.004003952565549249,-0.001822673765963508,0.0821778747070412,-0.0647325157782748,-0.0439646165434716,0.048140054847546285,
  -0.004004576292953032,0.21172080803078558,-0.6346802638995865,0.23658572308885087,0.3210422315807999,-0.7996319761431279,0.5787518423887053,0.10508157776745237,
  0.19790328885652597,-0.18897203249593167,-0.24774667931556937,0.17574419772058966,0.2863126501525616,-0.16692881828634196,-0.21101278582353672,0.0367494224855161,
  0.06585937509081832,-0.011717407256986945,0.04374555026108801,-0.015458565768377673,-0.03261990140906308,-0.01345884703384813,-0.031144217555463923,0.01913236025827001,
  -0.5397218817859427,0.1497391368910673,-0.21696921162924343,0.4837756770813695,-0.14590352214146526,-0.24419791315954287,0.08571770286327021,0.5302978988190711,
  0.06016041838455215,0.37993629735871354,0.1298999397787941,0.18524179786059244,0.11775878692425354,-0.07906665581819547,-0.16273981004083637,-0.03327954150497967,
  0.02466045370163616,-0.06008458852169139,0.02760786534678138,0.06033737880824119,0.02715542509637924,0.028784753588273607,0.02449447609483506,0.007656942580362402,
];
type Leg={foot:number; heel:number; toe:number; heelSite:number; toeSite:number; hip:number; out:Float64Array};
export class Footing {
  private features=new Float64Array(F);
  private pack:Pack;
  private legs:Leg[][];
  private actions:{side:number;k:number}[][];
  private rest:number[];
  private weights:number[];
  private chest:number[];
  private pressure:Float64Array;
  treads?:ReadonlyArray<{x:number;y:number;z:number}>;
  constructor(pack:Pack,weights=footingWeights){
    this.pack=pack;
    const {sims,model,mj}=pack;
    this.pressure=new Float64Array(sims.length);
    this.rest=sims.map(s=>Number(model.qpos0[s.rootQ+2]));
    this.chest=sims.map(s=>mj.mj_name2id(model,1,'chest'+s.suffix));
    this.actions=sims.map(s=>Array.from({length:s.nAct},(_,j)=>{
      const name=mj.mj_id2name(model,19,s.firstMotor+j)!.slice(2).replace(s.suffix,'');
      const side=name.startsWith('l_')?0:name.startsWith('r_')?1:-1;
      return {side,k:outputs.indexOf(name.replace(/^[lr]_/,''))};
    }));
    this.legs=sims.map((s,i)=>s.crawler?[]:['l_','r_'].map((prefix,side)=>({
      foot:mj.mj_name2id(model,1,prefix+'foot'+s.suffix),
      heel:s.firstTouch+s.touchNames.indexOf('s_'+prefix+'heel'),
      toe:s.firstTouch+s.touchNames.indexOf('s_'+prefix+'toe'),
      heelSite:mj.mj_name2id(model,6,prefix+'heel_touch'+s.suffix),
      toeSite:mj.mj_name2id(model,6,prefix+'toe_touch'+s.suffix),
      hip:this.actions[i].findIndex(a=>a.side===side&&a.k===0),out:new Float64Array(outputs.length)
    })));
    this.legs.forEach((pair,i)=>{
      if(this.chest[i]<0||pair.some(l=>l.foot<0||l.hip<0||l.heelSite<0||l.toeSite<0||l.heel<sims[i].firstTouch||l.toe<sims[i].firstTouch))
        throw Error('Incompatible footing sensors or joints for '+sims[i].suffix);
    });
    this.weights=weights;
    this.reset();
  }
  reset(weights=this.weights){
    if(weights.length===55||weights.length===80){
      const n=weights.length/outputs.length;
      weights=outputs.flatMap((_,j)=>[...weights.slice(j*n,(j+1)*n),...Array(F-n).fill(0)]);
    }
    if(weights.length&&(![footingSize,2*footingSize].includes(weights.length)||!weights.every(Number.isFinite)))throw Error('Bad footing weights');
    this.weights=weights;
    for(let i=0;i<this.legs.length;i++)this.replace(i);
  }
  replace(i:number){
    this.pressure[i]=0;
    for(const leg of this.legs[i])leg.out.fill(0);
  }
  /** A residual response or remembered foot load pins the current body. */
  occupied(i:number){
    return this.pressure[i]>.0001||this.legs[i].some(leg=>leg.out.some(v=>Math.abs(v)>=.0001));
  }
  modulate(i:number,a:Float32Array){
    const {sims,data}=this.pack,s=sims[i],pair=this.legs[i];
    if(!this.weights.length||!pair.length)return a;
    const q=data.qpos as Float64Array,v=data.qvel as Float64Array,pos=data.xpos as Float64Array;
    const x=q[s.rootQ],y=q[s.rootQ+1],z=q[s.rootQ+2],h=this.rest[i],r=s.pelvisR();
    let gate=0,front=0,side=0,level=0;
    const ready=clamp((z-s.groundZ-h*.52)/(h*.24))*clamp((r[8]-.40)/.33);
    if(s.out<=0&&ready>0)for(let j=0;j<sims.length;j++)if(i!==j){
      const target=sims[j],p=3*target.pelvis,c=this.chest[j]*3;
      const height=(pos[p+2]+pos[c+2])*.5;
      const low=target.crawler?1:clamp((.82-(height-target.groundZ)/this.rest[j])*3.5);
      const attenuation=low*clamp((z-height)/(.54*h));
      if(!attenuation)continue;
      const dx=(pos[p]+pos[c])*.5-x,dy=(pos[p+1]+pos[c+1])*.5-y;
      const fore=dx*r[0]+dy*r[3],lateral=dx*r[1]+dy*r[4];
      const close=clamp((1.28-fore)*1.45)*clamp((fore+.57)*2)*clamp((.71-Math.abs(lateral))*2.6);
      const activation=ready*attenuation*close;
      if(activation>gate){gate=activation;front=fore;side=lateral;level=height-s.groundZ}
    }
    // A nearby low torso has the same egocentric features whether its
    // source is another articulated actor or a settled crowd contact.
    if(s.out<=0&&ready>0&&this.treads)for(const block of this.treads){
      if(block.z<=0)continue;
      const dx=block.x-x,dy=block.y-y;
      const fore=dx*r[0]+dy*r[3],lateral=dx*r[1]+dy*r[4];
      const close=clamp((1.28-fore)*1.45)*clamp((fore+.57)*2)*clamp((.71-Math.abs(lateral))*2.6);
      const activation=ready*clamp((z-block.z)/(.54*h))*close;
      if(activation>gate){gate=activation;front=fore;side=lateral;level=block.z-s.groundZ}
    }
    let high=0,memory=0;
    const touch=data.sensordata as Float64Array;
    // Optional second set of learned weights. A pressure trace captures
    // recent load above ground even after the low torso leaves the field of view.
    if(this.weights.length===2*footingSize){
      const site=data.site_xpos as Float64Array;
      let signal=this.pressure[i]*.963;
      if(gate>0)for(const leg of pair){
        const heel=touch[leg.heel]*clamp((site[leg.heelSite*3+2]-s.groundZ-.075)*8);
        const toe=touch[leg.toe]*clamp((site[leg.toeSite*3+2]-s.groundZ-.075)*8);
        signal=Math.max(signal,gate*clamp((heel+toe)/(.45*9.81*s.totalMass)));
      }
      this.pressure[i]=s.out<=0&&signal>.0001?signal:0;
      memory=this.pressure[i]*ready;
    }
    for(let l=0;l<2;l++){
      const leg=pair[l],other=pair[1-l],j=leg.foot*3,out=leg.out;
      if(!gate&&!memory){for(let k=0;k<out.length;k++){out[k]*=.73;high=Math.max(high,Math.abs(out[k]))}continue}
      const bw=9.81*s.totalMass,sign=1-2*l;
      const load=clamp((touch[leg.heel]+touch[leg.toe])/bw);
      const pressure=clamp((touch[other.heel]+touch[other.toe])/bw);
      const dx=pos[j]-x,dy=pos[j+1]-y;
      const ahead=dx*r[0]+dy*r[3],outside=dx*r[1]+dy*r[4];
      const velocity=v[s.rootV]*r[0]+v[s.rootV+1]*r[3];
      const lateral=v[s.rootV]*r[1]+v[s.rootV+1]*r[4];
      const features=this.features;
      features[0]=1;
      features[1]=signed(front/.58);
      features[2]=signed(side*sign*3);
      features[3]=signed((level-.18)*4);
      features[4]=signed((z-h-s.groundZ)*4);
      features[5]=signed((pos[j+2]-pos[other.foot*3+2])*5);
      features[6]=signed(ahead*3);
      features[7]=load;
      features[8]=pressure;
      features[9]=signed(v[s.jv[leg.hip]]*.4);
      features[10]=signed(velocity-.66);
      features[11]=signed(v[s.rootV+2]*1.5);
      features[12]=signed(v[s.rootV+4]*.48);
      features[13]=signed(r[6]*2.5);
      features[14]=signed((pos[j+2]-s.groundZ-.15)*6);
      features[15]=signed(v[s.rootV+3]*.55*sign);
      features[16]=signed(a[leg.hip]);
      features[17]=signed(sign*r[7]*3);
      features[18]=signed(sign*lateral*1.7);
      features[19]=signed((outside*sign-.12)*5);
      features[20]=signed((ahead-velocity*.17)*3);
      features[21]=signed((1-load)*pressure*(front-ahead)*3);
      features[22]=signed((touch[leg.toe]-touch[leg.heel])/bw);
      features[23]=signed((h-1)*3);
      for(let k=0;k<out.length;k++){
        let u=0;
        for(let m=0;m<F;m++)u+=features[m]*this.weights[k*F+m];
        let request=gate*Math.tanh(u);
        if(memory){
          let response=0;
          for(let m=0;m<F;m++)response+=features[m]*this.weights[footingSize+k*F+m];
          request=signed(request+memory*Math.tanh(response));
        }
        out[k]+=.27*(request-out[k]);
        high=Math.max(high,Math.abs(out[k]));
      }
    }
    if(high<.0001)return a;
    for(let j=0;j<s.nAct;j++){
      const {k,side}=this.actions[i][j];if(k<0)continue;
      const delta=side<0?.5*(pair[0].out[k]+pair[1].out[k]):pair[side].out[k];
      a[j]=signed(a[j])+amp[k]*delta;
    }
    return a;
  }
}
