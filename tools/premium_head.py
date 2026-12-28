"""Premium head pass for the image-based hoodie zombie (Test C). Source GLB is never modified.
  blender -b -P tools/premium_head.py -- geo|bake|hair|lite
geo : cut eye openings, build lids, fit separate eyeballs
bake: give the head its own 4K texture set with added skin / wound detail
hair: grow fine strands over the sculpted hair, export GLB + .blend
lite: browser version on the same skeleton, detail baked from the hero mesh -> assets/zombies/hoodie_premium/
Working units inside this file are millimetres, character faces -Y, left = +X, up = +Z."""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Q = os.path.join(ROOT, "assets", "zombies", "_quality_test")
SRC = os.path.join(Q, "C_image4k_rigged.glb")
WORK = os.path.join(Q, "D_premium_work")
os.makedirs(WORK, exist_ok=True)
STAGE = sys.argv[sys.argv.index("--") + 1]
rng = np.random.default_rng(7)

R_EYE = 13.5
EYES = {  # centre, and lid line traced from the painted texture (20 px = 1 mm, 500,500 = image centre)
    "Right": dict(c=Vector((-32.8, -76.5, 1604.6)), ox=-33.0, inner=1, px=[
        (222, 492), (300, 412), (400, 383), (490, 376), (600, 396), (700, 442), (785, 497), (850, 533),
        (780, 566), (700, 606), (600, 641), (500, 655), (400, 641), (300, 588)]),
    "Left": dict(c=Vector((31.0, -76.2, 1604.6)), ox=30.0, inner=-1, px=[
        (172, 514), (220, 470), (300, 424), (400, 394), (530, 378), (640, 396), (715, 444), (775, 507),
        (720, 572), (640, 625), (530, 651), (400, 626), (300, 586), (220, 548)]),
}


def spline(px, ox, n=80):
    P = np.array([(ox + (x - 500) * .05, 1605 - (y - 500) * .05) for x, y in px]); k = len(P); out = []
    for i in range(k):
        a, b, c, d = P[i - 1], P[i], P[(i + 1) % k], P[(i + 2) % k]
        for t in np.arange(n) / n:
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


def inside(p, C):
    x, z = p; a = C; b = np.roll(C, -1, 0)
    hit = ((a[:, 1] > z) != (b[:, 1] > z)) & (x < (b[:, 0] - a[:, 0]) * (z - a[:, 1]) / (b[:, 1] - a[:, 1] + 1e-12) + a[:, 0])
    return hit.sum() % 2 == 1


def near(p, C):
    d = np.hypot(C[:, 0] - p[0], C[:, 1] - p[1]); i = int(d.argmin()); return d[i], i


def smooth(a, b, x):
    t = max(0., min(1., (x - a) / (b - a))); return t * t * (3 - 2 * t)


def body():
    return max((o for o in bpy.data.objects if o.type == "MESH" and o.find_armature()), key=lambda o: len(o.data.vertices))


