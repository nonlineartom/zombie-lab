import sys, numpy as np, torch
g=torch.load("runs/keep/giant_g4.pt",map_location="cpu",weights_only=False); f=torch.load("runs/keep/family_0610.pt",map_location="cpu",weights_only=False)
n=len(g["rms"]["mean"]); assert n==len(f["rms"]["mean"]), (n,len(f["rms"]["mean"]))
print("same shapes:", all(g["net"][k].shape==f["net"][k].shape for k in f["net"]), "priv", len(g["prms"]["mean"]), len(f["prms"]["mean"]))
# what a body is (its rest heights and mass) never moved for him: take the family's widths, and start blind to them
for k in range(n-3,n):
    g["rms"]["mean"][k]=f["rms"]["mean"][k]; g["rms"]["var"][k]=f["rms"]["var"][k]
    for w in ("pi.0.weight","v.0.weight"): g["net"][w][:,k]=0.0
# pelvis height is absolute: shift it by the difference in hip height
g["rms"]["mean"][3]+= f["rms"]["mean"][n-3]-0.822; print("hip height family %.2f"%f["rms"]["mean"][n-3])
g["bodies"]=f["bodies"]; g["levels"]=np.zeros(6); g.pop("opt",None)
torch.save(g,"runs/keep/giant_as_family.pt")
