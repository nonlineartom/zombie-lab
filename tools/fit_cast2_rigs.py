"""Rigs for the second cast (28 Dec 2026): NAME_meshyrig.glb (or NAME_static.glb) -> NAME_rigged.glb. From the project root:

  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/fit_cast2_rigs.py

one_leg: Meshy strung a false leg from the stump to the good knee; its three lower bones and the thigh go into Hips.
armless: false forearms and hands owned part of the belly; the stumps keep their upper-arm bone only.
two_heads: the second head hung on a collar bone; it gets neck2 / Head2 of its own, and the spine goes back to the middle.
half_crawler: Meshy refused it; joints placed by hand from a measured picture, weights by distance.
The rest are Meshy's rigs unchanged."""
import bpy, os, shutil, sys
import numpy as np
from mathutils import Vector
sys.argv = sys.argv[:1]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); Z = os.path.join(ROOT, "assets", "zombies")
sys.path.insert(0, os.path.join(ROOT, "tools"))
src = open(os.path.join(ROOT, "tools", "fix_wild_rigs.py")).read(); ns = {"__file__": os.path.join(ROOT, "tools", "fix_wild_rigs.py"), "__name__": "lib"}
exec(compile(src[: src.index("def fix_legless")], "fix_wild_rigs", "exec"), ns)
reset, load, select, export = ns["reset"], ns["load"], ns["select"], ns["export"]
P = lambda n, k: os.path.join(Z, n, f"{n}_{k}.glb")
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x) - a) / (b - a), 0, 1))


def weights(mesh):
    names = [g.name for g in mesh.vertex_groups]; W = np.zeros((len(mesh.data.vertices), len(names)))
    for v in mesh.data.vertices:
        for g in v.groups: W[v.index, g.group] = g.weight
    return names, W / np.maximum(W.sum(1, keepdims=True), 1e-9)


def put(mesh, names, W):
    mesh.vertex_groups.clear(); W = np.where(W < np.sort(W, 1)[:, -min(4, W.shape[1])][:, None], 0, W); W /= W.sum(1, keepdims=True)
    for i, n in enumerate(names):
        g = mesh.vertex_groups.new(name=n)
        for v in np.nonzero(W[:, i] > 1e-4)[0]: g.add([int(v)], float(W[v, i]), "REPLACE")


def opened(n):
    reset(); arm, mesh = load(P(n, "meshyrig"))
    if arm.animation_data: arm.animation_data_clear()
    for p in arm.pose.bones: p.matrix_basis.identity()
    bpy.context.view_layer.update(); X = np.array([mesh.matrix_world @ v.co for v in mesh.data.vertices])
    J = {b.name: np.array(arm.matrix_world @ b.head_local) for b in arm.data.bones}
    return arm, mesh, X, J, *weights(mesh)


def drop(arm, bones):
    select(arm); bpy.ops.object.mode_set(mode="EDIT")
    for b in bones: arm.data.edit_bones.remove(arm.data.edit_bones[b])
    bpy.ops.object.mode_set(mode="OBJECT")


def one_leg():
    arm, mesh, X, J, N, W = opened("one_leg"); i = N.index
    bad = ["RightToeBase", "RightFoot", "RightLeg", "RightUpLeg"]; lost = W[:, [i(b) for b in bad]].sum(1)
    crotch = J["Hips"][2] - .10; onleg = (X[:, 0] > J["Hips"][0]) & (X[:, 2] < crotch)       # the good leg's own cloth
    knee = J["LeftLeg"][2]
    W[:, i("Hips")] += np.where(onleg, 0, lost); W[:, i("LeftUpLeg")] += np.where(onleg & (X[:, 2] > knee), lost, 0); W[:, i("LeftLeg")] += np.where(onleg & (X[:, 2] <= knee), lost, 0)
    stump = (X[:, 0] < J["Hips"][0] - .02) & (X[:, 2] < crotch)                              # and nothing of the stump follows it
    left = [i(b) for b in ("LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase")]; W[stump, i("Hips")] += W[np.ix_(stump, left)].sum(1); W[np.ix_(stump, left)] = 0
    keep = [k for k, n in enumerate(N) if n not in bad]; put(mesh, [N[k] for k in keep], W[:, keep]); drop(arm, bad); export(arm, mesh, P("one_leg", "rigged"))


