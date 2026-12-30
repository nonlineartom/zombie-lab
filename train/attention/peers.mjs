// A receiver can listen to the environment. The remaining walkers see only
// their current steering frame and nearby movement or intended headings.
// No identity, sound, destination, activity timer or reception flag reaches
// the peer predictor. Never use the teacher output in online inference.
const maximum = 12, width = 6;
export const features = maximum * width + 2;
export const maxTurn = 1.55;

export function mask(seed, count, listeners) {
  const ids = Array.from({length: count}, (_, i) => i);
  let s = (seed ^ 0x1831d2be) >>> 0;
  for (let i = count - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((i + 1) * s / 4294967296);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const result = new Uint8Array(count);
  for (const i of ids.slice(0, listeners)) result[i] = 1;
  return result;
}

function observe(i, f, sight, focus) {
  const x = f.x[i], y = f.y[i], gx = sight.goalX[i] - x, gy = sight.goalY[i] - y;
  const r = Math.max(.01, Math.hypot(gx, gy)), u = gx / r, v = gy / r;
  const peers = [];
  for (let j = 0; j < f.count; j++) {
    if (i === j || f.floorHeight[j] > 0) continue;
    const dx = f.x[j] - x, dy = f.y[j] - y, d2 = dx * dx + dy * dy;
    if (d2 < 9) peers.push({j, dx, dy, d2});
  }
  peers.sort((a, b) => a.d2 - b.d2);
  const n = Math.min(peers.length, maximum);
  const inputs = new Float32Array(features);
  inputs[0] = Math.min(r / 20, 1);
  inputs[1] = n;
  for (let k = 0; k < n; k++) {
    const {j, dx, dy} = peers[k], h = 2 + k * width;
    const angle = focus?.[j] ?? f.yaw[j];
    const c = Math.cos(angle), s = Math.sin(angle);
    inputs[h] = (dx * u + dy * v) / 3;
    inputs[h + 1] = (dy * u - dx * v) / 3;
    inputs[h + 2] = c * u + s * v;
    inputs[h + 3] = s * u - c * v;
    inputs[h + 4] = .65 * (f.vx[j] * u + f.vy[j] * v);
    inputs[h + 5] = .65 * (f.vy[j] * u - f.vx[j] * v);
  }
  return inputs;
}

export function socialProbe(receives, predictor, collect, plan = false) {
  const focus = plan ? new Float32Array(receives.length) : null;
  return {
    receives, collect,
    prepare(f, tick) {
      if (!focus || tick % 4) return;
      // Optional approximation of visible attention. Round the last cycle's
      // planned heading to 30 degrees. No distance or point leaves a sender.
      for (let j = 0; j < f.count; j++) {
        const x = f.swarm.dx[j], y = f.swarm.dy[j];
        const aim = x || y ? Math.atan2(y, x) : f.yaw[j];
        focus[j] = Math.round(aim * 6 / Math.PI) * Math.PI / 6;
      }
    },
    step(i, f, sight, teacher, steer) {
      if (!collect && !predictor) return steer();
      const inputs = observe(i, f, sight, focus);
      const x = f.x[i], y = f.y[i], ax = sight.goalX[i], ay = sight.goalY[i];
      const dx = ax - x, dy = ay - y;
      if (collect) {
        let label = 0;
        if (teacher) {
          const u = teacher[0] - x, v = teacher[1] - y;
          label = Math.max(-maxTurn, Math.min(maxTurn, Math.atan2(dx * v - dy * u, dx * u + dy * v)));
        }
        collect(inputs, label);
      }
      if (!predictor || !inputs[1]) return steer();
      const angle = predictor(inputs);
      const c = Math.cos(angle), s = Math.sin(angle);
      sight.goalX[i] = x + dx * c - dy * s;
      sight.goalY[i] = y + dy * c + dx * s;
      try {
        return steer();
      } finally {
        sight.goalX[i] = ax;
        sight.goalY[i] = ay;
      }
    },
  };
}
