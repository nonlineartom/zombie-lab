"""Starting points for the second cast, each from the nearest finished controller (weights only, no motion): python seed_cast2.py -> runs/seed2/*.pt

What a body is (rest heights, mass) hardly moved in the source's training, so a new body's values would explode through the normaliser: the seed
starts blind to those three inputs, centred on the new body, and its pelvis height is shifted to suit."""
import json, subprocess, sys
from pathlib import Path
import mujoco, numpy as np, torch
from zfast.env import body_path
K = Path("/Users/tom/CLAUDE/zombies/train/runs/keep"); O = Path("runs/seed2"); O.mkdir(parents=True, exist_ok=True)
PEOPLE = ["riot_officer", "bride", "chef", "old_woman", "runner"]
SRC = dict(people5=("final2_40M", PEOPLE), knuckle_brute=("final2_40M", None), tiny_husk=("final2_40M", None), stilt_legs=("lanky_stalker_0650", None), ball=("final2_40M", None),
           armless=("final2_40M", None), one_leg=("legless_0430", None), half_crawler=("legless_0430", None), scythe_arm=("final2_40M", None), big_head=("final2_40M", None), two_heads=("final2_40M", None))
def rest(b):
    m = mujoco.MjModel.from_xml_path(str(body_path(b))); d = mujoco.MjData(m); mujoco.mj_forward(m, d); p = m.body("pelvis").id
    return np.array([m.qpos0[m.joint("root").qposadr[0] + 2], d.site("head_ref").xpos[2], np.log(m.body_subtreemass[p] / 70)])
fam = torch.load(K / "final2_40M.pt", map_location="cpu", weights_only=False)
fam_var = np.array(fam["rms"]["var"][-3:])
for n, (src, bodies) in SRC.items():
    bs = bodies or [n]; f = O / f"{n}.pt"
    print(subprocess.run([sys.executable, "-m", "zfast.port", str(K / f"{src}.pt"), bs[0], str(f)], capture_output=True, text=True).stdout.strip())
    ck = torch.load(f, map_location="cpu", weights_only=False); old = float(ck["rms"]["mean"][-3]); R = np.array([rest(b) for b in bs]); k = float(R[:, 0].mean()) / old if n not in ("half_crawler", "one_leg") else 1.0  # he lies on his belly either way
    ck["rms"]["mean"][-3:] = R.mean(0); ck["rms"]["var"][-3:] = np.maximum(fam_var, R.var(0) + 1e-4)
    for w in ("pi.0.weight", "v.0.weight"): ck["net"][w][:, len(ck["rms"]["mean"]) - 3 : len(ck["rms"]["mean"])] = 0
    ck["rms"]["mean"][3] *= k; ck["rms"]["var"][3] *= k * k; ck["bodies"] = bs; ck["levels"] = np.zeros(len(bs)); ck.setdefault("extra", {})["level_chr"] = 0.3
    torch.save(ck, f); print(f"  {n}: rest pelvis, head, log mass {R.mean(0).round(2)}, hip height x{k:.2f}")
