import {huntWeights as steering} from './huntWeights.ts';
import {approachWeights as approach} from './approachWeights.ts';
import {attackWeights as attack} from './attackWeights.ts';
import type {HuntConfig} from './hunt.ts';
import type {HuntSettings} from './huntView.ts';

// Keep all model data inside the worker. UI messages carry only the draw.
export function liveHunt(settings:HuntSettings):HuntConfig{
  return {steering,approach,attack,...settings};
}
