// Running. Two networks trained for it (train/hunt/sprint.zsh): one for the six people of the family, one for the five that know broken ground.
// Same bodies, same muscles and the same inputs as their walk. They take over in the open and hand back when he is down or has reached you.
import { Policy, type PolicyBundle } from '../../src/policy.ts';
import { createFastPolicy } from '../../src/fastPolicy.ts';
import type { Sim } from '../../src/sim.ts';

export class Sprint {
  private engine: { act: (o: Float32Array) => Float32Array }; readonly bodies: string[]; readonly top: number; private dim: number;
  constructor(b: PolicyBundle) { const p = new Policy(b); if (!(p.selfTest() < 1e-3)) throw Error(`${b.policy_id} failed its self-test`); this.engine = createFastPolicy(p); this.bodies = b.bodies ?? []; this.top = b.speed_cmd; this.dim = b.obs_dim; }
  fits(id: string, walk: PolicyBundle) { return this.bodies.includes(id) && walk.obs_dim === this.dim && walk.action_filter === 0.4; }
  /** Blend into `action`. `share`: how much of it he is doing, which the caller keeps. */
  run(sim: Sim, obs: Float32Array, action: Float32Array, share: number, ask: number) {
    const at = 18 + 3 * sim.nAct + sim.nTouch - 1, was = obs[at]; obs[at] = ask * sim.speedScale; const quick = this.engine.act(obs); obs[at] = was; // only the speed he is asked for differs
    for (let j = 0; j < action.length; j++) action[j] += share * (quick[j] - action[j]);
  }
}
