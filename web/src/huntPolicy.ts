import {formationModel} from './formationWeights.ts';
import {surgeWeights,rushPolicy} from './surgeWeights.ts';
import {pulseWeights} from './pulseWeights.ts';
import {searchWeights as search} from './searchWeights.ts';
import {styleWeights as styles} from './styleWeights.ts';
import {trafficModel} from './trafficWeights.ts';
import {pincerWeights} from './pincerWeights.ts';
import {ambushWeights} from './ambushWeights.ts';
import {ambushMask} from './ambushRoles.ts';
import {strideWeights as stride} from './strideWeights.ts';
import {lungeWeights as lunges} from './lungeWeights.ts';
import {strikeWeights,holdWeights,biteWeights} from './strikeWeights.ts';
import {trailWeights as trail} from './trailWeights.ts';
import {huntWeights as steering} from './huntWeights.ts';
import {approachWeights as approach} from './approachWeights.ts';
import {rallyWeights as rally} from './rallyWeights.ts';
import {attackWeights as attack} from './attackWeights.ts';
import type {HuntConfig} from './hunt.ts';
import type {HuntSettings} from './huntView.ts';

export type HuntArena='yard'|'ambush'|'cast'|'district';
// Keep all model data inside the worker. UI messages carry only the draw.
export function liveHunt(settings:HuntSettings,rush?:HuntConfig['rush'],dash?:HuntConfig['dash'],arena:HuntArena='yard'):HuntConfig{
  return {steering,approach,attack,rush,dash,rally,trail,lunges,styles,stride,search,
    pulse:arena==='district'||arena==='cast'?pulseWeights:undefined,
    surgeGate:arena==='cast'?surgeWeights:undefined,
    rushPolicy:arena==='cast'&&!settings.filmContinuous?rushPolicy:undefined,
    traffic:arena==='cast'?trafficModel:undefined,
    formation:arena==='ambush'?formationModel:undefined,
    flankers:arena==='ambush'?ambushMask:undefined,
    pincer:arena==='ambush'?ambushWeights:arena==='yard'?pincerWeights:undefined,
    strike:{weights:strikeWeights,hold:holdWeights,bite:biteWeights},...settings};
}
