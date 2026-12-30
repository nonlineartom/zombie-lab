"""Train a shared recurrent graph policy for physical and reduced pursuers.

The differentiable arena teaches steering and local communication cheaply.
Actual contacts and player hits are measured separately in web/training.
Run with the existing train/.venv. All lengths are metres, step = 0.20 s.
"""
import argparse
import json
import math
from pathlib import Path
import time

import torch
from torch import nn
from torch.nn import functional as F

INPUTS, HIDDEN, OUTPUTS = 23, 16, 3
DT = 0.2
clip = lambda x: x.clamp(0, 1)
signed = lambda x: x.clamp(-1, 1)


class Hunt(nn.Module):
    def __init__(self):
        super().__init__()
        self.update = nn.Linear(INPUTS + HIDDEN, HIDDEN)
        self.read = nn.Linear(HIDDEN, OUTPUTS)
        self.register_buffer('rate', torch.tensor([.80]*8 + [.31]*4 + [.115]*4))

    def forward(self, obs, state):
        proposal = self.update(torch.cat([obs, state], -1)).tanh()
        state = state + self.rate * (proposal - state)
        out = self.read(state)
        turn = out[..., 0].tanh()
        effort, call = out[..., 1:].sigmoid().unbind(-1)
        return state, turn, effort, call

    def export(self):
        return torch.cat([p.detach().reshape(-1) for p in self.parameters()]).tolist()


def player(b, steps, difficulty):
    # Sprint, cut across the pack, curl back, hesitate, then pick a new bearing.
    # No trajectory parameters or future coordinates go to an actor.
    a = torch.rand(b, 1) * (2 * math.pi)
    phase = torch.rand(b, 1) * (2 * math.pi)
    freq = torch.rand(b, 1) * .27
    u = torch.rand(b, 1)
    pace = (.22 + .98 * torch.rand(b, 1)) * (u > .09)
    turn = (torch.rand(b, 1) - .5) * (1.4 + difficulty * 1.8)
    vel = []
    for j in range(steps + 12):
        if j > 0 and j % 8 == 0:
            change = torch.rand(b, 1) < .30 * difficulty
            a = a + change * (torch.rand(b, 1) - .5) * 4
        direction = a + turn * (phase + freq * j).sin()
        speed = pace + (u > .76) * 1.16 * (phase + j*.19).sin().relu() * difficulty
        vel.append(torch.stack([direction.cos(), direction.sin()], -1) * speed[..., None])
    velocity = torch.stack(vel)
    return torch.cat([torch.zeros_like(velocity[:1]), velocity.cumsum(0) * DT]), velocity


