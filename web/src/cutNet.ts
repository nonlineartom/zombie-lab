import {cutMoves} from './cutMoves.ts';
import {ApproachEncoder,closingHeads,closingValue,modelSize,sigmoid} from './closingNet.ts';

const heads=closingHeads.length;
export const cutSize=modelSize(7);

export class CutNet extends ApproachEncoder {
  private readonly out=new Float32Array(cutMoves.length*heads);
  constructor(weights:readonly number[]){super(weights,7)}
  predict(x:Float32Array){
    const r=this.encode(x),g=x[51],g2=g*g;
    const turn=g*(.32+.68*Math.min(1,3*Math.abs(x[20])));
    for(let i=0;i<cutMoves.length;i++){
      const [boost,line]=cutMoves[i],pace=boost/.85;
      for(let j=0;j<heads;j++){
        const straight=r[j]+pace*g*r[heads+j]+(4*pace*(1-pace))*g2*r[heads*6+j];
        const change=r[heads*2+j]+line*r[heads*3+j]+
          (1-pace)*g*(r[heads*4+j]+line*r[heads*5+j]);
        const v=straight+Math.abs(line)*turn*change;
        this.out[i*heads+j]=j>=2?sigmoid(v):v;
      }
    }
    return this.out;
  }
}

export type CutProfile={fall:number;change:number;caution:number;turn:number;far:number};

// A turn without a burst no longer pays the price of an acceleration.
// A high turn price when far away leaves room for the longer intercept.
// Progress, readiness, hits, assistance and both time horizons for the
// fall cost carry the same weights as in the earlier score.
export function cutPick(y:Float32Array,x:Float32Array,p:CutProfile){
  let choice=0,best=closingValue(y,0,p.fall);
  const distance=Math.min(1,Math.max(0,2*x[1]));
  for(let i=1;i<cutMoves.length;i++){
    const [boost,line]=cutMoves[i],pace=boost/.85;
    const turn=Math.abs(line)*(p.turn+p.far*distance);
    const surge=pace*(p.change+p.caution*y[heads*i+5]);
    const value=closingValue(y,i,p.fall)-surge-turn;
    if(value>best){best=value;choice=i}
  }
  return choice;
}
