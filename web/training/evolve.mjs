// Paired evolution strategies. The simulator need not be differentiable.
// Evaluate +/- the same perturbation with the same random draws, centre
// ranks across the population and accumulate a diagonal Adam update.
export function evolve(mean, random, state) {
  const noise = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const m = state?.m ?? mean.map(() => 0), v = state?.v ?? mean.map(() => 0);
  let step = state?.step ?? 0;
  return {
    mean,
    state: () => ({m, v, step}),
    ask(pairs, sigma) {
      return Array.from({length: pairs}, () => {
        const d = mean.map(() => noise() * sigma);
        return [mean.map((x,k) => x + d[k]), mean.map((x,k) => x - d[k])];
      }).flat();
    },
    update(pop, scores, sigma, rate, decay = .003) {
      if (!scores.every(Number.isFinite) || scores.length !== pop.length) throw Error('Bad fitness');
      const order = scores.map((_, i) => i).sort((a,b) => scores[a] - scores[b]);
      const ranks = scores.map(() => 0);
      for (let i = 0; i < order.length; ) {
        let j = i + 1;
        while (j < order.length && scores[order[j]] === scores[order[i]]) j++;
        for (let k = i; k < j; k++) ranks[order[k]] = (i + j - 1) / (order.length - 1) - 1;
        i = j;
      }
      step++;
      for (let k = 0; k < mean.length; k++) {
        let g = 0;
        for (let i = 0; i < pop.length; i += 2)
          g += (ranks[i] - ranks[i+1]) * (pop[i][k] - pop[i+1][k]) / (2 * sigma);
        g /= Math.sqrt(pop.length);
        m[k] = .86 * m[k] + .14 * g;
        v[k] = .985 * v[k] + .015 * g * g;
        const gradient = m[k] / (1 - .86 ** step) / (Math.sqrt(v[k] / (1 - .985 ** step)) + 1e-8);
        mean[k] += rate * (gradient - decay * mean[k]);
      }
    },
  };
}
