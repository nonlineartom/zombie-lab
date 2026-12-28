// One shared recurrent motor-independent policy. Observations and action
// history are local to a walker. No position, agent index or clock input.
// There is no inference heap, tensor framework or actor-specific model.
export const swarmInputs=18, swarmHidden=8, swarmOutputs=5;
export const swarmSize=swarmInputs*swarmHidden+(swarmHidden+1)*swarmOutputs;
export class SwarmNet {
  weights:Float32Array;
  readonly obs=new Float32Array(swarmInputs);
  readonly action=new Float32Array(swarmOutputs);
  private readonly hidden=new Float32Array(swarmHidden+1);
  constructor(w:ArrayLike<number>){
    this.weights=Float32Array.from(w);
    if(this.weights.length!==swarmSize||!this.weights.every(Number.isFinite))throw Error('Invalid swarm policy');
    this.hidden[swarmHidden]=1;
  }
  // Bounded rational activation for cheap inference on either thread.
  run(){
    const w=this.weights,h=this.hidden,x=this.obs,y=this.action;
    let k=0;
    for(let j=0;j<swarmHidden;j++){
      let v=0;
      for(let i=0;i<swarmInputs;i++)v+=w[k++]*x[i];
      h[j]=v/Math.sqrt(1+v*v);
    }
    for(let j=0;j<swarmOutputs;j++){
      let v=0;
      for(let i=0;i<=swarmHidden;i++)v+=w[k++]*h[i];
      y[j]=v/Math.sqrt(1+v*v);
    }
    return y;
  }
}
