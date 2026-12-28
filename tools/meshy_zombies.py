#!/usr/bin/env python3
"""Generate textured, rigged zombie characters with the Meshy API.

Per zombie: text-to-3d preview (T-pose) -> refine (PBR textures) -> auto-rig.
Downloads into assets/zombies/<name>/. Resumable: task ids are kept in
assets/zombies/state.json, so re-running continues where it stopped.

Key: MESHY_API_KEY in the environment or in .env at the project root.

  python3 tools/meshy_zombies.py balance
  python3 tools/meshy_zombies.py run [name ...]
"""
import json, os, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "zombies"
STATE = OUT / "state.json"
API = "https://api.meshy.ai/openapi"

STYLE = ("full body humanoid zombie character, standing upright in a neutral T-pose, "
         "arms straight out, legs slightly apart, both hands and both feet intact, "
         "realistic proportions, game-ready, detailed decayed skin, ")
ZOMBIES = {
    "office_worker": "gaunt male office worker, torn white shirt and loosened tie, ripped grey trousers, one shoe missing, grey-green skin, sunken eyes",
    "nurse": "female nurse, stained pale blue scrubs, matted dark hair tied back, pallid skin, bloodied forearms, flat shoes",
    "builder": "heavy-set male construction worker, ripped hi-vis vest over a dirty t-shirt, work trousers, steel-toe boots, bloated grey skin, bald head",
    "hoodie_teen": "lean young adult, shredded dark hoodie with the hood down, ripped jeans, trainers, pale bluish skin, exposed jaw",
    "farmer": "elderly male farmer, tattered checked flannel shirt, braces and muddy corduroy trousers, wellington boots, withered leathery skin, wispy white hair",
}
WILD_STYLE = ("full body zombie character, standing upright facing forward in a T-pose, "
              "game-ready, detailed decayed skin, ")
# Wildcards: non-standard bodies. Full prompt = WILD_STYLE + text, symmetry off.
WILD = {
    "one_arm": "adult male in a torn vest and combat trousers, his LEFT ARM IS COMPLETELY MISSING, severed at the shoulder leaving only a short ragged stump, right arm intact held straight out to the side, both legs intact, asymmetric body",
    "legless": "legless torso only, both legs completely missing, severed at the hips with a ragged torn waist and trailing tatters, no legs no feet, muscular arms held straight out to the sides, torn tank top, body ends at the pelvis",
    "bloated_giant": "enormously obese bloated giant, huge distended sagging belly, very thick short legs, small head sunk into a fat neck, thick arms held straight out, stretched split skin, torn dungarees",
    "lanky_stalker": "extremely tall emaciated skeletal figure, unnaturally elongated thin arms and legs, arms twice normal length held straight out to the sides, tiny narrow torso with visible ribs, long neck, ragged loincloth of torn hospital gown",
    "mutant_arm": "short hunched stocky mutant with a severe spinal hump, one gigantic swollen overgrown right arm three times thicker and longer than the withered tiny left arm, both arms held out to the sides, short bowed legs, asymmetric body, torn prison jumpsuit",
}
HEIGHTS = {"one_arm": 1.78, "legless": 0.95, "bloated_giant": 2.05, "lanky_stalker": 2.20, "mutant_arm": 1.45,
           "office_worker": 1.80, "nurse": 1.68, "builder": 1.85, "hoodie_teen": 1.75, "farmer": 1.72}


def key():
    k = os.environ.get("MESHY_API_KEY")
    env = ROOT / ".env"
    if not k and env.exists():
        for line in env.read_text().splitlines():
            if line.strip().startswith("MESHY_API_KEY="):
                k = line.split("=", 1)[1].strip().strip("'\"")
    if not k:
        sys.exit("MESHY_API_KEY missing: set it in the environment or in .env")
    return k


def call(method, path, body=None):
    req = urllib.request.Request(
        API + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": "Bearer " + key(), "Content-Type": "application/json"})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")
            if e.code in (429, 500, 502, 503, 504) and attempt < 5:
                time.sleep(10 * (attempt + 1))
                continue
            raise RuntimeError(f"{method} {path} -> {e.code}: {msg}")
        except (urllib.error.URLError, TimeoutError):
            if attempt == 5:
                raise
            time.sleep(10)


def load_state():
    return json.loads(STATE.read_text()) if STATE.exists() else {}


def save_state(state):
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2))
    tmp.replace(STATE)


def wait(path, name, stage):
    last = None
    while True:
        t = call("GET", path)
        status, prog = t.get("status"), t.get("progress")
        if (status, prog) != last:
            print(f"[{name}] {stage}: {status} {prog}%", flush=True)
            last = (status, prog)
        if status == "SUCCEEDED":
            return t
        if status in ("FAILED", "CANCELED", "EXPIRED"):
            raise RuntimeError(f"{name} {stage} {status}: {t.get('task_error')}")
        time.sleep(8)


def download(url, dest):
    if not url or dest.exists():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    urllib.request.urlretrieve(url, tmp)
    tmp.replace(dest)
    print(f"  saved {dest.relative_to(ROOT)} ({dest.stat().st_size // 1024} KiB)", flush=True)


def build(name, state, lock_save):
    s = state.setdefault(name, {})
    d = OUT / name
    if "preview" not in s:
        s["preview"] = call("POST", "/v2/text-to-3d", {
            "mode": "preview", "ai_model": "latest",
            "prompt": WILD_STYLE + WILD[name] if name in WILD else STYLE + ZOMBIES[name],
            "pose_mode": "t-pose", "topology": "triangle", "target_polycount": 30000,
            "should_remesh": True, "symmetry_mode": "off" if name in WILD else "auto"})["result"]
        lock_save()
    wait(f"/v2/text-to-3d/{s['preview']}", name, "preview")
    if "refine" not in s:
        s["refine"] = call("POST", "/v2/text-to-3d", {
            "mode": "refine", "preview_task_id": s["preview"], "enable_pbr": True})["result"]
        lock_save()
    r = wait(f"/v2/text-to-3d/{s['refine']}", name, "texture")
    download(r["model_urls"].get("glb"), d / f"{name}_static.glb")
    download(r.get("thumbnail_url"), d / f"{name}_thumb.png")
    if "rig" not in s:
        s["rig"] = call("POST", "/v1/rigging", {
            "input_task_id": s["refine"], "height_meters": HEIGHTS[name]})["result"]
        lock_save()
    g = wait(f"/v1/rigging/{s['rig']}", name, "rig")["result"]
    download(g.get("rigged_character_glb_url"), d / f"{name}_rigged.glb")
    download(g.get("rigged_character_fbx_url"), d / f"{name}_rigged.fbx")
    s["done"] = True
    lock_save()
    return name


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "run"
    if cmd == "balance":
        print(call("GET", "/v1/balance"))
        return
    names = sys.argv[2:] or list(ZOMBIES)
    if names == ["wild"]:
        names = list(WILD)
    state = load_state()
    import threading
    lock = threading.Lock()

    def lock_save():
        with lock:
            save_state(state)

    failed = []
    with ThreadPoolExecutor(len(names)) as ex:
        futs = {n: ex.submit(build, n, state, lock_save) for n in names}
        for n, f in futs.items():
            try:
                f.result()
                print(f"[{n}] DONE", flush=True)
            except Exception as e:
                failed.append(n)
                print(f"[{n}] FAILED: {e}", flush=True)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
