"""Parity driver: loads engine_sdk/build/libzlab_brains.dylib via ctypes and checks
EVERY runnable brain in engine_export/brains/*.json against its exported parity_vectors (< 1e-5)."""
import ctypes, json, math, sys
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv) > 1 else "../engine_export")
brains_dir = root / "brains"
lib = ctypes.CDLL("./build/libzlab_brains.dylib")

class ZBrainEntry(ctypes.Structure):
    _fields_ = [("name", ctypes.c_char * 32), ("off", ctypes.c_uint32), ("n", ctypes.c_uint32),
                ("flags", ctypes.c_uint32), ("ptr", ctypes.POINTER(ctypes.c_float))]

class ZBrains(ctypes.Structure):
    _fields_ = [("n_entries", ctypes.c_uint32), ("total_floats", ctypes.c_uint32),
                ("entries", ZBrainEntry * 48), ("buf", ctypes.c_void_p), ("owns", ctypes.c_int),
                ("data", ctypes.POINTER(ctypes.c_float))] + [(k, ctypes.POINTER(ctypes.c_float)) for k in [
                    "swarm_pack","swarm_waves","fever_gate","wild_experts","wild_variants","wild_variant_meta",
                    "hunt_net","rally","pack_pulse","stride_gate","surge_gate","approach_net","search_net",
                    "escape_net","traffic_net","window_net","window_net_v2","formation_net","ambush_weights",
                    "neck_attention","attack_net","attack_hold","attack_bite","strike_net","lunge_weights",
                    "style_weights","crowd_attention","recall_net","renewal_net"]]

lib.zlab_brains_load_file.argtypes = [ctypes.POINTER(ZBrains), ctypes.c_char_p]
lib.zlab_brains_load_file.restype = ctypes.c_int
lib.zlab_brains_free.argtypes = [ctypes.POINTER(ZBrains)]
lib.zlab_brains_find.argtypes = [ctypes.POINTER(ZBrains), ctypes.c_char_p, ctypes.POINTER(ctypes.c_uint32)]
lib.zlab_brains_find.restype = ctypes.POINTER(ctypes.c_float)

fa = lambda vals: (ctypes.c_float * len(vals))(*vals)
fbuf = lambda n: (ctypes.c_float * n)()
def max_abs(a, b):
    assert len(a) == len(b), f"len {len(a)} != {len(b)}"
    return max((abs(float(x) - float(y)) for x, y in zip(a, b)), default=0.0)

zb = ZBrains()
assert lib.zlab_brains_load_file(ctypes.byref(zb), str(brains_dir / "brains.zbrn").encode()) == 0
ptr = lambda name: lib.zlab_brains_find(ctypes.byref(zb), name.encode(), None)

def load_v(name): return json.loads((brains_dir / f"{name}.json").read_text())["parity_vectors"]

results = []
def report(name, err, tol=1e-5):
    ok = err < tol
    results.append((name, err, ok))
    print("%-22s max_err=%.2e  %s" % (name, err, "OK" if ok else "FAIL"))

