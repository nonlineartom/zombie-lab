"""The master lab's cast list: python tools/cast_cards.py PORTRAIT_DIR -> web/public/cast/*.webp and cast.json (size and make-up, from the measured bodies)."""
import json, sys
from pathlib import Path
from PIL import Image
R = Path(__file__).resolve().parent.parent; O = R / "web/public/cast"; O.mkdir(exist_ok=True)
SECOND = "riot_officer bride chef old_woman runner knuckle_brute tiny_husk stilt_legs ball armless one_leg half_crawler scythe_arm big_head two_heads".split()
FIRST = "office_worker nurse builder hoodie_teen farmer hoodie_premium one_arm legless mutant_arm lanky_stalker bloated_giant".split()
TALL = dict(office_worker=1.80, nurse=1.68, builder=1.85, hoodie_teen=1.75, farmer=1.72, hoodie_premium=1.75, one_arm=1.78, legless=.95, mutant_arm=1.45, lanky_stalker=2.20, bloated_giant=2.05,
            riot_officer=1.88, bride=1.66, chef=1.76, old_woman=1.50, runner=1.92, knuckle_brute=1.90, tiny_husk=1.05, stilt_legs=2.50, ball=1.35, armless=1.80, one_leg=1.74, half_crawler=.90, scythe_arm=1.84, big_head=1.45, two_heads=1.86)
cast = []
for n in SECOND + FIRST:
    b = json.loads((R / f"model/bodies/{n}.json").read_text()); Image.open(f"{sys.argv[1]}/{n}.png").resize((240, 240), 1).save(O / f"{n}.webp", quality=82)
    cast.append(dict(id=n, kg=round(b["mass_kg"]), m=TALL[n], motors=b["motors"], terrain=n in SECOND, crawls=n in ("legless", "one_leg", "half_crawler")))
(O / "cast.json").write_text(json.dumps(cast, indent=1)); print(len(cast), "cards", sum(p.stat().st_size for p in O.iterdir()) // 1024, "KB")
