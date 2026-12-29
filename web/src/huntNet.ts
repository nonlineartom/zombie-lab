// Export order is torch.nn.Linear, row-major (matrix, bias) twice.
// One step per actor per 200 ms sensory sample. No inference allocations.
const inputs = 23, cells = 16, channels = 3;
const width = inputs + cells, head = (width + 1) * cells;
export const huntSize = head + channels * (cells + 1);
const logistic = (x: number) => 1 / (1 + Math.exp(-x));

export class HuntNet {
  readonly obs = new Float32Array(inputs);
  private readonly w: Float32Array;
  private readonly memory: Float32Array;
  private readonly next = new Float32Array(cells);
  private readonly action = new Float32Array(channels);

  constructor(count: number, weights: ArrayLike<number>) {
    this.w = Float32Array.from(weights);
    if (this.w.length !== huntSize || !this.w.every(Number.isFinite)) throw Error('Invalid hunt network');
    this.memory = new Float32Array(count * cells);
  }
  clear(i: number) { this.memory.fill(0, i * cells, (i + 1) * cells) }

  run(i: number) {
    const {w, obs, next, memory, action} = this;
    const base = cells * i;
    let p = 0;
    for (let j = 0; j < cells; j++) {
      let v = w[width * cells + j];
      for (let k = 0; k < inputs; k++) v += w[p++] * obs[k];
      for (let k = 0; k < cells; k++) v += w[p++] * memory[base + k];
      const h = memory[base + j], rate = j < 8 ? .80 : j < 12 ? .31 : .115;
      next[j] = h + rate * (Math.tanh(v) - h);
    }
    memory.set(next, base);
    p = head;
    for (let j = 0; j < channels; j++) {
      let v = w[head + cells * channels + j];
      for (let k = 0; k < cells; k++) v += w[p++] * next[k];
      action[j] = j ? logistic(v) : Math.tanh(v);
    }
    return action;
  }
}
