#!/usr/bin/env python3
"""Second cast, 28 Dec 2026: 5 people and 10 wild cards. Concept picture -> image-to-3D (textured) -> auto-rig.

  MESHY_API_KEY=... python3 tools/meshy_cast2.py image|model|rig [name ...]

Look at the pictures (assets/zombies/_cast2/NAME_concept.png) before running model. `image NAME --again` draws a new one.
Resumable: task ids in assets/zombies/_cast2/state.json. Rig failures are expected for bodies with missing limbs; see fit_cast2_rigs.py.
"""
import base64, json, sys, threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import meshy_zombies as mz

OUT = mz.OUT / "_cast2"; OUT.mkdir(parents=True, exist_ok=True)
ST = OUT / "state.json"; st = json.loads(ST.read_text()) if ST.exists() else {}
lock = threading.Lock()
def save():
    with lock:
        t = ST.with_suffix(".tmp"); t.write_text(json.dumps(st, indent=1)); t.replace(ST)

BASE = ("Full body character concept art for a 3D model, single adult figure, exact front view, whole body visible from head to toe with margin, "
        "plain light grey studio background, flat even lighting, no cast shadows, no text. Photorealistic decayed film zombie. ")
FACE = (" Bare face with no hair over the eyes and no eyewear. The eyes are wide open, level, looking straight ahead: large clearly defined round eyeballs, "
        "cloudy pale irises with small dark pupils, crisp eyelids. Sharp focus, highly detailed face, realistic film creature design.")
T = "Strict T-pose, both arms straight out horizontally to the sides with open hands, legs slightly apart with a clear gap between them. "
C = {
 # five people
 "riot_officer": (1.88, T + "Broad powerful male riot police officer, no helmet, shaved head, scuffed black body armour vest, shoulder and knee pads, torn dark navy uniform, heavy boots, grey veined skin, torn cheek."),
 "bride": (1.66, T + "Slender female zombie bride, filthy ivory lace wedding dress torn off at mid thigh so both whole legs are visible and separate, laddered stockings, one flat white shoe and one bare foot, dark hair pinned back off the face, dried blood down the bodice."),
 "chef": (1.76, T + "Portly middle-aged male chef, stained double-breasted white chef jacket straining over a round belly, checked trousers, kitchen clogs, thick moustache, burnt forearms, waxy yellow-grey skin, no hat."),
 "old_woman": (1.50, T + "Tiny frail very elderly woman, thin sagging papery skin, bony limbs, faded floral nightdress ending above the knee so both legs are visible and separate, one slipper, sparse white hair combed back, hollow cheeks."),
 "runner": (1.92, T + "Tall lean male marathon runner, long muscular legs, torn running vest with no text, short running shorts, running shoes, wasted sinewy body, skinned knees, short cropped hair, blue-grey skin."),
 # ten wild cards
 "knuckle_brute": (1.90, T + "Colossal gorilla-proportioned mutant man, gigantically wide shoulders and chest, enormous thick arms each far longer than his legs, huge fists open flat, very short thick bowed legs, small head set low and forward, ripped trousers, split scarred skin."),
 "tiny_husk": (1.05, T + "Shrivelled ancient mummified adult man the size of a small ape, desiccated leathery brown skin shrunk over the bones, oversized bony hands and feet, bald wrinkled skull, remnants of burial linen round waist and chest."),
 "stilt_legs": (2.50, T + "Freakishly elongated figure whose legs make up two thirds of the total height, immensely long thin stilt-like legs with knobbly knees, very small short torso, short thin arms, small gaunt head, torn cropped funeral suit jacket and ragged trousers."),
 "ball": (1.35, T + "Extremely short and wide spherical zombie man, body swollen with gas into an almost perfect sphere, nearly as wide as he is tall, short stubby arms sticking straight out, short stubby legs, small round head with no neck, stretched translucent veined skin, burst waistcoat and shorts."),
 "armless": (1.80, "Standing upright, legs slightly apart with a clear gap between them. Male zombie who has NO ARMS AT ALL: both arms are missing, torn off right at the shoulders, only two short ragged shoulder stumps, nothing below the shoulders on either side. Torn bloodied hospital scrubs trousers, bare scarred chest, bare feet, long gaunt face."),
 "one_leg": (1.74, "Both arms straight out horizontally in a T-pose with open hands. Female zombie soldier with ONLY ONE LEG: her left leg is completely missing, severed at the top of the hip with a short ragged stump and torn trouser cloth, empty space where that leg should be. Her other leg is whole, straight and vertical, in combat trousers and a boot. Torn olive vest, hair tied tightly back, sinewy arms."),
 "half_crawler": (0.90, "Severed upper body only, floating upright: a male zombie torso cut off at the waist with NO LEGS, a ragged torn waist, AND ONLY ONE ARM. One whole muscular arm is held straight out horizontally to the side with an open hand. The other arm is completely missing, a short ragged shoulder stump. Torn mechanic's overall top, bald."),
 "scythe_arm": (1.84, T + "Wiry male mutant. One arm is a normal thin arm with an open hand. On the other arm the forearm has grown into one very long curved blade of bare sharpened bone, twice as long as a normal forearm, held straight out horizontally in line with the arm, no hand on that side. Tattered butcher's apron cut short above the knees, trousers, boots."),
 "big_head": (1.45, T + "Small thin-limbed zombie man with a monstrously swollen gigantic bald head, the head as wide as his shoulders and one third of his total height, bulging veined cranium, thin neck, narrow frail body, short torn laboratory gown ending above the knees, bare feet."),
 "two_heads": (1.86, T + "Broad male zombie with TWO HEADS side by side on one wide pair of shoulders, each head on its own neck with a clear gap between the heads, both faces looking straight ahead at the viewer, one head older and bald, one younger with short hair, torn circus strongman leotard, thick arms, two legs, boots."),
}
MODELS = ["nano-banana-pro", "nano-banana-3", "nano-banana"]