def run(net, batch, count, steps, difficulty=1., mute=False):
    b, n = batch, count
    rand = lambda: torch.rand(b, n)
    side = torch.where(rand() < .5, -1., 1.)
    bold = rand() * 2 - 1
    angle = (rand() - .5) * (torch.rand(b, 1) * 5.3 + 1.) + torch.rand(b, 1) * 6.28
    radius = 1.35 + rand() * (3.3 + difficulty * 4.5)
    z = torch.stack([angle.cos(), angle.sin()], -1) * radius[..., None]
    v = torch.randn_like(z) * .14
    stamina = .45 + rand() * .55
    heat = rand() * 2 - 1
    peak = torch.where(rand() < .08, .23, .80 + rand() * .62)
    ability = signed((peak - 1) * 2)
    roles = F.one_hot(torch.randint(0, 4, (b, n)), 4).float()
    attack, fast, loud, clever = roles.unbind(-1)
    target, velocity = player(b, steps, difficulty)
    trust = torch.ones_like(side)
    lost = rand() < .18
    previous = torch.zeros_like(side)
    last_effort = previous + .5
    call = pressure = previous
    state = torch.zeros(b, n, HIDDEN)
    edges = 1 - torch.eye(n)
    terms = []
    metrics = []
    reached = torch.zeros_like(side, dtype=torch.bool)
    for t in range(steps):
        # Local two-hop propagation: read the last round before writing this one.
        # Visibility dropout stands in for district occluders in the cheap arena.
        identity = z.unsqueeze(1) - z.unsqueeze(2)
        d2 = identity.square().sum(-1) + .0001
        d = d2.sqrt()
        clear = edges * (d2 < 9) * (torch.rand_like(d2) > .08*difficulty)
        weight = clear * (1 - d2 / 9)
        total = weight.sum(-1)
        inv = 1 / total.clamp_min(1)
        chorus = (call[:, None, :] * weight).amax(-1)
        if mute:
            chorus = chorus * 0
        align = torch.bmm(weight, v)
        align = align / torch.maximum(.65 / inv, align.norm(dim=-1)).clamp_min(.01)[..., None]
        closing = (identity * (v.unsqueeze(2) - v.unsqueeze(1))).sum(-1) / d
        near = clear * (1.10 + .34 * closing.clamp(0, 1.2) - d).relu()
        repel = (near + .13 * weight * pressure.unsqueeze(1)) / d
        avoid = -1.8 * (repel[..., None] * identity).sum(2)
        avoid = avoid / avoid.norm(dim=-1, keepdim=True).clamp_min(1)
        pressure = clip(near.sum(-1) * .61)
        delta = target[t] - z
        r = delta.norm(dim=-1).clamp_min(.05)
        forward = delta / r[..., None]
        left = torch.stack([-forward[..., 1], forward[..., 0]], -1) * side[..., None]
        dot = lambda a, b: (a * b).sum(-1)
        lost = torch.where(rand() < .15, rand() < .24, lost) & (r > 2.6)
        trust = torch.where(lost, (trust - .11).relu(), torch.ones_like(trust))
        sensed = velocity[max(t-1, 0)] * trust[..., None] + torch.randn_like(v) * (.07 + .12*difficulty)
        heat = signed(.88 * heat + (rand() - .5) * .83)
        obs = torch.cat([torch.stack([
            signed(r / 6 - 1), signed((r - 1.5)*.76),
            signed(dot(v, forward)), signed(dot(v, left)),
            signed(dot(sensed, forward)*.72), signed(dot(sensed, left)*.72),
            dot(avoid, forward), dot(avoid, left), dot(align, forward), dot(align, left),
            clip(total / 4), chorus, trust, heat, bold, stamina, ability, previous, last_effort
        ], -1), roles], -1)
        state, turn, effort, call = net(obs, state)
        room = clip((r - .88)*.88)
        actual = turn * room
        bearing = forward*actual.cos()[...,None] + left*actual.sin()[...,None]
        # A short lag and finite speed, with soft contact for differentiation.
        desire = (.12 + .88 * effort) * peak
        steer = .46 * (bearing * desire[...,None] - v)
        v = v + steer + .065 * avoid
        z = z + DT * v - .47 * ((clear * (.67-d).relu()/d)[...,None] * identity).sum(2)
        z = z - forward * (.62-r).relu()[...,None]
        gap = (z - target[t+1]).norm(dim=-1)
        reached = reached | (gap < .95)
        # Pay for a closing trajectory and attacking from multiple sides.
        # Side approaches are worth much less if they never make it to the pack.
        close = ((1.45-gap) * 3).sigmoid()
        coverage = forward * ((3.5-r)*1.8).sigmoid()[...,None]
        spread = (coverage.sum(1).norm(dim=-1) - coverage.norm(dim=-1).sum(1)) / n
        collision = ((.79 - d).relu() * clear).sum(-1)
        # Hindsight teaches interception. Forecast labels are detached and can
        # be wrong on a sudden double back. Clever hunters get a longer horizon.
        with torch.no_grad():
            ahead = (target[t+3] - target[t]) * (.23 + .85 * fast + .31 * loud)[...,None]
            ahead = ahead + (target[t+9] - target[t]) * clever[...,None]
            offset = dot(ahead, left) / r.clamp(1.2,4.0)
            crowd = clip(total * .55)
            split = (.12*fast + .21*loud + .42*clever) * crowd
            hunt = (offset*1.34 + split*(1+.52*bold) + (.065+.21*loud+.10*clever)*heat
                    + (.52-.38*attack)*dot(avoid,left) + .12*loud*dot(align,left))
            hunt = signed(hunt) * clip((r - .8)*1.5)
            # Stamina and an autocorrelated impulse create asynchronous bursts.
            # Nearby shouts can interrupt hesitation and fatigue.
            frenzy = ((stamina - .33 + .35*heat + .15*bold + .49*chorus) * 11).sigmoid()
            rush = clip((3-r)*.62)
            effort_target = (.79*attack + fast*(.58+.42*frenzy) +
                loud*(.20+.59*frenzy+.13*heat) + clever*(.46+.19*frenzy+.09*bold)
                + .12*heat*(1-fast) + (.29-.19*fast)*chorus)
            effort_target = clip(effort_target + rush*(.21*attack+.15*clever+.20*loud)
                                 - pressure*(.08*fast+.14*loud+.24*clever))
            effort_target *= .4+.6*torch.maximum(trust,.68*chorus)
            alarm = ((.76*heat + .45*bold + .58*stamina + .52*pressure + .4*rush - .31)*9).sigmoid()
            shout = trust * (.025+.065*attack+.84*loud*alarm+.065*fast*frenzy)
        follow = (turn - hunt).square() + 1.75*(effort - effort_target).square() + .98*(call-shout).square()
        pursuit = .038*gap - .22*close + .14*collision + .016*steer.square().sum(-1)
        smooth = .008*(turn-previous).square() + .012*(effort-last_effort).square()
        terms.append((follow + smooth + difficulty * pursuit).mean() + difficulty * .18*spread.mean())
        metrics.append(torch.stack([close.mean(), -spread.mean(), collision.mean(), follow.mean(),
                                    effort.mean(), turn.abs().mean(), call.mean(), chorus.mean()]).detach())
        stamina = clip(stamina + .2 * (.45 - effort*.625))
        previous, last_effort = turn, effort
    stats = dict(zip(['close','spread','crowding','style_loss','effort','steer','call','heard'],
                     torch.stack(metrics).mean(0).tolist()))
    stats['reach'] = reached.float().mean().item()
    return torch.stack(terms).mean(), stats