def armless():
    arm, mesh, X, J, N, W = opened("armless"); i = N.index; bad = []
    for S, sg in (("Left", 1), ("Right", -1)):
        b = [S + "ForeArm", S + "Hand"]; bad += b; a = J[S + "Arm"]; own = b + [S + "Arm"]
        lost = W[:, [i(q) for q in own]].sum(1); out = ss(-.035, .02, sg * (X[:, 0] - a[0])) * (X[:, 2] > J[S + "ForeArm"][2] - .16)
        W[:, [i(q) for q in own]] = 0; W[:, i(S + "Arm")] = lost * out; rest = lost * (1 - out)
        z = X[:, 2]; sp = [(q, J[q][2]) for q in ("Hips", "Spine02", "Spine01", "Spine")]
        t = np.interp(z, [q[1] for q in sp], range(4)); lo = np.floor(t).astype(int).clip(0, 2); f = t - lo
        for k in range(3):
            m = lo == k; W[m, i(sp[k][0])] += (rest * (1 - f))[m]; W[m, i(sp[k + 1][0])] += (rest * f)[m]
    keep = [k for k, n in enumerate(N) if n not in bad]; put(mesh, [N[k] for k in keep], W[:, keep]); drop(arm, bad); export(arm, mesh, P("armless", "rigged"))


def two_heads():
    arm, mesh, X, J, N, W = opened("two_heads"); i = N.index; mid = X[:, 0].min() / 2 + X[:, 0].max() / 2
    hz, nz = J["Head"][2], J["neck"][2]; up = X[:, 2] > hz + .06; a, b = X[up & (X[:, 0] > mid)], X[up & (X[:, 0] <= mid)]
    c1, c2 = a[:, 0].mean(), b[:, 0].mean(); print("HEADS at", round(c1, 3), round(c2, 3), "middle", round(mid, 3), "neck", J["neck"], "head", J["Head"])
    N += ["neck2", "Head2"]; W = np.concatenate([W, np.zeros((len(W), 2))], 1); i = N.index
    z, s2 = X[:, 2], X[:, 0] < mid
    for side, nk, hd, cx in ((s2, "neck2", "Head2", c2), (~s2, "neck", "Head", c1)):  # rigid above the jaw, blended through the neck, both alike
        near = 1 - ss(.09, .13, np.abs(X[:, 0] - cx)); u = ss(nz - .02, nz + .05, z) * np.where(z > hz, 1, near) * side; h = ss(hz - .03, hz + .03, z)
        W *= (1 - u)[:, None]; W[:, i(hd)] += u * h; W[:, i(nk)] += u * (1 - h)
    select(arm); bpy.ops.object.mode_set(mode="EDIT"); E = arm.data.edit_bones; M = arm.matrix_world.inverted()
    def at(b, head, tail): E[b].head, E[b].tail = M @ Vector(head), M @ Vector(tail)
    for n in ("neck2", "Head2"): E.new(n)
    y = lambda n: J[n][1]
    for x, nk, hd in ((c1, "neck", "Head"), (c2, "neck2", "Head2")):
        for q in (E[nk], E[hd]): q.use_connect = False
        at(nk, (x, y("neck"), nz), (x, y("Head"), hz)); at(hd, (x, y("Head"), hz), (x, y("head_end"), J["head_end"][2]))
    for n, up_ in (("Spine02", "Spine01"), ("Spine01", "Spine"), ("Spine", None)):
        E[n].use_connect = False; t = J[up_] if up_ else np.array([mid, y("neck"), nz]); at(n, (mid, y(n), J[n][2]), (mid, t[1], t[2]))
    for S in ("Left", "Right"): E[S + "Shoulder"].use_connect = False; at(S + "Shoulder", (mid + (.05 if S == "Left" else -.05), y(S + "Shoulder"), J[S + "Shoulder"][2]), J[S + "Arm"])
    for n in ("head_end", "headfront"):
        E[n].use_connect = False; d = Vector((c1 - J["Head"][0], 0, 0)); h, t = arm.matrix_world @ E[n].head, arm.matrix_world @ E[n].tail; at(n, h + d, t + d)
    E["neck2"].parent, E["Head2"].parent = E["Spine"], E["neck2"]
    bpy.ops.object.mode_set(mode="OBJECT"); put(mesh, N, W); export(arm, mesh, P("two_heads", "rigged"))


