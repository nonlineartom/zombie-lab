"""Distil a student on the teacher and student distributions of physical states.
This only writes the requested experiment folder under evidence/student.
Usage from train: .venv/bin/python -u student_distill.py
"""
import os
for k in ['VECLIB_MAXIMUM_THREADS','OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS']:
    os.environ[k]='1'
import argparse, base64, hashlib, json, time
from datetime import datetime, timezone
from pathlib import Path
import numpy as np
from zlab.bundle import BundleActor, bundle_path
from zfast.env import BatchEnv, ROOT

parser=argparse.ArgumentParser()
parser.add_argument('--name',default='lite')
parser.add_argument('--teacher',default='family_preview')
parser.add_argument('--hidden',default='176,128')
parser.add_argument('--seed',type=int,default=791)
parser.add_argument('--passes',type=int,default=6)
parser.add_argument('--steps',type=int,default=704)
parser.add_argument('--envs',type=int,default=192)
parser.add_argument('--threads',type=int,default=2)
parser.add_argument('--epochs',type=int,default=11)
parser.add_argument('--batch',type=int,default=1536)
parser.add_argument('--lr',type=float,default=.0016)
parser.add_argument('--resume')
parser.add_argument('--walk-focus',action='store_true')
parser.add_argument('--clip-loss',type=float,default=.5)
args=parser.parse_args()
rng=np.random.default_rng(args.seed)
out=ROOT/'evidence'/'student'/args.name
out.mkdir(exist_ok=True,parents=True)
teacher_path=bundle_path(args.teacher)
teacher=BundleActor(args.teacher)
assert teacher.activation=='elu'
W=[a for w,b in teacher.layers for a in (w.T.copy(),b.copy())]
tic=time.monotonic()
def log(*args):
    print('%7.1fs'%(time.monotonic()-tic),*args,flush=True)
def elu(v):
    # Avoid overflow from evaluating exp in the positive region.
    return v+np.expm1(np.minimum(v,0))-np.minimum(v,0)
def act(W,x):
    a=elu(x@W[0]+W[1]);b=elu(a@W[2]+W[3])
    return a,b,b@W[4]+W[5]
def init(x,w1,w2):
    # Structured pruning followed by least-squares refits. Keep features with
    # unique downstream signal after accounting for correlated neurons.
    def retained(act,w,n):
        h=act.astype(np.float64);h-=h.mean(0)
        cov=h.T@h/len(h)
        weights=w.astype(np.float64)
        base=cov@weights
        mask=np.ones(len(h[0]),bool);kept=[]
        for j in range(n):
            diag=np.maximum(np.diag(cov),1.e-10)
            k=int(np.argmax((base**2).sum(1)/diag*mask))
            col=cov[:,k].copy()/diag[k]
            base-=np.outer(col,base[k])
            cov-=np.outer(col,cov[k])
            kept.append(k);mask[k]=False
        return kept
    def fit(h,y):
        a=np.concatenate([h,np.ones((len(h),1))],axis=1)
        u=np.linalg.solve(a.T@a+np.eye(a.shape[1])*.001*len(a),a.T@y)
        return u[:-1].astype(np.float32),u[-1].astype(np.float32)
    a,b,y=act(W,x)
    j=retained(a,W[2],w1); k=retained(b,W[4],w2)
    wa,ba=W[0][:,j].copy(),W[1][j].copy()
    ap=a[:,j];wb,bb=fit(ap,a@W[2][:,k]+W[3][k])
    wc,bc=fit(elu(ap@wb+bb),y)
    return [wa,ba,wb,bb,wc,bc]
def encode(x):
    return base64.b64encode(x.astype('<f4').tobytes()).decode()
def save(s,stage,states):
    b=teacher.b.copy()
    b.update(policy_id='student_'+args.name,label=f'Compressed {args.hidden}')
    b['meta']=dict(exported=datetime.now(timezone.utc).isoformat(),teacher=b['meta']['checkpoint'],
        teacher_exported=b['meta']['exported'],teacher_sha256=hashlib.sha256(teacher_path.read_bytes()).hexdigest(),distillation=vars(args),
        train_steps=states,params=sum(p.size for p in s),round=stage)
    b['layers']=[{'w_b64':encode(w.T),'b_b64':encode(bias),'in':len(w),'out':len(bias)} for w,bias in zip(s[::2],s[1::2])]
    b['test_vectors']=[{**v,'action':act(s,np.clip((np.array(v['obs'],np.float32)-teacher.mean)/teacher.std,-teacher.clip,teacher.clip))[-1].tolist()} for v in b['test_vectors']]
    dest=out/('round%d.json'%stage)
    dest.write_text(json.dumps(b,separators=(',',':')))
    temp=out/'latest.tmp';temp.write_bytes(dest.read_bytes());temp.replace(out/'policy.json')
    log('exported',dest.name,'parameters',b['meta']['params'])