def image(n):
    s = st.setdefault(n, {})
    if "img" not in s:
        for m in MODELS:
            try:
                body = {"ai_model": m, "prompt": BASE + C[n][1] + FACE}
                if C[n][1].startswith(T): body["pose_mode"] = "t-pose"
                s["img"] = mz.call("POST", "/v1/text-to-image", body)["result"]; s["img_model"] = m; save(); break
            except RuntimeError as e: err = e
        else: raise err
    r = mz.wait(f"/v1/text-to-image/{s['img']}", n, "concept")
    s["img_credits"] = r.get("consumed_credits"); save()
    mz.download(r["image_urls"][0], OUT / f"{n}_concept.png")

CODEX = ("knuckle_brute", "bride", "big_head", "two_heads")  # drawn by tools/codex_concept.sh

def model(n):
    s = st.setdefault(n, {})
    if "m3d" not in s:
        pic = OUT / f"{n}_concept.png"
        src = ({"image_url": "data:image/png;base64," + base64.b64encode(pic.read_bytes()).decode()} if n in CODEX else {"input_task_id": s["img"]})
        s["m3d"] = mz.call("POST", "/v1/image-to-3d", {
            **src, "ai_model": "latest", "should_remesh": True, "topology": "triangle", "target_polycount": 40000,
            "symmetry_mode": "off" if n in ("armless", "one_leg", "half_crawler", "scythe_arm", "two_heads") else "auto",
            "should_texture": True, "enable_pbr": True, "target_formats": ["glb"]})["result"]; save()
    r = mz.wait(f"/v1/image-to-3d/{s['m3d']}", n, "3d")
    s["m3d_credits"] = r.get("consumed_credits"); save()
    mz.download(r["model_urls"]["glb"], mz.OUT / n / f"{n}_static.glb")
    mz.download(r.get("thumbnail_url"), mz.OUT / n / f"{n}_thumb.png")

def rig(n):
    s = st[n]
    if "rig" not in s:
        s["rig"] = mz.call("POST", "/v1/rigging", {"input_task_id": s["m3d"], "height_meters": C[n][0]})["result"]; save()
    g = mz.wait(f"/v1/rigging/{s['rig']}", n, "rig")["result"]
    mz.download(g["rigged_character_glb_url"], mz.OUT / n / f"{n}_meshyrig.glb")

if __name__ == "__main__":
    a = [x for x in sys.argv[2:] if x != "--again"]; names = a or list(C); bad = 0
    if "--again" in sys.argv:
        assert a, "name the ones to redraw"
        for n in a:
            s = st.setdefault(n, {}); s.setdefault("old", []).append({k: s.pop(k) for k in ("img", "m3d", "rig") if k in s})
            p = OUT / f"{n}_concept.png"
            if p.exists(): p.rename(OUT / f"{n}_concept_old{len(s['old'])}.png")
        save()
    with ThreadPoolExecutor(5) as ex:
        for n, f in {n: ex.submit({"image": image, "model": model, "rig": rig}[sys.argv[1]], n) for n in names}.items():
            try: f.result(); print(f"[{n}] OK", flush=True)
            except Exception as e: bad += 1; print(f"[{n}] FAILED {str(e)[:300]}", flush=True)
    print(mz.call("GET", "/v1/balance")); sys.exit(bool(bad))
