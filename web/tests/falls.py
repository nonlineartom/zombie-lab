"""Real falls (R2 of acceptance.mjs) for several values of a character: how often it goes down, and gets up.
  python3 tests/falls.py builder dev_m1 '{}' '{"r_leg":0.6}'"""
import json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
web = Path(__file__).resolve().parents[1]; zombie, bundle, tries = sys.argv[1], sys.argv[2], sys.argv[3:] or ["{}"]
def run(t):
    json.loads(t)
    with tempfile.NamedTemporaryFile(suffix=".json") as f:
        o = subprocess.run(["nice", "node", "tests/acceptance.mjs", zombie, "20", "C1,R2", f.name], cwd=web, env={**os.environ, "BUNDLE": bundle, "TRAITS": t}, capture_output=True, text=True).stdout
    r = next((x for x in o.splitlines() if x.startswith("R2")), ""); c = next((x for x in o.splitlines() if x.startswith("C1")), "")
    return f"{zombie} {t:52s} would not fall {r.count('would not')}, {r[:52]} | bump {c[:8]}"
with ThreadPoolExecutor(6) as p:
    for x in p.map(run, tries): print(x, flush=True)
