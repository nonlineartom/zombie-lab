import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

function layer([w, b]) {
  const out = new Float64Array(b.length);
  return (x, start = 0, mirror = 1) => {
    for (let i = 0; i < b.length; i++) {
      let v = b[i];
      for (let k = 0; k < w[i].length; k++) {
        v += x[start + k] * w[i][k] * (k % 2 ? mirror : 1);
      }
      out[i] = Math.tanh(v);
    }
    return out;
  };
}

export function observer(path) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const [a, b, c, d] = data.weights.map(layer);
  const pooled = new Float64Array(18);
  function read(x, mirror) {
    const n = x[1];
    pooled[0] = x[0];
    pooled[1] = n / 12;
    pooled.fill(0, 2, 10);
    pooled.fill(-1, 10);
    for (let j = 0; j < n; j++) {
      const row = b(a(x, 2 + j * 6, mirror));
      for (let k = 0; k < 8; k++) {
        pooled[k + 2] += row[k] / n;
        pooled[k + 10] = Math.max(pooled[k + 10], row[k]);
      }
    }
    return d(c(pooled))[0];
  }
  function predict(x) {
    return .775 * (read(x, 1) - read(x, -1));
  }
  assert.equal(data.x.length, 4);
  for (const [j, x] of data.x.entries()) {
    assert(Math.abs(predict(x) - data.angles[j]) < 1e-5);
    const flip = x.map((v, k) => k >= 2 && (k % 2) ? -v : v);
    assert(Math.abs(predict(x) + predict(flip)) < 1e-10);
    const permute = x.slice();
    for (let i = 0; i < x[1]; i++) {
      for (let k = 0; k < 6; k++) permute[2 + 6 * i + k] = x[2 + 6 * (x[1] - 1 - i) + k];
    }
    assert(Math.abs(predict(x) - predict(permute)) < 1e-10);
  }
  return predict;
}
