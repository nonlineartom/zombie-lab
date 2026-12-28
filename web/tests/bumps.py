"""Which trait or controller makes a zombie topple at a walking bump? Falls in 200 trials of C1 (acceptance.mjs) for several settings, four at a time.

  python3 tests/bumps.py farmer,nurse dev_f '{}' '{"spine":1}' '{"slack":0}'      a bundle, then the characters' values to try
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

web = Path(__file__).resolve().parents[1]
zombies, bundle, tries = sys.argv[1].split(","), sys.argv[2], sys.argv[3:] or ["{}"]


def run(job):
    zombie, traits = job
    json.loads(traits)
    with tempfile.NamedTemporaryFile(suffix=".json") as f:
        env = {**os.environ, "BUNDLE": bundle, "TRAITS": traits}
        out = subprocess.run(["nice", "node", "tests/acceptance.mjs", zombie, "200", "C1", f.name], cwd=web, env=env, capture_output=True, text=True).stdout
    line = next((x for x in out.splitlines() if x.startswith("C1")), "no result")
    fell = re.search(r"fell (\d+)", line)
    return f"{bundle:8s} {zombie:15s} {traits:34s} fell {fell.group(1) if fell else '?':>3s} of 200   {line[:46]}"


with ThreadPoolExecutor(4) as pool:
    for r in pool.map(run, [(z, t) for z in zombies for t in tries]):
        print(r, flush=True)
