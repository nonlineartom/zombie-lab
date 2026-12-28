// Run the original foot placement on the same crowd trajectory. This shadow
// has its own arrays. Masking the release weight preserves XY anchors, the
// complete gait, collision heights and the motion of the supporting body.
import {StepOver} from '../src/stepOver.ts';

export class WithoutTransfer extends StepOver {
  constructor(count){
    super(count);
    for(const plant of [this.leftPlant,this.rightPlant]){
      const roll=plant.roll.bind(plant);
      plant.roll=(i,lift,limit,_weight,dt)=>roll(i,lift,limit,0,dt);
    }
  }
}
