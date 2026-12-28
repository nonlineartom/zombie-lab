"""Peak power of getting up, each zombie as itself: power.py BUNDLE body,body. A person rises at 3 to 6 W/kg, their best jump is 50 to 60; keep the peak under about 20."""
import json, re, subprocess, sys
C = json.load(open("../model/characters.json"))
for z in sys.argv[2].split(","):
    c = C[z]
    o = subprocess.run([".venv/bin/python", "score.py", sys.argv[1], "--body", z, "--only", "rise", "--trials", "20", "--procs", "3", "--vigour", str(c["vigour"]), "--limbs", f"{c['l_arm']},{c['r_arm']},{c['l_leg']},{c['r_leg']}"], capture_output=True, text=True).stdout.split("\n")
    r = o[next(n for n, l in enumerate(o) if "effort (median" in l) + 1]
    m = re.search(r"(\d+)\s*\((\d+)\)\s+([\d.]+)\s+(\d+)%", r)
    h = next((l.split()[1] for l in o if l.strip().startswith("hand_share ")), "-")
    print(f"{z:15s} peak {m[1]} W/kg (worst {m[2]}), over 15 W/kg {m[4]}% of the rise, hands {h}" if m else f"{z}: {r.strip()[:80]}", flush=True)