def mat(name, color, rough, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough
    for k, v in kw.items(): b.inputs[k.replace("_", " ")].default_value = v
    return m


def to_head(o, arm):
    """Rigid child of the Head joint, keeping its world placement."""
    mw = o.matrix_world.copy(); o.parent = arm; o.parent_type = "BONE"; o.parent_bone = "Head"
    bpy.context.view_layer.update(); o.matrix_world = mw; bpy.context.view_layer.update()


def obj(name, verts, faces, mats=(), mi=None, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces)
    for m in mats: me.materials.append(m)
    if mi is not None: me.polygons.foreach_set("material_index", mi)
    if uv is not None:
        l = me.uv_layers.new(name="UVMap")
        idx = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", idx); l.data.foreach_set("uv", np.asarray(uv)[idx].ravel())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


# ---------- eyeball ----------
def eye_texture(name, seed, S=2048):
    """Azimuthal map, front pole at the centre. Radius on the map = angle from the front / pi."""
    r = np.random.default_rng(seed)
    v, u = np.mgrid[0:S, 0:S]; x = (u + .5) / S - .5; y = (v + .5) / S - .5
    mm = np.hypot(x, y) * 2 * math.pi * R_EYE; ang = np.arctan2(y, x)

    def noise(cells):
        g = r.random((cells + 1, cells + 1)); f = np.arange(S) / S * cells; i = f.astype(int); t = f - i; t = t * t * (3 - 2 * t)
        A = g[i][:, i] * (1 - t) + g[i][:, i + 1] * t; B = g[i + 1][:, i] * (1 - t) + g[i + 1][:, i + 1] * t
        return A * (1 - t[:, None]) + B * t[:, None]

    def ss(a, b, q): t = np.clip((q - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
    n1, n2, n3 = noise(24), noise(90), noise(300)
    col = np.stack([.80 + .06 * n1, .755 + .07 * n1, .66 + .09 * n1], -1) * (.93 + .1 * n2)[..., None]      # aged sclera
    red = ss(6.5, 17, mm) * (.35 + .5 * n1); col = col * (1 - red[..., None]) + np.array([.52, .17, .13]) * red[..., None]
    vein = np.zeros((S, S)); ppm = S / (2 * math.pi * R_EYE)

    def dab(px, py, w, a):
        k = int(w * 3) + 2; X, Y = int(px), int(py)
        if k < X < S - k and k < Y < S - k:
            yy, xx = np.mgrid[Y - k:Y + k + 1, X - k:X + k + 1]
            g = a * np.exp(-((xx - px) ** 2 + (yy - py) ** 2) / (2 * w * w)); s = vein[Y - k:Y + k + 1, X - k:X + k + 1]; np.maximum(s, g, out=s)

    def walk(px, py, h, w, a, depth):
        for _ in range(int(r.integers(200, 420) / (depth + 1))):
            h += r.normal(0, .16); tc = math.atan2(S / 2 - py, S / 2 - px); h += .05 * math.sin(tc - h)
            px += 1.6 * math.cos(h); py += 1.6 * math.sin(h); w *= .9975; a *= .9985
            if math.hypot(px - S / 2, py - S / 2) < 6.6 * ppm: return
            dab(px, py, max(w, .7), a)
            if depth < 2 and r.random() < .014: walk(px, py, h + r.choice([-.7, .7]), w * .65, a * .8, depth + 1)
    for q in np.linspace(0, 2 * math.pi, 34, endpoint=False):
        q += r.normal(0, .1); d = r.uniform(14, 18) * ppm
        walk(S / 2 + d * math.cos(q), S / 2 + d * math.sin(q), q + math.pi, r.uniform(1.4, 3.4), r.uniform(.55, .95), 0)
    col = col * (1 - vein[..., None] * .85) + np.array([.42, .035, .03]) * vein[..., None] * .85
    fib = np.zeros((S, S))                                                                                   # iris fibres
    for k in range(1, 9):
        f = int(r.integers(18, 120)); fib += np.sin(ang * f + r.uniform(0, 6) + 1.6 * np.sin(mm * r.uniform(.6, 2))) / 8
    iris = np.stack([.60 + .20 * fib, .66 + .20 * fib, .64 + .19 * fib], -1) * (.75 + .5 * n2)[..., None]
    iris *= (1 - .6 * ss(4.7, 6.0, mm))[..., None] * (1 - .35 * (1 - ss(1.6, 2.7, mm)))[..., None]
    wob = mm + .22 * (n2 - .5); k = 1 - ss(5.7, 6.5, wob); col = col * (1 - k[..., None]) + iris * k[..., None]
    p = 1 - ss(1.05, 1.4, mm + .25 * (n2 - .5)); col = col * (1 - p[..., None]) + np.array([.012, .013, .015]) * p[..., None]
    haze = (1 - ss(3.5, 6.8, mm)) * (.14 + .38 * ss(.3, .75, noise(9)))                                       # cataract
    col = col * (1 - haze[..., None]) + np.array([.84, .87, .85]) * haze[..., None]
    col = np.clip(col * (.97 + .06 * n3)[..., None], 0, 1)
    img = bpy.data.images.new(name, S, S); img.colorspace_settings.name = "sRGB"
    a = np.ones((S, S, 4), np.float32); a[..., :3] = col; img.pixels.foreach_set(a.ravel()); img.pack(); return img


def make_eye(side, E, arm, rings=56, seg=64, image=None):
    V = [(0, -1, 0)]; U = [(.5, .5)]; th = [0]
    for i in range(1, rings + 1):
        t = math.pi * (i / rings) ** 1.25 * .985; th.append(t)
        for j in range(seg):
            a = 2 * math.pi * j / seg; V.append((math.sin(t) * math.cos(a), -math.cos(t), math.sin(t) * math.sin(a)))
            U.append((.5 + t / math.pi * .5 * math.cos(a), .5 + t / math.pi * .5 * math.sin(a)))
    tc = 6.6 / R_EYE
    def rad(v):
        t = math.acos(max(-1, min(1, -v[1]))); return R_EYE + (1.25 * (1 - (t / tc) ** 2) ** 1.5 if t < tc else 0)
    V = [Vector(v) * rad(v) / 1000 for v in V]
    F = [(0, 1 + j, 1 + (j + 1) % seg) for j in range(seg)]
    for i in range(rings - 1):
        for j in range(seg):
            a, b = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg; F.append((a, a + seg, b + seg, b))
    m = mat("eye_" + side.lower(), (1, 1, 1), .22, Coat_Weight=1.0, Coat_Roughness=.03, Coat_IOR=1.38)
    nt = m.node_tree; t = nt.nodes.new("ShaderNodeTexImage"); t.image = image or eye_texture("eye_%s_color" % side.lower(), 11 if side == "Left" else 23)
    nt.links.new(t.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
    o = obj(side + "Eye", V, F, [m], uv=U); 
    o.data.flip_normals() if (o.data.polygons[0].normal.y > 0) else None
    o.matrix_world = Matrix.Translation(E["c"] / 1000) @ Matrix.Rotation(math.radians(1.5 if side == "Left" else -1.0), 4, "Z") @ Matrix.Rotation(math.radians(1), 4, "X")
    bpy.context.view_layer.update(); to_head(o, arm); return o


def lock_face(ob):
    """The auto-rig smears neck / spine weight over the face, which shears it when the head turns. Make everything above
    a jaw-to-nape line fully rigid to Head, easing back to the original weights over 25 mm."""
    M = Matrix.Scale(1000, 4) @ ob.matrix_world; g = {x.index: x for x in ob.vertex_groups}; H = ob.vertex_groups["Head"]; stray = []
    todo = []
    for v in ob.data.vertices:
        p = M @ v.co
        if abs(p.x) > 125 or p.z < 1470: continue
        t = smooth(0, 25, p.z - (1498 + 55 * max(0., min(1., (p.y + 100) / 160))))
        if t <= 0: continue
        w = {q.group: q.weight for q in v.groups}; stray.append((1 - w.get(H.index, 0)) if t >= 1 else 0)
        n = {k: x * (1 - t) for k, x in w.items()}; n[H.index] = n.get(H.index, 0) + t; todo.append((v.index, n))
    for i, n in todo:
        for k, x in n.items():
            if x > 1e-4: g[k].add([i], x, "REPLACE")
            else: g[k].remove([i])
    print("face verts locked", len(todo), "that had >10%% non-Head weight: %d" % sum(x > .1 for x in stray))


def geo():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SRC)
    for o in [o for o in bpy.data.objects if o.type == "MESH" and o.parent is None]: bpy.data.objects.remove(o)
    ob = body(); arm = ob.find_armature(); arm.animation_data_clear()
    ob.data.materials[0].name = "body"; lock_face(ob)
    M = Matrix.Scale(1000, 4) @ ob.matrix_world
    if ob.data.has_custom_normals:
        bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.transform(M)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.002)
    uvl = bm.loops.layers.uv.active
    wet = mat("lid_wet", (.20, .034, .028), .16, Coat_Weight=.8, Coat_Roughness=.06); ob.data.materials.append(wet)
    lash_v, lash_f, lash_m = [], [], []

    def tube(pts, rad, m, sides=5):
        b0 = len(lash_v)
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); a = t.orthogonal().normalized(); b = t.cross(a)
            for s in range(sides): q = 2 * math.pi * s / sides; lash_v.append((p + (a * math.cos(q) + b * math.sin(q)) * rad[i]) / 1000)
        for i in range(len(pts) - 1):
            for s in range(sides):
                x, y = b0 + i * sides + s, b0 + i * sides + (s + 1) % sides; lash_f.append((x, y, y + sides, x + sides)); lash_m.append(m)

    def blob(c, r, m, n=20):
        b0 = len(lash_v)
        for i in range(n + 1):
            for j in range(n):
                t, a = math.pi * i / n, 2 * math.pi * j / n
                lash_v.append((c + Vector((r[0] * math.sin(t) * math.cos(a), r[1] * math.sin(t) * math.sin(a), r[2] * math.cos(t)))) / 1000)
        for i in range(n):
            for j in range(n): a, b = b0 + i * n + j, b0 + i * n + (j + 1) % n; lash_f.append((a, a + n, b + n, b)); lash_m.append(m)

    for side, E in EYES.items():
        c = E["c"]; C = spline(E["px"], E["ox"])
        zone = lambda p, r: p.y < -55 and math.hypot((p.x - c.x) * .85, p.z - c.z) < r
        for lvl, r in enumerate((24, 21, 0)):           # clean 1-to-4 triangle splits, finest at the lid line
            fs = [f for f in bm.faces if zone(f.calc_center_median(), r or 21) and (r or near((f.calc_center_median().x, f.calc_center_median().z), C)[0] < 2.2)]
            es = list({e for f in fs for e in f.edges})
            print(side, "level", lvl, "mean edge mm", round(sum(e.calc_length() for e in es) / len(es), 2))
            bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        vs = [v for v in bm.verts if zone(v.co, 21)]
        for _ in range(3): bmesh.ops.smooth_vert(bm, verts=vs, factor=.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if zone(f.calc_center_median(), 22) and inside((f.calc_center_median().x, f.calc_center_median().z), C)], context="FACES")
        # largest boundary loop around the opening, ordered
        be = [e for e in bm.edges if e.is_boundary and zone(e.verts[0].co, 21) and near((e.verts[0].co.x, e.verts[0].co.z), C)[0] < 2.5]
        nb = {}
        for e in be:
            a, b = e.verts; nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
        best, seen = [], set()
        for s in nb:
            if s in seen: continue
            loop, prev, cur = [s], None, s
            while True:
                nx = [n for n in nb[cur] if n is not prev and n not in loop[1:]]
                if not nx or nx[0] is s: break
                prev, cur = cur, nx[0]; loop.append(cur)
            seen.update(loop)
            if len(loop) > len(best): best = loop
        L = best; print(side, "opening loop", len(L), "of", len(nb), "boundary verts")
        for v in L:
            _, i = near((v.co.x, v.co.z), C); v.co.x, v.co.z = C[i]
        for _ in range(12):
            new = [((L[i - 1].co + L[(i + 1) % len(L)].co) / 2) for i in range(len(L))]
            for v, p in zip(L, new): _, i = near((p.x, p.z), C); v.co.x, v.co.z = C[i]
        # even the loop out, then ease the lids onto the eyeball
        def sph(x, z, r):
            q = r * r - (x - c.x) ** 2 - (z - c.z) ** 2; return c.y - math.sqrt(q) if q > 4 else None
        Lset = set(L)
        for v in bm.verts:
            if not zone(v.co, 21): continue
            d, i = near((v.co.x, v.co.z), C)
            if v in Lset: d = 0
            w = 1 - smooth(1.0, 8.5, d); y = sph(v.co.x, v.co.z, R_EYE + 1.5)
            if y is None: continue
            rr = math.hypot(v.co.x - c.x, v.co.z - c.z); w *= 1 - smooth(11.5, 14.5, rr)
            v.co.y += (y - v.co.y) * w
            up = v.co.z > c.z + .5; k = 3.9 if up else 4.6
            edge = 1 - smooth(10, 15, abs(v.co.x - c.x))
            v.co.y += (1.15 if up else .55) * math.exp(-((d - k) / .75) ** 2) * edge          # crease / bag line
            v.co.y -= (.35 if up else .45) * math.exp(-((d - 1.9) / 1.1) ** 2) * edge         # fleshy lid edge
        for _ in range(4):
            new = [(L[i - 1].co + L[i].co * 2 + L[(i + 1) % len(L)].co) / 4 for i in range(len(L))]
            for v, p in zip(L, new): v.co.y = p.y
        ring = [v for v in bm.verts if zone(v.co, 21) and v not in Lset and near((v.co.x, v.co.z), C)[0] < 6]
        for _ in range(3): bmesh.ops.smooth_vert(bm, verts=ring, factor=.3, use_axis_y=True)
        # lid thickness: roll the edge in to the eyeball, then back behind it
        cx = Vector((c.x, 0, c.z)); luv = {}
        for v in L:
            for l in v.link_loops: luv[v] = l[uvl].uv.copy(); break
        e0 = next(e for e in L[0].link_edges if e.other_vert(L[0]) is L[1])
        fwd = next(l for l in e0.link_loops).vert is L[1]           # wind strips opposite to the neighbouring face
        prev = L; base = [v.co.copy() for v in L]; N = []
        for i, p in enumerate(base):
            t = base[(i + 1) % len(L)] - base[i - 1]; n = Vector((-t.z, 0, t.x)).normalized()
            N.append(-n if n.dot(cx - Vector((p.x, 0, p.z))) < 0 else n)
        for _ in range(6): N = [(N[i - 1] + N[i] * 2 + N[(i + 1) % len(N)]).normalized() for i in range(len(N))]
        for ri, (inn, gap, mi) in enumerate(((.22, 1.15, 0), (.55, .75, 1), (.75, .28, 1), (.35, -.25, 1), (-1.6, -.9, 1))):
            cur = []
            for i, v in enumerate(L):
                p = base[i]; n = N[i]
                x, z = p.x + n.x * inn, p.z + n.z * inn; y = sph(x, z, R_EYE + gap); lim = p.y + (.35, .9, 1.5, 2.2, 3.5)[ri]
                y = lim if y is None else max(p.y, min(y, lim)) if ri < 3 else max(y, lim - 1.2)
                nv = bm.verts.new((x, y, z), v); cur.append(nv); luv[nv] = luv[v]
            for i in range(len(L)):
                j = (i + 1) % len(L); f = bm.faces.new((prev[i], prev[j], cur[j], cur[i]) if fwd else (cur[i], cur[j], prev[j], prev[i])); f.material_index = mi; f.smooth = True
                for l in f.loops: l[uvl].uv = luv[l.vert]
            prev = cur
        # flesh behind the corners, tear duct, lashes
        ix = E["inner"]; ci = C[C[:, 0].argmax() if ix > 0 else C[:, 0].argmin()]
        blob(Vector((c.x + ix * 1.0, c.y + 1.5, c.z - .6)), (17.2, 11.5, 9.0), 0, 36)
        duct_y = float(np.mean([p.y for p in base if abs(p.x - ci[0]) < 3]))
        blob(Vector((ci[0] - ix * 3.0, duct_y + 2.6, ci[1] + .1)), (2.7, 1.9, 1.35), 0)
        for i in range(len(L)):
            p = base[i]; up = p.z > c.z + 1.5
            if abs(p.x - c.x) > 13 or rng.random() > (.34 if up else .12): continue
            out = Vector(((p.x - c.x) / 14, -1, .0)).normalized(); ln = rng.uniform(3.5, 7) if up else rng.uniform(2, 3.5); s = 1 if up else -1
            q0 = p + Vector((0, -.05, 0)); side_j = rng.normal(0, .25)
            tube([q0 + (out + Vector((side_j, 0, 0))) * ln * t * (1 - .25 * t) + Vector((0, 0, s * ln * (.75 * t * t - .1 * t))) for t in np.linspace(0, 1, 6)],
                 [.075 * (1 - .85 * t) for t in np.linspace(0, 1, 6)], 1)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.transform(M.inverted()); bm.to_mesh(ob.data); bm.free()
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons)); ob.data.update()
    flesh = mat("eye_flesh", (.30, .055, .045), .2, Coat_Weight=.9, Coat_Roughness=.05); lash = mat("lash", (.012, .009, .007), .5)
    d = obj("EyeDetails", lash_v, lash_f, [flesh, lash], lash_m); bm = bmesh.new(); bm.from_mesh(d.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(d.data); bm.free()
    to_head(d, arm)
    for side, E in EYES.items(): make_eye(side, E, arm)
    print("body tris", len(ob.data.polygons), "details", len(d.data.polygons))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "1_geo.blend"))