def save(path, data):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(data, separators=(',',':')) + '\n')
    temp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--seed', type=int, default=134711)
    parser.add_argument('--updates', type=int, default=2000)
    parser.add_argument('--batch', type=int, default=48)
    parser.add_argument('--steps', type=int, default=28)
    parser.add_argument('--count', type=int, default=10)
    parser.add_argument('--threads', type=int, default=1)
    parser.add_argument('--resume', action='store_true')
    parser.add_argument('--init', help='JSON weights from web/training/hunt-seeds.mjs')
    args = parser.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    net = Hunt()
    if __package__:
        from .warm import initialize
    else:
        from warm import initialize
    initialize(net, 'steering', args.init)
    opt = torch.optim.AdamW(net.parameters(), lr=.009)
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    config = {k:v for k,v in vars(args).items() if k not in ['out','resume']}
    if args.init is None:
        del config['init']
    start, best = 0, float('inf')
    if args.resume:
        check = torch.load(out/'latest.pt', weights_only=True)
        if check['config'] != config:
            raise ValueError('Resume with identical training settings')
        net.load_state_dict(check['net'])
        opt.load_state_dict(check['opt'])
        torch.set_rng_state(check['rng'])
        start, best = check['step'], check['best']
    elif (out/'history.jsonl').exists():
        raise FileExistsError('Use a new output directory or --resume')
    begin = time.monotonic()
    for step in range(start+1, args.updates+1):
        opt.param_groups[0]['lr'] = .0008 + .0082 * (.5+.5*math.cos(math.pi*step/args.updates))
        opt.zero_grad()
        loss, stats = run(net, args.batch, args.count, args.steps, min(1., .20 + 2*step/args.updates))
        loss.backward()
        norm = nn.utils.clip_grad_norm_(net.parameters(), .65, error_if_nonfinite=True)
        opt.step()
        if step % 25 == 0 or step in (1, args.updates):
            with torch.no_grad(), torch.random.fork_rng(devices=[]):
                torch.manual_seed(16038)
                val, metrics = run(net, 192, args.count, args.steps)
            report = dict(step=step, seconds=time.monotonic()-begin, train=stats, valid=metrics,
                          loss=loss.item(), norm=norm.item(), score=val.item())
            print(json.dumps(report), flush=True)
            with (out/'history.jsonl').open('a') as f:
                f.write(json.dumps(report)+'\n')
            checkpoint = dict(step=step, config=config, weights=net.export(), valid=metrics, score=val.item())
            if val.item() < best:
                best = val.item()
                save(out/'best.json', checkpoint)
            save(out/'weights.json', checkpoint)
            torch.save(dict(net=net.state_dict(), opt=opt.state_dict(), rng=torch.get_rng_state(), config=config,
                            step=step, best=best), out/'state.tmp')
            (out/'state.tmp').replace(out/'latest.pt')


if __name__ == '__main__':
    main()
