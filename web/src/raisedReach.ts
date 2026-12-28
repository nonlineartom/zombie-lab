import type { Sim } from './sim.ts';
import { HandSupport } from './handSupport.ts';

export interface ReachLayer {gate:number;range:number;weights:number[];sensor:'floor'|'rise'|'load'|'sole'|'double'|'palm'}
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
export class RaisedReach extends HandSupport {
  private level;
  private load;
  constructor(s:Sim,layer:ReachLayer,load:()=>number){
    super(s,layer.weights,layer.gate,layer.range);
    this.level=layer.sensor;this.load=load;
  }
  override activation(s:Sim){
    if(this.level==='floor')return super.activation(s);
    const q=s.data.qpos as Float64Array,r=s.rootQ;
    const dist=Math.hypot(q[s.pxQ]-q[r],q[s.pyQ]-q[r+1]);
    // Pressure under both soles on other bodies while the pelvis is up.
    // Neither the supporter's identity nor a desired foot position is known.
    if(this.level==='double'){
      const above=q[r+2]-Number(s.model.qpos0[r+2]);
      return clamp((this.range-dist)*4)*clamp((this.load()-this.gate)*6)*clamp(15*(above-.06));
    }
    const rise=this.level==='rise',level=rise?q[r+2]-Number(s.model.qpos0[r+2]):this.load();
    return clamp((this.range-dist)*4)*clamp((level-this.gate)*(rise?16:2.5));
  }
}