def collect(p,s,n):
    params=dict(teacher.b['meta']['env_params'])
    # No harness. Mix ordinary walking, recovered states, approaches and bumps.
    params.update(assist=0.,p_fallen=.32,p_crouch=.05,p_bear=.04,chr_p=.94,episode_s=11.,trait_switch_s=99.,push=.0,charge=.25)
    if args.walk_focus:
        params.update(p_fallen=.07,p_crouch=.02,p_bear=.01,chr_p=.98,episode_s=9.,charge=.10)
    env=BatchEnv(teacher.bodies,args.envs,args.threads,args.seed+1901*(p+3),params)
    obs,_=env.reset()
    xs=np.empty((n,args.envs,len(teacher.mean)),np.float32)
    ys=np.empty((n,args.envs,teacher.b['act_dim']),np.float32)
    beta=[0,.50,.80,.97,1.0,1.0][min(5,max(0,p))] if s is not None else 0
    jitter=.052 if p<2 else .023
    if args.walk_focus:jitter*=.57
    try:
        for t in range(n):
            x=xs[t]
            np.clip((obs-teacher.mean)/teacher.std,-teacher.clip,teacher.clip,out=x)
            y=ys[t];y[:]=act(W,x)[2]
            u=y
            if beta>0:
                learner=act(s,x)[2]
                u=learner if beta==1 else (1-beta)*y+beta*learner
            obs,*_=env.step(u+jitter*rng.standard_normal(y.shape,dtype=np.float32))
        stats=env.stats()
        log('round',p,'new states',n*args.envs,'student fraction',beta,
            'successful rises',int(sum(d['ep_fallen_ok'] for d in stats)),'of',int(sum(d['ep_fallen'] for d in stats)))
    finally: env.close()
    return xs.reshape(-1,xs.shape[-1]),ys.reshape(-1,ys.shape[-1])
def check(x,y,s):
    pred=act(s,x)[2]
    return 'raw MAE %.5f  motor MAE %.5f  p99 %.4f'%(np.abs(y-pred).mean(),np.abs(np.clip(y,-1,1)-np.clip(pred,-1,1)).mean(),np.quantile(abs(pred-y),.99))
def train(x,y,valid,s,epochs,base_lr):
    a=[np.zeros_like(v) for v in s];b=[v.copy() for v in a]
    it=0
    for e in range(epochs):
        idx=rng.permutation(len(x))
        lr=base_lr*(.08+.92*.5*(1+np.cos(np.pi*e/epochs)))
        for j in range(0,len(x)-args.batch+1,args.batch):
            ii=idx[j:j+args.batch];u=x[ii];v=y[ii];it+=1
            h1,h2,r=act(s,u)
            dr=(r-v)*(1+args.clip_loss*(np.abs(v)<1))
            db=(dr@s[4].T)*(1+np.minimum(0,h2))
            da=(db@s[2].T)*(1+np.minimum(0,h1))
            grad=[u.T@da,da.sum(0),h1.T@db,db.sum(0),h2.T@dr,dr.sum(0)]
            step=lr*np.sqrt(1-.995**it)/(1-.9**it)
            for k,g in enumerate(grad):
                a[k]*=.9;a[k]+=.1*g
                b[k]*=.995;b[k]+=.005*g*g
                s[k]-=np.float32(step)*a[k]/(np.sqrt(b[k])+1.e-7)
        if e in {0,epochs//2,epochs-1}: log('epoch',e,check(*valid,s))
def main():
    valid=collect(-1,None,min(args.steps,270))
    valid=(valid[0][::4].copy(),valid[1][::4].copy())
    pool=[]
    s=None
    if args.resume:
        model=BundleActor(args.resume);s=[a for w,b in model.layers for a in (w.T.copy(),b.copy())]
    states=0
    for p in range(args.passes):
        x,y=collect(p,s,args.steps)
        states+=len(x)
        if s is None:
            s=init(x[rng.integers(0,len(x),size=20000)],*map(int,args.hidden.split(',')))
            log('pruned',check(*valid,s))
        if p>0: log('student distribution',check(x[::12],y[::12],s))
        pool.append((x,y))
        if len(pool)>4:pool.pop(1)
        xx,yy=map(np.concatenate,zip(*pool))
        train(xx,yy,valid,s,args.epochs*(2 if not p else 1),args.lr/(1+.8*p))
        save(s,p,states)
if __name__=='__main__':main()
