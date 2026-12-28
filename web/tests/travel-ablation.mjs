import {CrowdFlow} from '../src/crowdFlow.ts';

// Isolate the learned free walking model from the new pressure, speed cap
// and wall-slide changes. The trajectory hashes in travel-clearance.mjs
// check these method overrides against recordings made before the change.
export class WithoutPressure extends CrowdFlow {
  yieldGap(){}
  separate(px,py,near){super.separate(px,py,near)}
}
