// Mirrored recurrent residual, evaluated once per working hand per decision.
// The original learned reflex is the skip connection. Each hand keeps its
// own state. All roles and morphologies share weights.
const inputs = 19, cells = 8, outputs = 9;
export const attackSize = (inputs + 1) * cells + (cells + 1) * outputs;
const signed = (x: number) => Math.max(-1, Math.min(1, x));

export class AttackNet {
  readonly weights: readonly number[];
  private readonly states: Float64Array[];
  private readonly previous: Float64Array;
  private readonly obs = new Float64Array(inputs);
  private readonly residual = new Float64Array(outputs);

  constructor(count: number, weights: readonly number[]) {
    if (weights.length !== attackSize || !weights.every(Number.isFinite))
      throw Error('Invalid attack network');
    this.weights = weights;
    this.states = Array.from({length: 2 * count}, () => new Float64Array(cells));
    this.previous = new Float64Array(count * 2).fill(NaN);
  }

  clear(i: number) {
    this.states[i * 2].fill(0);
    this.states[i * 2 + 1].fill(0);
    this.previous[i * 2] = this.previous[i * 2 + 1] = NaN;
  }

  // Neither the player's buttons nor the defender's future cooldown are inputs.
  // deflected means this zombie has actually felt a recent parry or shove.
  run(i: number, side: number, role: number, base: readonly number[], gap: number,
      offAxis: number, height: number, slip: number, deflected: boolean, sinceTouch: number) {
    const k = 2 * i + side, h = this.states[k], w = this.weights, x = this.obs;
    x.set(base);
    x[9] = signed(offAxis * 2.5);
    x[10] = signed((height - 1.05) * 1.6);
    x[11] = Number.isFinite(this.previous[k]) ? signed((this.previous[k] - gap) * 16) : 0;
    this.previous[k] = gap;
    x[12] = signed(slip);
    x[13] = +deflected;
    x[14] = Math.max(0, 1 - 3 * sinceTouch);
    for (let j = 0; j < 4; j++) x[15 + j] = +(role === j);
    let p = 0;
    for (let j = 0; j < cells; j++) {
      let v = w[p++] * h[j];
      for (let f = 0; f < inputs; f++) v += w[p++] * x[f];
      // Fast proprioception and slower memory of contacts and misses.
      h[j] += (j < cells / 2 ? .52 : .105) * (Math.tanh(v) - h[j]);
    }
    for (let j = 0; j < outputs; j++) {
      let v = w[p++];
      for (let f = 0; f < cells; f++) v += w[p++] * h[f];
      this.residual[j] = 2.2 * Math.tanh(v * .55);
    }
    return this.residual;
  }
}