# ---------- bake ----------
def vert_masks(ob):
    """Per-vertex skin / hair masks from the original paint, plus distance to the lid line."""
    me = ob.data; nv = len(me.vertices); nl = len(me.loops)
    img = next(n.image for n in me.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB")
    W, H = img.size; px = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(H, W, 4)[..., :3]
    uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2) % 1
    vi = np.empty(nl, int); me.loops.foreach_get("vertex_index", vi)
    c = px[np.clip((uv[:, 1] * H).astype(int), 0, H - 1), np.clip((uv[:, 0] * W).astype(int), 0, W - 1)]
    col = np.zeros((nv, 3)); col[vi] = c
    co = np.empty(nv * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    M = np.array(Matrix.Scale(1000, 4) @ ob.matrix_world); mm = co @ M[:3, :3].T + M[:3, 3]
    e = np.empty(len(me.edges) * 2, int); me.edges.foreach_get("vertices", e); e = e.reshape(-1, 2)
    deg = np.bincount(e.ravel(), minlength=nv) + 1

    def blur(a, n):
        for _ in range(n): a = (a + np.bincount(e[:, 0], a[e[:, 1]], nv) + np.bincount(e[:, 1], a[e[:, 0]], nv)) / deg
        return a
    lum = col @ [.3, .6, .1]; redness = col[:, 0] - col[:, 1]
    x, y, z = mm.T
    face = (np.abs(x) < 58) & (z > 1530) & (z < 1624) & (y < -62)
    skin = ((lum > .31) | (redness > .12) | face).astype(float); skin = blur(skin, 6); skin = np.clip((skin - .35) / .3, 0, 1)
    # painted shadow on the forehead is skin, not hair: fit the forehead surface and claim whatever lies on it
    box = (np.abs(x) < 60) & (z > 1612) & (z < 1692) & (y < -35); u, w = x / 60, (z - 1650) / 40
    A = np.stack([u ** i * w ** j for i in range(5) for j in range(4 - i + 1)], 1); k = box & (skin > .9)
    for _ in range(4):
        f = np.linalg.lstsq(A[k], y[k], rcond=None)[0]; res = y - A @ f; k = box & (skin > .9) & (np.abs(res) < 2)
    on = (box & (np.abs(res) < 1.6)).astype(float); fill = np.clip(blur(on * (lum < .30) * (redness < .1), 2) * 1.6, 0, 1)
    skin = np.maximum(skin, np.clip(blur(on, 1) * 1.3, 0, 1)); print("forehead verts reclaimed", int((fill > .5).sum()))
    hair = (1 - skin) * (z > 1535) ; hair = np.clip(blur(hair, 2), 0, 1)
    lid = np.full(nv, 99.)
    for E in EYES.values():
        C = spline(E["px"], E["ox"]); k = np.where((np.hypot(x - E["c"].x, z - E["c"].z) < 32) & (y < -55))[0]
        for i in k: lid[i] = min(lid[i], near((x[i], z[i]), C)[0])
    return mm, skin, hair, lid, fill


def attr(me, name, a):
    v = a.ndim == 2; t = me.attributes.new(name, "FLOAT_VECTOR" if v else "FLOAT", "POINT")
    t.data.foreach_set("vector" if v else "value", a.astype(np.float32).ravel())


def head_faces(ob):
    g = [ob.vertex_groups[n].index for n in ("Head", "head_end", "headfront", "neck") if n in ob.vertex_groups]
    w = np.zeros(len(ob.data.vertices))
    for v in ob.data.vertices:
        for q in v.groups:
            if q.group in g: w[v.index] += q.weight
    return np.array([p.material_index == 0 and min(w[i] for i in p.vertices) > .35 for p in ob.data.polygons])


class Nodes:
    """Tiny helper so the shader below reads like maths."""
    def __init__(s, nt): s.nt = nt
    def n(s, t, out=0, **k):
        x = s.nt.nodes.new(t); ins = k.pop("ins", {})
        for a, b in k.items(): setattr(x, a, b)
        for a, b in ins.items():
            if hasattr(b, "links"): s.nt.links.new(b, x.inputs[a])
            else: x.inputs[a].default_value = b
        return x.outputs[out]
    def m(s, op, a, b=0., c=0.): return s.n("ShaderNodeMath", operation=op, ins={0: a, 1: b, 2: c})
    def step(s, a, lo, hi): return s.n("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", ins={0: a, 1: lo, 2: hi, 3: 0., 4: 1.})
    def mix(s, f, a, b, mode="MIX"):
        x = s.nt.nodes.new("ShaderNodeMix"); x.data_type = "RGBA"; x.blend_type = mode
        for i, v in ((0, f), (6, a), (7, b)):
            if hasattr(v, "links"): s.nt.links.new(v, x.inputs[i])
            else: x.inputs[i].default_value = v if i == 0 else (*v, 1)
        return x.outputs[2]
    def noise(s, vec, scale, detail=4., dist=0.): return s.n("ShaderNodeTexNoise", ins={"Vector": vec, "Scale": scale, "Detail": detail, "Distortion": dist})
    def voro(s, vec, scale, feature="F1"): return s.n("ShaderNodeTexVoronoi", feature=feature, ins={"Vector": vec, "Scale": scale})
    def at(s, name, vec=False): return s.n("ShaderNodeAttribute", out=1 if vec else 2, attribute_name=name)


def bake():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "1_geo.blend"))
    ob = body(); me = ob.data; sc = bpy.context.scene
    mm, skin, hair, lid, fill = vert_masks(ob)
    for n, a in (("pm", mm), ("skin", skin), ("hair", hair), ("lid", lid), ("fill", fill)): attr(me, n, a)
    hf = head_faces(ob); print("head faces", int(hf.sum()))
    src = me.materials[0]; tex = {n.image.name: n.image for n in src.node_tree.nodes if n.type == "TEX_IMAGE"}
    base = next(i for i in tex.values() if i.colorspace_settings.name == "sRGB"); nrm = tex["normal"]
    old = me.uv_layers[0].name; me.uv_layers.new(name="head_uv"); me.uv_layers.active = me.uv_layers["head_uv"]
    head = bpy.data.materials.new("head"); head.use_nodes = True; me.materials.append(head); hi = len(me.materials) - 1
    mi = np.empty(len(me.polygons), int); me.polygons.foreach_get("material_index", mi); mi[hf] = hi; me.polygons.foreach_set("material_index", mi)
    bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    sc.tool_settings.mesh_select_mode = (False, False, True)
    me.vertices.foreach_set("select", np.zeros(len(me.vertices), bool)); me.edges.foreach_set("select", np.zeros(len(me.edges), bool))
    me.polygons.foreach_set("select", hf); bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table()
    for f in bm.faces: f.select_set(bool(hf[f.index]))
    bmesh.update_edit_mesh(me)
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.0015, area_weight=0.6, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    me = ob.data; u = np.empty(len(me.loops) * 2, np.float32); me.uv_layers["head_uv"].data.foreach_get("uv", u); u = u.reshape(-1, 2)
    tot = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_total", tot); t = u[np.repeat(hf, tot)].reshape(-1, 3, 2)
    d1, d2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]; cov = float(np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]).sum() / 2)
    print("head uv coverage %.2f" % cov); assert .25 < cov < 1.05, "unwrap failed"

    nt = head.node_tree; N = Nodes(nt); bsdf = nt.nodes["Principled BSDF"]
    ouv = N.n("ShaderNodeUVMap", uv_map=old); P = N.at("pm", True); SK, HR, LD = N.at("skin"), N.at("hair"), N.at("lid")
    C = N.n("ShaderNodeTexImage", image=base, interpolation="Cubic", ins={0: ouv}); C = N.mix(N.at("fill"), C, (.20, .20, .165))
    sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(C, sep.inputs[0]); R, G = sep.outputs[0], sep.outputs[1]
    ratio = N.m("DIVIDE", N.m("SUBTRACT", R, G), N.m("ADD", R, .012))
    eyefar = N.step(LD, 9, 16)
    edge = N.m("MULTIPLY", N.m("SUBTRACT", N.noise(P, .35, 3.), .5), .3)
    WD = N.m("MULTIPLY", N.m("MULTIPLY", N.step(N.m("ADD", ratio, edge), .46, .66), eyefar), N.step(R, .01, .03))
    skinonly = N.m("MULTIPLY", SK, N.m("SUBTRACT", 1., WD))
    pores = N.step(N.voro(P, .85), .0, .42); fine = N.noise(P, 2.6, 5.); med = N.noise(P, .28, 5., .4); big = N.noise(P, .045, 4., .6)
    warp = N.n("ShaderNodeVectorMath", operation="ADD", ins={0: P, 1: N.n("ShaderNodeVectorMath", operation="SCALE", ins={0: N.n("ShaderNodeTexNoise", out=1, ins={"Vector": P, "Scale": .07, "Detail": 3.}), "Scale": 26.})})
    vein = N.m("SUBTRACT", 1., N.step(N.voro(warp, .034, "DISTANCE_TO_EDGE"), .0, .045))
    vein2 = N.m("SUBTRACT", 1., N.step(N.voro(warp, .085, "DISTANCE_TO_EDGE"), .0, .05))
    veins = N.m("MULTIPLY", N.m("MAXIMUM", vein, N.m("MULTIPLY", vein2, .55)), N.step(big, .44, .62))
    cracks = N.m("SUBTRACT", 1., N.step(N.voro(warp, .33, "DISTANCE_TO_EDGE"), .0, .07)); crk = N.m("MULTIPLY", cracks, N.step(N.noise(P, .06, 3.), .52, .66))
    # colour
    c = N.mix(1., C, (.86, .92, .79), "MULTIPLY")
    c = N.mix(N.m("MULTIPLY", N.step(big, .46, .7), .5), c, N.mix(1., c, (.68, .75, .54), "MULTIPLY"))
    c = N.mix(N.m("MULTIPLY", N.step(N.noise(P, .038, 4., 1.), .56, .74), .55), c, N.mix(1., c, (.62, .43, .46), "MULTIPLY"))
    c = N.mix(N.m("MULTIPLY", veins, .5), c, N.mix(1., c, (.32, .42, .42), "MULTIPLY"))
    c = N.mix(N.m("MULTIPLY", N.m("SUBTRACT", 1., pores), .42), c, N.mix(1., c, (.45, .38, .30), "MULTIPLY"))
    c = N.mix(N.m("MULTIPLY", crk, .32), c, N.mix(1., c, (.38, .25, .2), "MULTIPLY"))
    c = N.mix(.55, c, N.mix(1., c, N.mix(fine, (.55, .55, .55), (1.4, 1.4, 1.4)), "MULTIPLY"))
    lidtint = N.m("SUBTRACT", 1., N.step(LD, .2, 4.8)); c = N.mix(N.m("MULTIPLY", lidtint, .75), c, N.mix(1., c, (.50, .27, .24), "MULTIPLY"))
    wc = N.mix(N.step(N.noise(P, .55, 6., .8), .35, .68), (.045, .004, .004), (.27, .022, .014)); wc = N.mix(.45, wc, C)
    skc = N.mix(WD, c, wc)
    hc = N.mix(1., C, N.mix(N.noise(P, .5, 5.), (.16, .14, .125), (.46, .41, .36)), "MULTIPLY")
    out = N.mix(SK, C, skc); out = N.mix(HR, out, hc)
    # roughness
    rs = N.m("ADD", .44, N.m("MULTIPLY", N.noise(P, .35, 5.), .26)); rs = N.m("SUBTRACT", rs, N.m("MULTIPLY", lidtint, .2))
    rw = N.m("ADD", .12, N.m("MULTIPLY", N.noise(P, 1.1, 4.), .2))
    rr = N.n("ShaderNodeMix", ins={0: WD, 2: rs, 3: rw}); rr = N.n("ShaderNodeMix", ins={0: SK, 2: .82, 3: rr}); rr = N.n("ShaderNodeMix", ins={0: HR, 2: rr, 3: .62})
    # relief, metres
    nm = N.n("ShaderNodeNormalMap", uv_map=old, ins={"Color": N.n("ShaderNodeTexImage", image=nrm, ins={0: ouv}), "Strength": .9})
    def bump(h, d, prev, k): return N.n("ShaderNodeBump", ins={"Strength": k, "Distance": d, "Height": h, "Normal": prev})
    b = bump(med, .0009, nm, skinonly); b = bump(pores, .00016, b, skinonly); b = bump(fine, .00012, b, SK)
    b = bump(N.m("MULTIPLY", veins, 1.), .0004, b, skinonly); b = bump(crk, -.00018, b, skinonly)
    b = bump(N.noise(P, .38, 5., 1.0), .0024, b, WD); b = bump(WD, -.0010, b, 1.)
    omat = nt.nodes["Material Output"]; em = nt.nodes.new("ShaderNodeEmission")

    for m in me.materials:                              # every slot needs a bake target; only "head" matters
        t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.name = "BAKE"
        t.image = bpy.data.images.get("dummy") or bpy.data.images.new("dummy", 8, 8); m.node_tree.nodes.active = t
        for q in m.node_tree.nodes: q.select = q == t
    sc.render.engine = "CYCLES"; p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "METAL"; p.get_devices()
    for d in p.devices: d.use = True
    sc.cycles.device = "GPU"; sc.cycles.samples = 8; sc.cycles.use_denoising = False; S = 4096; res = {}
    for name, sock, typ in (("head_color", out, "EMIT"), ("head_rough", rr, "EMIT"), ("head_normal", b, "NORMAL")):
        im = bpy.data.images.new(name, S, S, float_buffer=False); im.colorspace_settings.name = "sRGB" if name == "head_color" else "Non-Color"
        nt.nodes["BAKE"].image = im; res[name] = im
        if typ == "EMIT": nt.links.new(sock, em.inputs[0]); nt.links.new(em.outputs[0], omat.inputs[0])
        else: nt.links.new(sock, bsdf.inputs["Normal"]); nt.links.new(bsdf.outputs[0], omat.inputs[0])
        bpy.ops.object.bake(type=typ, margin=12, use_clear=True); im.pack(); a = np.empty(S * S * 4, np.float32); im.pixels.foreach_get(a); print("baked", name, "mean", a.reshape(-1, 4).mean(0).round(3)); assert a.reshape(-1, 4)[:, :3].std() > .01, "blank bake"
    # swap in the baked material and make the new UVs the only set
    nt.nodes.clear(); o = nt.nodes.new("ShaderNodeOutputMaterial"); bs = nt.nodes.new("ShaderNodeBsdfPrincipled"); nt.links.new(bs.outputs[0], o.inputs[0])
    N = Nodes(nt); nt.links.new(N.n("ShaderNodeTexImage", image=res["head_color"]), bs.inputs["Base Color"])
    sp = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(N.n("ShaderNodeTexImage", image=res["head_rough"]), sp.inputs[0]); nt.links.new(sp.outputs[1], bs.inputs["Roughness"])
    nt.links.new(N.n("ShaderNodeNormalMap", ins={"Color": N.n("ShaderNodeTexImage", image=res["head_normal"])}), bs.inputs["Normal"])
    for m in me.materials:
        if "BAKE" in m.node_tree.nodes: m.node_tree.nodes.remove(m.node_tree.nodes["BAKE"])
    a = np.empty(len(me.loops) * 2, np.float32); me.uv_layers["head_uv"].data.foreach_get("uv", a); a = a.reshape(-1, 2)
    z = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[old].data.foreach_get("uv", z); z = z.reshape(-1, 2)
    tot = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_total", tot); k = np.repeat(hf, tot); z[k] = a[k]
    me.uv_layers[old].data.foreach_set("uv", z.ravel()); me.uv_layers.remove(me.uv_layers["head_uv"])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "2_bake.blend"))


