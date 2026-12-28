"""A controller that never saw an input move (limb strengths, when trait_p was 0) has a normaliser with no width for it: any other value blows up.
Give those inputs a sensible width and start the network blind to them, so it behaves exactly as before until it learns to use them.
   open_inputs.py in.pt out.pt"""
import sys, numpy as np, torch
ck = torch.load(sys.argv[1], map_location="cpu", weights_only=False)
rms, net = ck["rms"], ck["net"]; n = len(rms["mean"]); ctx = n - 11
for k in range(ctx, ctx + 4):
    if rms["var"][k] < 1e-3:
        rms["var"][k] = 0.06
        for w in ("pi.0.weight", "v.0.weight"):
            net[w][:, k] = 0.0
        print("opened input", k - ctx, "mean %.2f" % rms["mean"][k])
print("other context widths", np.round(np.sqrt(rms["var"][ctx + 4 :]), 3), "count", rms.get("count"))
ck.pop("opt", None) if "--keep-opt" not in sys.argv else None
torch.save(ck, sys.argv[2])
