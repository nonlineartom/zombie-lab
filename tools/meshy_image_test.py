#!/usr/bin/env python3
"""Test C on hoodie_teen: concept image -> image-to-3D (300k tris, 4K PBR) -> rig.
Usage: meshy_image_test.py image | model.  Output: assets/zombies/_quality_test/ (C_*). Resumable."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import meshy_zombies as mz

OUT = mz.OUT / "_quality_test"
ST = OUT / "state_c.json"
st = json.loads(ST.read_text()) if ST.exists() else {}
def save(): ST.write_text(json.dumps(st, indent=2))

PROMPT = (
    "Full body character concept art for a 3D model, single figure, front view, standing in a strict T-pose "
    "with arms straight out to the sides and legs slightly apart, whole body visible head to toe, plain light grey "
    "studio background, flat even lighting, no shadows. A photorealistic teenage zombie in a torn dark grey hoodie "
    "with the hood down, ripped jeans and worn trainers. Rotting grey-green skin with open wounds on the cheek, "
    "matted dark hair. The eyes are the focal point: wide open, large, clearly defined round eyeballs set in deep "
    "dark sockets, glossy wet milky-white clouded corneas with a pale visible iris and small dark pupil, red "
    "bloodshot rims, crisp eyelids, the eyes sharply distinct in colour and shine from the dull matte skin around "
    "them. Sharp focus, highly detailed face, realistic film creature design."
)
MODELS = ["nano-banana-pro", "nano-banana-3", "nano-banana"]

def image():
    if "img" not in st:
        for m in MODELS:
            try:
                st["img"] = mz.call("POST", "/v1/text-to-image", {"ai_model": m, "prompt": PROMPT, "pose_mode": "t-pose"})["result"]
                st["img_model"] = m; save(); break
            except Exception as e:
                print("model", m, "refused:", str(e)[:200], flush=True)
        else:
            raise SystemExit("no image model accepted")
    r = mz.wait(f"/v1/text-to-image/{st['img']}", "C", "concept image")
    for i, u in enumerate(r["image_urls"]):
        mz.download(u, OUT / f"C_concept_{i}.png")
    print("image model", st.get("img_model"), "credits", r.get("consumed_credits"))

def model():
    if "m3d" not in st:
        st["m3d"] = mz.call("POST", "/v1/image-to-3d", {
            "input_task_id": st["img"], "ai_model": "latest", "pose_mode": "t-pose",
            "should_remesh": True, "topology": "triangle", "target_polycount": 300000,
            "should_texture": True, "enable_pbr": True, "texture_resolution": "4k",
            "target_formats": ["glb"]})["result"]; save()
    r = mz.wait(f"/v1/image-to-3d/{st['m3d']}", "C", "image-to-3d 300k 4k")
    mz.download(r["model_urls"].get("glb"), OUT / "C_image4k_static.glb")
    print("credits", r.get("consumed_credits"))
    if "rig" not in st:
        st["rig"] = mz.call("POST", "/v1/rigging", {"input_task_id": st["m3d"], "height_meters": 1.75})["result"]; save()
    g = mz.wait(f"/v1/rigging/{st['rig']}", "C", "rig")["result"]
    mz.download(g.get("rigged_character_glb_url"), OUT / "C_image4k_rigged.glb")

{"image": image, "model": model}[sys.argv[1]]()
print(mz.call("GET", "/v1/balance"))