# ---------- hair + export ----------
def hair():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "2_bake.blend"))
    ob = body(); arm = ob.find_armature(); me = ob.data; nv = len(me.vertices)
    def pt(n, k=1):
        a = np.empty(nv * k, np.float32); me.attributes[n].data.foreach_get("vector" if k == 3 else "value", a); return a.reshape(-1, 3) if k == 3 else a
    mm, hm = pt("pm", 3).astype(float), pt("hair"); no = np.empty(nv * 3); me.vertex_normals.foreach_get("vector", no); no = no.reshape(-1, 3)
    no = no @ np.linalg.inv(np.array(ob.matrix_world.to_3x3())); no /= np.linalg.norm(no, axis=1, keepdims=True) + 1e-9
    e = np.empty(len(me.edges) * 2, int); me.edges.foreach_get("vertices", e); e = e.reshape(-1, 2); e = e[(hm[e] > .3).all(1)]
    dn = no[e[:, 1]] - no[e[:, 0]]; t = np.einsum("ni,nj->nij", dn, dn).reshape(-1, 9); deg = np.bincount(e.ravel(), minlength=nv) + 1.
    T = sum(np.stack([np.bincount(e[:, k], t[:, j], nv) for j in range(9)], 1) for k in (0, 1))
    for _ in range(7):                                  # the lock's axis is the direction its normals change least
        T = (T + sum(np.stack([np.bincount(e[:, k], T[e[:, 1 - k], j], nv) for j in range(9)], 1) for k in (0, 1))) / deg[:, None]
    T = T.reshape(-1, 3, 3); T = T / (np.trace(T, axis1=1, axis2=2)[:, None, None] + 1e-12) + 9 * np.einsum("ni,nj->nij", no, no)
    ax = np.linalg.eigh(T)[1][:, :, 0]
    away = mm - np.array([0, 15, 1745.]); away[:, 2] -= 60; ax *= np.sign((ax * away).sum(1))[:, None] + 1e-9
    tri = np.empty(len(me.polygons) * 3, int); me.polygons.foreach_get("vertices", tri); tri = tri.reshape(-1, 3)
    ht = tri[(hm[tri] > .6).all(1)]; ctr = mm[ht].mean(1); fn = np.cross(mm[ht[:, 1]] - mm[ht[:, 0]], mm[ht[:, 2]] - mm[ht[:, 0]]); ar = np.linalg.norm(fn, axis=1) / 2
    bvh = BVHTree.FromPolygons([Vector(v) for v in mm], tri.tolist()); fn /= 2 * ar[:, None] + 1e-9
    out = ((fn * (ctr - np.array([0, 10, 1620.]))).sum(1) > 0) & (ar > 1e-3)
    vis = np.array([o and bvh.ray_cast(Vector(c + n * .5), Vector(n), 25)[0] is None for o, c, n in zip(out, ctr, fn)])
    ht, ar = ht[vis], ar[vis]; print("hair seed faces", len(ht), "area cm2", round(ar.sum() / 100))
    NC, PER = 1800, 5; V, F, U, NRM = [], [], [], []
    for s in rng.choice(len(ht), NC, p=ar / ar.sum()):
        w = rng.dirichlet((1, 1, 1)); p0 = Vector(w @ mm[ht[s]]); shade = rng.random(); ln0 = rng.uniform(22, 52); fly0 = rng.random() < .10
        for _ in range(PER):
            p = p0 + Vector(rng.normal(0, 1.5, 3)); ln = ln0 * rng.uniform(.7, 1.15); steps = 8; h = ln / steps; d = None; pts = []
            top = rng.uniform(.3, 1.1) + (rng.uniform(2, 7) if fly0 else 0); jit = Vector(rng.normal(0, .10 + .14 * fly0, 3))
            for k in range(steps + 1):
                q, n, fi, _ = bvh.find_nearest(p)
                if q is None: break
                a = Vector(ax[tri[fi]].mean(0)); hw = hm[tri[fi]].mean()
                if d is not None and a.dot(d) < 0: a = -a
                a = a - n * a.dot(n)
                a = (a.normalized() if a.length > .2 and hw > .3 else (d or Vector((0, 0, -1)))) + jit
                d = a.normalized() if d is None else (d * .55 + a.normalized() * .45).normalized()
                f = k / steps; pts.append((q + n * (.12 + top * f ** 1.6), n.copy())); p = q + d * h
            if len(pts) < 6: continue
            b = len(V); wd = rng.uniform(.16, .30)
            for k, (q, n) in enumerate(pts):
                tn = (pts[min(k + 1, len(pts) - 1)][0] - pts[max(k - 1, 0)][0]); sd = tn.cross(n); sd = sd.normalized() if sd.length > 1e-6 else Vector((1, 0, 0))
                f = k / (len(pts) - 1); ww = wd * (1 - f ** 2.5 * .92)
                for g in (-1, 1): V.append((q + sd * g * ww) / 1000); U.append((min(.98, max(.02, shade + rng.normal(0, .05))), .02 + .96 * f)); NRM.append((n + sd * g * .45).normalized())
            F += [(b + 2 * k, b + 2 * k + 1, b + 2 * k + 3, b + 2 * k + 2) for k in range(len(pts) - 1)]
    im = bpy.data.images.new("hair_color", 256, 64); x, y = np.meshgrid(np.linspace(0, 1, 256), np.linspace(0, 1, 64))
    k = (.45 + .75 * x) * (.65 + .55 * y); px = np.ones((64, 256, 4), np.float32); px[..., :3] = np.stack([.235 * k, .185 * k, .145 * k], -1); im.pixels.foreach_set(px.ravel()); im.pack()
    m = mat("hair_strands", (1, 1, 1), .42); m.use_backface_culling = False; nt = m.node_tree; tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = im
    nt.links.new(tx.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
    o = obj("HairStrands", V, F, [m], uv=U); o.data.normals_split_custom_set_from_vertices(NRM); to_head(o, arm); print("strands", len(F) // 8, "tris", len(F) * 2)
    for n in ("pm", "skin", "hair", "lid", "fill"): me.attributes.remove(me.attributes[n])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "3_final.blend"))
    dst = os.path.join(Q, "D_premium_rigged.glb")
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_animations=False, export_image_format="JPEG", export_jpeg_quality=94, export_yup=True)
    print("EXPORTED", dst, round(os.path.getsize(dst) / 1e6, 1), "MB")


