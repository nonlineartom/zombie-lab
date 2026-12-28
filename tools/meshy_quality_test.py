#!/usr/bin/env python3
"""Quality A/B on hoodie_teen. A: 8K retexture of the existing mesh. B: fresh high-poly + 4K texture.
Both are rigged. Output: assets/zombies/_quality_test/. Resumable via its own state.json."""
import json, sys, threading
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import meshy_zombies as mz

OUT = mz.OUT / "_quality_test"
ST = OUT / "state.json"
OUT.mkdir(parents=True, exist_ok=True)
st = json.loads(ST.read_text()) if ST.exists() else {}
lock = threading.Lock()
PROMPT = mz.STYLE + mz.ZOMBIES["hoodie_teen"]
SRC = mz.load_state()["hoodie_teen"]["refine"]


def save():
    with lock:
        ST.write_text(json.dumps(st, indent=2))


def rig(tag, task_id):
    if tag + "_rig" not in st:
        st[tag + "_rig"] = mz.call("POST", "/v1/rigging", {"input_task_id": task_id, "height_meters": 1.75})["result"]; save()
    g = mz.wait(f"/v1/rigging/{st[tag + '_rig']}", tag, "rig")["result"]
    mz.download(g.get("rigged_character_glb_url"), OUT / f"{tag}_rigged.glb")


def test_a():
    if "a_tex" not in st:
        st["a_tex"] = mz.call("POST", "/v1/retexture", {
            "input_task_id": SRC, "text_style_prompt": mz.ZOMBIES["hoodie_teen"] + ", photorealistic decayed skin, sharp detail",
            "enable_original_uv": True, "enable_pbr": True, "ai_model": "latest", "texture_resolution": "8k"})["result"]; save()
    r = mz.wait(f"/v1/retexture/{st['a_tex']}", "A", "retexture 8k")
    mz.download(r["model_urls"].get("glb"), OUT / "A_retex8k_static.glb")
    rig("A_retex8k", st["a_tex"])


def test_b():
    if "b_prev" not in st:
        st["b_prev"] = mz.call("POST", "/v2/text-to-3d", {
            "mode": "preview", "prompt": PROMPT, "ai_model": "latest", "pose_mode": "t-pose",
            "topology": "triangle", "target_polycount": 300000, "should_remesh": True, "symmetry_mode": "auto"})["result"]; save()
    mz.wait(f"/v2/text-to-3d/{st['b_prev']}", "B", "preview 300k")
    if "b_ref" not in st:
        st["b_ref"] = mz.call("POST", "/v2/text-to-3d", {
            "mode": "refine", "preview_task_id": st["b_prev"], "enable_pbr": True,
            "ai_model": "latest", "texture_resolution": "4k"})["result"]; save()
    r = mz.wait(f"/v2/text-to-3d/{st['b_ref']}", "B", "texture 4k")
    mz.download(r["model_urls"].get("glb"), OUT / "B_hipoly4k_static.glb")
    rig("B_hipoly4k", st["b_ref"])


ts = [threading.Thread(target=f) for f in (test_a, test_b)]
errs = []
def run(f):
    try: f()
    except Exception as e: errs.append(e); print("FAILED", f.__name__, e, flush=True)
ts = [threading.Thread(target=run, args=(f,)) for f in (test_a, test_b)]
[t.start() for t in ts]; [t.join() for t in ts]
print(mz.call("GET", "/v1/balance"))