# SwarmNets
for nm in ["swarm_pack", "swarm_waves", "fever_gate"]:
    w = ptr(nm); e = 0.0
    for v in load_v(nm):
        o = fbuf(5); lib.zlab_swarm_run(w, fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
    report(nm, e)

for nm, stride in [("wild_crowd_experts", 189), ("wild_crowd_variants", 189)]:
    w = ptr(nm); e = 0.0
    for v in load_v(nm):
        wp = ctypes.cast(ctypes.addressof(w.contents) + v["expert"] * stride * 4, ctypes.POINTER(ctypes.c_float))
        o = fbuf(5); lib.zlab_swarm_run(wp, fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
    report(nm, e)

# HuntNet (zero memory per vector)
w = ptr("hunt_net"); e = 0.0
for v in load_v("hunt_net"):
    mem = fbuf(16); o = fbuf(3); lib.zlab_hunt_run(w, mem, fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
report("hunt_net", e)

# Linear heads
for nm, fn, od in [("rally", "zlab_rally_run", 2), ("pack_pulse", "zlab_pack_pulse_run", 5),
                   ("stride_gate", "zlab_stride_run", 2), ("surge_gate", "zlab_surge_run", 2),
                   ("ambush_weights", "zlab_ambush_run", 3)]:
    w = ptr(nm); e = 0.0
    for v in load_v(nm):
        o = fbuf(od); getattr(lib, fn)(w, fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
    report(nm, e)

lib.zlab_neck_run.restype = ctypes.c_float
w = ptr("neck_attention"); e = 0.0
for v in load_v("neck_attention"):
    e = max(e, abs(lib.zlab_neck_run(w, fa(v["input"])) - v["output"][0]))
report("neck_attention", e)

# MLPs
w = ptr("approach_net"); e = 0.0
for v in load_v("approach_net"):
    o = fbuf(5); lib.zlab_approach_run(w, fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
report("approach_net", e)

w = ptr("search_net"); e = 0.0
for v in load_v("search_net"):
    al, ac = ctypes.c_float(), ctypes.c_float()
    lib.zlab_search_run(w, fa(v["input"]), ctypes.byref(al), ctypes.byref(ac))
    e = max(e, abs(al.value - v["output"]["along"]), abs(ac.value - v["output"].get("across", v["output"].get("side", 0.0))))
report("search_net", e)

lib.zlab_escape_bearing.restype = ctypes.c_float
w = ptr("escape_net"); e = 0.0
for v in load_v("escape_net"):
    got = lib.zlab_escape_bearing(w, fa(v["input"]), ctypes.c_float(v["dist"]))
    e = max(e, abs(got - v["output"]))
report("escape_net", e)

w = ptr("traffic_net"); e = 0.0
for v in load_v("traffic_net"):
    o = fbuf(35); lib.zlab_traffic_run(w, fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
report("traffic_net", e)

wd = json.loads((brains_dir / "window_net.json").read_text())
roster = wd["policy"]["model"]["roster"]
w = ptr("window_net"); e = 0.0
for v in wd["parity_vectors"]:
    o = fbuf(21); lib.zlab_window_run(w, roster.index(v["body"]), fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
report("window_net", e)

w2_path = brains_dir / "window_net_v2.json"
if w2_path.exists():
    w2 = ptr("window_net_v2"); e = 0.0
    for v in json.loads(w2_path.read_text())["parity_vectors"]:
        o = fbuf(21); lib.zlab_window_v2_run(w2, fa(v["input"]), fa(v["morph"]), o); e = max(e, max_abs(o, v["output"]))
    report("window_net_v2", e)

w = ptr("formation_net"); e = 0.0
for v in load_v("formation_net"):
    o = fbuf(384); lib.zlab_formation_run(w, fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
report("formation_net", e)

# Contact nets (AttackNet keeps state across vectors sequentially just like export-brains.mjs!)
for nm in ["attack_net", "attack_hold", "attack_bite"]:
    w = ptr(nm); e = 0.0
    mems = [fbuf(8), fbuf(8)]
    pgs = [ctypes.c_float(float("nan")), ctypes.c_float(float("nan"))]
    for v in load_v(nm):
        hd = v["hand"]; o = fbuf(9)
        lib.zlab_attack_run(w, mems[hd], ctypes.byref(pgs[hd]), v["role"], fa(v["base"]),
                            ctypes.c_float(0.4), ctypes.c_float(0.1), ctypes.c_float(1.1),
                            ctypes.c_float(0.05), 0, ctypes.c_float(0.5), o)
        e = max(e, max_abs(o, v["output"]))
    report(nm, e)

w = ptr("strike_net"); e = 0.0
for v in load_v("strike_net"):
    o = fbuf(32); lib.zlab_strike_run(w, fa(v["input"]), o); e = max(e, max_abs(o, v["output"]))
report("strike_net", e)

# research/crowd-attention brains
w = ptr("crowd_attention"); e = 0.0
for v in load_v("crowd_attention"):
    h = fbuf(12); st = fbuf(5); o = fbuf(10)
    lib.zlab_attention_step(w, h, fa(v["sensor"]), fa(v["context12"]), st, o)
    e = max(e, max_abs(h, v["hidden_after"]), max_abs(st, v["state5"]), max_abs(o, v["output10"]))
report("crowd_attention", e)

w = ptr("recall_net"); e = 0.0
for v in load_v("recall_net"):
    emb = fbuf(12); val = fbuf(3); gate = fbuf(2)
    lib.zlab_recall_run(w, fa(v["pair8"]), fa(v["context4"][1:]), emb, val, gate)
    e = max(e, max_abs(emb, v["emb12"]), max_abs(val, v["value3"]), max_abs(gate, v["gate2"]))
report("recall_net", e)

w = ptr("renewal_net"); e = 0.0
for v in load_v("renewal_net"):
    emb = fbuf(10); ren = fbuf(1); val = fbuf(3)
    lib.zlab_renewal_run(w, fa(v["pair6"]), fa(v["context5"]), emb, ren, val)
    e = max(e, max_abs(emb, v["emb10"]), max_abs(ren, v["renewal1"]), max_abs(val, v["value3"]))
report("renewal_net", e)

lib.zlab_brains_free(ctypes.byref(zb))
fails = sum(1 for _, _, ok in results if not ok)
print(f"BRAINS PARITY SUMMARY: {len(results) - fails}/{len(results)} OK, max_err={max(x[1] for x in results):.2e}")
sys.exit(0 if fails == 0 else 1)