# ---------- browser version ----------
def lite():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "3_final.blend"))
    sc = bpy.context.scene; src = body(); arm = src.find_armature(); mw = src.matrix_world.copy()
    def dup(name):
        o = src.copy(); o.data = src.data.copy(); o.name = o.data.name = name; o.modifiers.clear(); o.parent = None
        o.data.transform(mw); o.matrix_world = Matrix.Identity(4); sc.collection.objects.link(o); return o
    def only(o):
        bpy.ops.object.select_all(action="DESELECT"); o.hide_set(False); o.select_set(True); bpy.context.view_layer.objects.active = o
    high, low = dup("high"), dup("low"); only(low)
    names = [m.name for m in low.data.materials]; print("materials", names)

    def reduce(region, target):
        """Collapse only inside one region until it holds about `target` triangles."""
        me = low.data; n = len(me.vertices); co = np.empty(n * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3) * 1000
        tri = np.array([p.vertices[:] for p in me.polygons]); mi = np.array([p.material_index for p in me.polygons]); keep = region(co, tri, mi)
        have = int(keep.sum()); vs = np.unique(tri[keep]); 
        if "dec" in low.vertex_groups: low.vertex_groups.remove(low.vertex_groups["dec"])
        g = low.vertex_groups.new(name="dec"); g.add(vs.tolist(), 1.0, "REPLACE")
        m = low.modifiers.new("d", "DECIMATE"); m.vertex_group = "dec"; m.vertex_group_factor = 1; m.ratio = max(.001, (len(tri) - have + target) / len(tri)); m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier="d"); print("region", have, "->", len(low.data.polygons) - (len(tri) - have))
    eye = lambda c: np.minimum(*[np.hypot(c[:, 0] - E["c"].x, c[:, 2] - E["c"].z) for E in EYES.values()]) + 1e3 * (c[:, 1] > -50)
    ctr = lambda c, t: c[t].mean(1)
    H = names.index("head"); B = names.index("body")
    reduce(lambda c, t, m: eye(ctr(c, t)) < 26, 3200)
    reduce(lambda c, t, m: (m == H) & (eye(ctr(c, t)) >= 22), 11500)
    reduce(lambda c, t, m: m == B, 14500)
    low.vertex_groups.remove(low.vertex_groups["dec"])
    # lids join the head material; fresh unwrap; bake hero detail across
    me = low.data; head = np.array([p.material_index != B for p in me.polygons]); me.materials.clear()
    mats, imgs = [], {}
    for k in ("body", "head"):
        m = mat("lite_" + k, (1, 1, 1), .6); me.materials.append(m); mats.append(m)
        for t, sz in (("color", 2048 if k == "body" else 3072), ("normal", 2048 if k == "body" else 3072), ("rough", 1024)):
            im = bpy.data.images.new("%s_%s" % (k, t), sz, sz); im.colorspace_settings.name = "sRGB" if t == "color" else "Non-Color"; imgs[k, t] = im
    me.polygons.foreach_set("material_index", head.astype(int)); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    while len(me.uv_layers): me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap"); sc.tool_settings.mesh_select_mode = (False, False, True)
    for want in (False, True):
        bpy.ops.object.mode_set(mode="EDIT"); bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table()
        for f in bm.faces: f.select_set(False)
        for f in bm.faces:
            if bool(head[f.index]) == want: f.select_set(True)
        bmesh.update_edit_mesh(me); bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=.003, area_weight=.5); bpy.ops.object.mode_set(mode="OBJECT")
    for m in high.data.materials:
        b = m.node_tree.nodes["Principled BSDF"]
        for l in list(b.inputs["Metallic"].links): m.node_tree.links.remove(l)
        b.inputs["Metallic"].default_value = 0; b.inputs["Coat Weight"].default_value = 0
    strands = bpy.data.objects["HairStrands"]           # baked into the hair as well
    for o in sc.objects:
        if o not in (high, low, strands) and o.type == "MESH": o.hide_render = True
    sc.render.engine = "CYCLES"; p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "METAL"; p.get_devices()
    for d in p.devices: d.use = True
    sc.cycles.device = "GPU"; sc.cycles.samples = 4; sc.cycles.use_denoising = False
    only(low); high.select_set(True); strands.select_set(True); bpy.context.view_layer.objects.active = low
    for t, typ in (("color", "DIFFUSE"), ("normal", "NORMAL"), ("rough", "ROUGHNESS")):
        for k, m in zip(("body", "head"), mats):
            nt = m.node_tree; x = nt.nodes.get("BAKE") or nt.nodes.new("ShaderNodeTexImage"); x.name = "BAKE"; x.image = imgs[k, t]; nt.nodes.active = x
            for q in nt.nodes: q.select = q == x
        bpy.ops.object.bake(type=typ, pass_filter={"COLOR"}, use_selected_to_active=True, cage_extrusion=.005, max_ray_distance=.014, margin=8, use_clear=True)
        for k in ("body", "head"):
            im = imgs[k, t]; a = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(a); a = a.reshape(-1, 4)[:, :3]; im.pack(); print("baked", k, t, a.mean(0).round(3)); assert a.std() > .01
    for k, m in zip(("body", "head"), mats):
        nt = m.node_tree; nt.nodes.remove(nt.nodes["BAKE"]); N = Nodes(nt); bs = nt.nodes["Principled BSDF"]
        nt.links.new(N.n("ShaderNodeTexImage", image=imgs[k, "color"]), bs.inputs["Base Color"])
        sp = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(N.n("ShaderNodeTexImage", image=imgs[k, "rough"]), sp.inputs[0]); nt.links.new(sp.outputs[1], bs.inputs["Roughness"])
        nt.links.new(N.n("ShaderNodeNormalMap", ins={"Color": N.n("ShaderNodeTexImage", image=imgs[k, "normal"])}), bs.inputs["Normal"])
    # hand the light mesh the original's place on the skeleton
    bpy.data.objects.remove(high); bpy.data.objects.remove(src); low.data.transform(mw.inverted()); low.parent = arm; low.matrix_world = mw; low.name = "char1"
    low.modifiers.new("Armature", "ARMATURE").object = arm
    # hair: the strands are in the texture now, so keep only loose ones that stand clear of the surface
    hs = bpy.data.objects["HairStrands"]; hm = hs.data; n = len(hm.vertices); V = np.empty(n * 3); hm.vertices.foreach_get("co", V); V = V.reshape(-1, 18, 3)
    vi = np.empty(len(hm.loops), int); hm.loops.foreach_get("vertex_index", vi); lu = np.empty(len(vi) * 2); hm.uv_layers[0].data.foreach_get("uv", lu); U = np.zeros((n, 2)); U[vi] = lu.reshape(-1, 2); U = U.reshape(-1, 18, 2)
    vn = np.empty(n * 3); hm.vertex_normals.foreach_get("vector", vn); vn = vn.reshape(-1, 18, 3)
    tree = BVHTree.FromPolygons([mw @ v.co for v in low.data.vertices], [p.vertices[:] for p in low.data.polygons])
    H4 = np.array(hs.matrix_world); wv = V[:, ::2] @ H4[:3, :3].T + H4[:3, 3]; clear = np.zeros(wv.shape[:2])
    for i in range(len(wv)):
        for k in (4, 6, 8):
            q, nn, _, d = tree.find_nearest(Vector(wv[i, k])); clear[i, k] = d if (Vector(wv[i, k]) - q).dot(nn) > 0 else 0
    pick = np.where((clear[:, 8] > .0022) & (clear[:, 6] > .0010))[0]; pick = rng.permutation(pick)[:550]; print("loose strands kept", len(pick))
    V, U, vn = V[pick].reshape(-1, 9, 2, 3), U[pick], vn[pick]; mid = V.mean(2, keepdims=True); V = (mid + (V - mid) * 1.15).reshape(-1, 3)
    F = [(18 * i + 2 * k, 18 * i + 2 * k + 1, 18 * i + 2 * k + 3, 18 * i + 2 * k + 2) for i in range(len(pick)) for k in range(8)]
    hmat, w = hm.materials[0], hs.matrix_world.copy(); bpy.data.objects.remove(hs); o = obj("HairStrands", V, F, [hmat], uv=U.reshape(-1, 2)); o.matrix_world = w
    o.data.normals_split_custom_set_from_vertices(vn.reshape(-1, 3).tolist()); to_head(o, arm)
    ed = bpy.data.objects["EyeDetails"]; only(ed); m = ed.modifiers.new("d", "DECIMATE"); m.ratio = .22; bpy.ops.object.modifier_apply(modifier="d")
    for side, E in EYES.items():
        old = bpy.data.objects[side + "Eye"]; im = next(x.image for x in old.data.materials[0].node_tree.nodes if x.type == "TEX_IMAGE"); im.scale(1024, 1024); im.pack()
        bpy.data.objects.remove(old); e = make_eye(side, E, arm, 20, 28, im); e.name = side + "Eye"
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "4_lite.blend"))
    d = os.path.join(ROOT, "assets", "zombies", "hoodie_premium"); os.makedirs(d, exist_ok=True); dst = os.path.join(d, "hoodie_premium_rigged.glb")
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_animations=False, export_image_format="JPEG", export_jpeg_quality=90, export_yup=True)
    print("EXPORTED", dst, round(os.path.getsize(dst) / 1e6, 1), "MB")


{"geo": geo, "bake": bake, "hair": hair, "lite": lite}[STAGE]()