def half_crawler(h=.90):
    reset(); bpy.ops.import_scene.gltf(filepath=P("half_crawler", "static")); mesh = next(o for o in bpy.data.objects if o.type == "MESH")
    mw = mesh.matrix_world.copy(); mesh.parent = None; mesh.matrix_world = mw; select(mesh); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    X = np.array([v.co for v in mesh.data.vertices]); s = h / np.ptp(X[:, 2]); X[:, 2] -= X[:, 2].min(); X *= s
    top = X[X[:, 2] > h - .12]; X[:, 0] -= (top[:, 0].min() + top[:, 0].max()) / 2
    for v, x in zip(mesh.data.vertices, X): v.co = x
    ym = lambda x: float(np.mean([X[np.abs(X[:, 0] - x) < .02][:, 1].min(), X[np.abs(X[:, 0] - x) < .02][:, 1].max()])); zm = lambda x: float(np.mean([X[np.abs(X[:, 0] - x) < .02][:, 2].min(), X[np.abs(X[:, 0] - x) < .02][:, 2].max()]))
    J = dict(Hips=(0, .01, .16), Spine02=(0, .02, .25), Spine01=(0, .02, .35), Spine=(0, .02, .45), neck=(0, .025, .60), Head=(0, .005, .675), head_end=(0, .0, .90), headfront=(0, -.12, .675),
             LeftShoulder=(.04, .02, .54), RightShoulder=(-.04, .02, .54), RightArm=(-.19, ym(-.24), .55), RightForeArm=(-.47, ym(-.47), zm(-.47)), RightHand=(-.715, ym(-.70), zm(-.70)))
    print("ARM", J["RightArm"], J["RightForeArm"], J["RightHand"])
    T = dict(Hips="Spine02", Spine02="Spine01", Spine01="Spine", Spine="neck", neck="Head", Head="head_end", LeftShoulder=(.20, .02, .53), RightShoulder="RightArm", RightArm="RightForeArm", RightForeArm="RightHand", RightHand=(-.90, ym(-.86), .51), head_end=(0, 0, .95), headfront=(0, -.17, .675))
    PA = dict(Spine02="Hips", Spine01="Spine02", Spine="Spine01", neck="Spine", Head="neck", head_end="Head", headfront="Head", LeftShoulder="Spine", RightShoulder="Spine", RightArm="RightShoulder", RightForeArm="RightArm", RightHand="RightForeArm")
    arm = bpy.data.objects.new("Armature", bpy.data.armatures.new("Armature")); bpy.context.scene.collection.objects.link(arm); select(arm); bpy.ops.object.mode_set(mode="EDIT"); E = arm.data.edit_bones
    for n in J: b = E.new(n); b.head = J[n]; b.tail = J[T[n]] if isinstance(T[n], str) else T[n]
    for n, p in PA.items(): E[n].parent = E[p]
    bpy.ops.object.mode_set(mode="OBJECT")
    x, z = X[:, 0], X[:, 2]; N = [n for n in J if n not in ("head_end", "headfront")]; i = N.index; W = np.zeros((len(X), len(N)))
    armw = (1 - ss(-.215, -.165, x)) * np.maximum(ss(.44, .48, z), x < -.26); e = 1 - ss(-.50, -.44, x); hnd = 1 - ss(-.735, -.695, x)
    W[:, i("RightHand")] = hnd; W[:, i("RightForeArm")] = e * (1 - hnd); W[:, i("RightArm")] = armw * (1 - e)
    y = X[:, 1]; jaw = .655 + .25 * np.clip(.0 + y, -.2, .05) * -.12                              # chin line
    collar = (np.abs(x) > .085) | (y > .085); hd = ss(.635, .675, z) * ~((z < .70) & collar & (z < .66)); nk = ss(.575, .62, z) * (1 - hd) * ~collar
    tr = (1 - armw); W[:, i("Head")] = tr * hd; W[:, i("neck")] = tr * nk; rest = tr * (1 - hd - nk).clip(0)
    sh = ss(.10, .17, np.abs(x)) * ss(.42, .50, z) * .7; W[:, i("LeftShoulder")] = rest * sh * (x > 0); W[:, i("RightShoulder")] = rest * sh * (x <= 0); rest = rest * (1 - sh)
    sp = ("Hips", "Spine02", "Spine01", "Spine"); t = np.interp(z, [J[q][2] for q in sp], range(4))
    for k, q in enumerate(sp): W[:, i(q)] += rest * (1 - np.abs(t - k)).clip(0)
    put(mesh, N, W); mesh.parent = arm; mesh.modifiers.new("Armature", "ARMATURE").object = arm; export(arm, mesh, P("half_crawler", "rigged"))


for f in (one_leg, armless, two_heads, half_crawler): f()
for n in ("riot_officer", "bride", "chef", "old_woman", "runner", "knuckle_brute", "tiny_husk", "stilt_legs", "ball", "scythe_arm", "big_head"): shutil.copyfile(P(n, "meshyrig"), P(n, "rigged"))
print("DONE")
