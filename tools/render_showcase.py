"""Cycles showcase renders of the zombie rigs. Run from the project root:

  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/render_showcase.py -- <shot> [--preview]

Shots: horde, trio, portrait:<name>, detail:<name>, sequence, rigs:std, rigs:wild,
       wire, clip (frames for the movement clip; add --frame N for one frame)
Output: renders/showcase/. Character frame: faces -Y, left = +X, up = +Z.
"""
import bpy, math, os, sys
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Z = os.path.join(ROOT, "assets", "zombies")
OUT = os.path.join(ROOT, "renders", "showcase")
STD = ["office_worker", "nurse", "builder", "hoodie_teen", "farmer"]
WILD = ["one_arm", "legless", "bloated_giant", "lanky_stalker", "mutant_arm"]
argv = sys.argv[sys.argv.index("--") + 1:]
SHOT = argv[0]
PREVIEW = "--preview" in argv
FRAME = int(argv[argv.index("--frame") + 1]) if "--frame" in argv else None
AX = {"x": Vector((1, 0, 0)), "y": Vector((0, 1, 0)), "z": Vector((0, 0, 1))}


# ---------- scene basics ----------
def setup(w, h, samples=160):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    sc.cycles.device = "GPU"
    sc.cycles.samples = 24 if PREVIEW else samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.use_denoising = True
    sc.cycles.transparent_max_bounces = 24
    sc.cycles.volume_bounces = 1
    k = 0.4 if PREVIEW else 1.0
    sc.render.resolution_x, sc.render.resolution_y = int(w * k), int(h * k)
    sc.view_settings.view_transform = "AgX"
    for look in ("AgX - Medium High Contrast", "Medium High Contrast"):
        try:
            sc.view_settings.look = look
            break
        except TypeError:
            pass
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.012, 0.016, 0.03, 1)
    bg.inputs[1].default_value = 1.0
    return sc


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def ground(size=300):
    bpy.ops.mesh.primitive_plane_add(size=size)
    g = bpy.context.object
    m = bpy.data.materials.new("ground")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    n1 = nt.nodes.new("ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = 1.2; n1.inputs["Detail"].default_value = 8
    n2 = nt.nodes.new("ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = 45; n2.inputs["Detail"].default_value = 10
    r1 = nt.nodes.new("ShaderNodeValToRGB")
    r1.color_ramp.elements[0].position = 0.42; r1.color_ramp.elements[0].color = (0.08, 0.08, 0.08, 1)
    r1.color_ramp.elements[1].position = 0.6; r1.color_ramp.elements[1].color = (0.7, 0.7, 0.7, 1)
    nt.links.new(n1.outputs["Fac"], r1.inputs["Fac"])
    nt.links.new(r1.outputs["Color"], b.inputs["Roughness"])
    r2 = nt.nodes.new("ShaderNodeValToRGB")
    r2.color_ramp.elements[0].color = (0.012, 0.011, 0.010, 1); r2.color_ramp.elements[1].color = (0.06, 0.052, 0.045, 1)
    nt.links.new(n2.outputs["Fac"], r2.inputs["Fac"])
    nt.links.new(r2.outputs["Color"], b.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.35
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    g.data.materials.append(m)
    return g


def fog(density=0.025, size=300, height=14):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, height / 2 - 0.01))
    c = bpy.context.object
    c.scale = (size, size, height)
    m = bpy.data.materials.new("fog")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    v = nt.nodes.new("ShaderNodeVolumePrincipled")
    v.inputs["Density"].default_value = density
    v.inputs["Anisotropy"].default_value = 0.55
    v.inputs["Color"].default_value = (0.8, 0.85, 1, 1)
    nt.links.new(v.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
    c.data.materials.append(m)
    c.visible_shadow = False
    return c


def look_at(o, target):
    o.rotation_euler = (Vector(target) - o.location).to_track_quat("-Z", "Y").to_euler()


def light(kind, loc, target, power, color=(1, 1, 1), size=0.5, spot_deg=50):
    d = bpy.data.lights.new(kind, kind)
    d.energy = power
    d.color = color
    if kind == "SPOT":
        d.spot_size = math.radians(spot_deg); d.spot_blend = 0.4; d.shadow_soft_size = size
    elif kind == "AREA":
        d.size = size
    o = link(bpy.data.objects.new(kind, d))
    o.location = loc
    look_at(o, target)
    return o


def camera(loc, target, lens=50, fstop=None, focus=None, sensor=36):
    d = bpy.data.cameras.new("cam")
    d.lens = lens; d.sensor_width = sensor
    o = link(bpy.data.objects.new("cam", d))
    o.location = loc
    look_at(o, target)
    if fstop:
        d.dof.use_dof = True
        d.dof.aperture_fstop = fstop
        d.dof.focus_distance = (Vector(focus if focus is not None else target) - Vector(loc)).length
    bpy.context.scene.camera = o
    return o


def render(name):
    os.makedirs(OUT, exist_ok=True)
    sc = bpy.context.scene
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = os.path.join(OUT, ("preview_" if PREVIEW else "") + name + ".png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED", sc.render.filepath)


# ---------- characters ----------
def load(name, loc=(0, 0, 0), yaw=0.0):
    before = set(bpy.data.objects)
    path = os.path.join(Z, name, name + "_rigged.glb")
    if name.startswith("qt_"):   # quality-test models
        path = os.path.join(Z, "_quality_test", name[3:] + "_rigged.glb")
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    junk = [o for o in new if o.type == "MESH" and o.parent is None]
    arm = next(o for o in new if o.type == "ARMATURE")
    mesh = max((o for o in new if o.type == "MESH" and o not in junk), key=lambda o: len(o.data.vertices))
    new = [o for o in new if o not in junk]
    for o in junk:
        bpy.data.objects.remove(o)
    if arm.animation_data:
        arm.animation_data_clear()
    # Blender's glTF importer misplaces meshes parented to a joint when the armature is scaled (it cancels only
    # scale x bone length). The file itself is right, so undo the leftover offset here.
    bpy.context.view_layer.update()
    for o in new:
        if o.parent == arm and o.parent_type == "BONE":
            b = arm.data.bones[o.parent_bone]
            mw = o.matrix_world.copy()
            mw.translation -= arm.matrix_world.to_3x3() @ (b.tail_local - b.head_local) * (1 - arm.scale.x)
            o.matrix_world = mw
    bpy.context.view_layer.update()
    arm.rotation_mode = "XYZ"
    arm.location = loc
    arm.rotation_euler = (0, 0, math.radians(yaw))
    arm["zname"] = name
    arm["mesh"] = mesh.name
    for sl in mesh.material_slots:       # premium head: light skin translucency (render only, glTF cannot carry it)
        if sl.material and sl.material.name.split(".")[0] == "head":
            b = sl.material.node_tree.nodes["Principled BSDF"]
            b.inputs["Subsurface Weight"].default_value = 0.12
            b.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.2)
            b.inputs["Subsurface Scale"].default_value = 0.004
    return arm


def mesh_of(arm):
    return bpy.data.objects[arm["mesh"]]


def rot(arm, bone, axis, deg):
    """Rotate a pose bone about a character-frame axis through its head."""
    pb = arm.pose.bones.get(bone)
    if pb is None or not deg:
        return
    bpy.context.view_layer.update()
    m = pb.matrix.copy()
    h = m.to_translation()
    pb.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, AX[axis]) @ Matrix.Translation(-h) @ m
    bpy.context.view_layer.update()


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)


def drop_to_ground(arm):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    e = mesh_of(arm).evaluated_get(dg)
    mw = e.matrix_world
    zmin = min((mw @ v.co).z for v in e.data.vertices)
    arm.location.z -= zmin
    bpy.context.view_layer.update()


def head_pos(arm, bone="Head", up=0.08):
    bpy.context.view_layer.update()
    return arm.matrix_world @ arm.pose.bones[bone].head + Vector((0, 0, up))


def shamble(arm, ph, reach=(1.0, 0.6), lean=1.0, loll=1.0):
    """Parametric zombie gait pose. ph = phase (radians); reach = (left, right) arm reach 0..1."""
    reset_pose(arm)
    s, c = math.sin(ph), math.cos(ph)
    rot(arm, "Hips", "x", 7 * lean); rot(arm, "Hips", "z", 7 * s); rot(arm, "Hips", "y", 3 * s)
    rot(arm, "Spine02", "x", 6 * lean)
    rot(arm, "Spine01", "x", 9 * lean); rot(arm, "Spine01", "z", -10 * s); rot(arm, "Spine01", "y", -5 * s)
    rot(arm, "neck", "x", -8 * lean)
    rot(arm, "Head", "x", -6 * lean); rot(arm, "Head", "y", 14 * loll); rot(arm, "Head", "z", 8 * loll * c)
    rot(arm, "LeftUpLeg", "x", -6 - 24 * s); rot(arm, "LeftLeg", "x", 10 + 32 * max(0.0, c))
    rot(arm, "RightUpLeg", "x", -6 + 24 * s); rot(arm, "RightLeg", "x", 10 + 32 * max(0.0, -c))
    rot(arm, "LeftFoot", "x", -8 * max(0.0, c)); rot(arm, "RightFoot", "x", -8 * max(0.0, -c))
    for side, sg, r in (("Left", 1, reach[0]), ("Right", -1, reach[1])):
        down = 78 * (1 - r) + 8 * r          # arm lowered from the T-pose
        fwd = 82 * r + 12 * s * sg * (1 - r)  # arm swung forward
        rot(arm, side + "Shoulder", "y", sg * 8)
        rot(arm, side + "Arm", "y", sg * down)
        rot(arm, side + "Arm", "z", -sg * fwd)
        rot(arm, side + "ForeArm", "z", -sg * (22 - 14 * r)); rot(arm, side + "ForeArm", "x", -12 * r)
        rot(arm, side + "Hand", "x", 25 * r)
    drop_to_ground(arm)


def crawl(arm, ph=0.0):
    """Legless: dragging itself along on its arms."""
    reset_pose(arm)
    s = math.sin(ph)
    rot(arm, "Spine01", "x", -14); rot(arm, "Spine", "x", -12)
    rot(arm, "neck", "x", -22); rot(arm, "Head", "x", -24); rot(arm, "Head", "y", 10)
    for side, sg, k in (("Left", 1, s), ("Right", -1, -s)):
        rot(arm, side + "Arm", "y", -sg * (38 + 22 * k))   # reach up past the head
        rot(arm, side + "Arm", "z", -sg * 28)
        rot(arm, side + "ForeArm", "z", -sg * (48 - 30 * k))
        rot(arm, side + "Hand", "x", 30)
    e = arm.rotation_euler
    arm.rotation_euler = (math.radians(58), e.y, e.z)
    drop_to_ground(arm)


STYLE = {  # per-zombie gait flavour: reach, lean, loll
    "office_worker": ((1.0, 0.75), 1.0, 1.0), "nurse": ((0.15, 0.9), 0.8, 1.4), "builder": ((0.55, 0.3), 1.2, 0.6),
    "hoodie_teen": ((0.9, 1.0), 1.3, 0.8), "farmer": ((0.2, 0.1), 1.6, 1.2), "one_arm": ((0.0, 0.95), 1.1, 1.0),
    "bloated_giant": ((0.45, 0.35), 0.4, 0.5), "lanky_stalker": ((0.75, 0.9), 1.5, 1.2), "mutant_arm": ((0.5, 0.35), 1.2, 0.8),
}


def pose(arm, ph):
    n = arm["zname"]
    if n == "legless":
        crawl(arm, ph)
    else:
        r, l, lo = STYLE[n]
        shamble(arm, ph, r, l, lo)


# ---------- shots ----------
def shot_horde():
    setup(2560, 1280, 220)
    ground(); fog(0.007)
    spots = {"legless": (0.25, -3.3, 0, 0.0), "hoodie_teen": (-1.0, -1.5, 8, 0.6), "one_arm": (0.95, -1.0, -6, 2.4),
             "office_worker": (-0.1, 0.9, 0, 4.0), "nurse": (-2.3, 0.1, 12, 1.5), "builder": (2.5, 0.0, -10, 5.1),
             "mutant_arm": (-3.9, 1.4, 16, 3.0), "farmer": (4.0, 1.6, -16, 0.9),
             "bloated_giant": (-1.7, 3.0, 5, 2.0), "lanky_stalker": (1.7, 3.2, -5, 4.4)}
    arms = {}
    for n, (x, y, yaw, ph) in spots.items():
        arms[n] = load(n, (x, y, 0), yaw)
        pose(arms[n], ph)
    light("SPOT", (1.5, 11, 6.5), (0, 0, 1.2), 11000, (0.62, 0.76, 1.0), 0.25, 70)      # rim through the fog
    light("AREA", (-6, -5, 3.2), (0, 0, 1.2), 900, (1.0, 0.62, 0.36), 3.0)               # warm key
    light("AREA", (6, -3, 1.0), (0, 0, 1.0), 160, (0.5, 0.7, 1.0), 4.0)                  # cool fill
    f = head_pos(arms["one_arm"])
    camera((0.35, -8.2, 0.85), (0.1, 0, 1.25), lens=38, fstop=2.2, focus=f)
    render("01_horde")


def shot_trio():
    setup(2000, 2000, 220)
    ground(); fog(0.009)
    g = load("bloated_giant", (-1.15, 0.6, 0), 12); pose(g, 2.0)
    l = load("lanky_stalker", (1.1, 0.9, 0), -14); pose(l, 4.4)
    m = load("mutant_arm", (0.1, -0.9, 0), 4); pose(m, 0.9)
    light("SPOT", (0.5, 7, 5.5), (0, 0, 1.4), 10000, (1.0, 0.22, 0.12), 0.2, 75)        # red backlight
    light("AREA", (-4.5, -3.5, 0.6), (0, 0, 1.3), 520, (0.55, 0.8, 1.0), 2.0)            # cold underlight
    light("AREA", (4, -2, 4), (0, 0, 1.3), 140, (1, 0.8, 0.6), 3.0)
    camera((0.45, -4.9, 0.3), (0.0, 0, 1.2), lens=40, fstop=2.8, focus=head_pos(m))
    render("02_trio_low_angle")


def shot_portrait(name):
    setup(1600, 1600, 200)
    ground(20)
    a = load(name)
    if name == "legless":
        reset_pose(a); rot(a, "Head", "z", 18); rot(a, "Head", "y", 8)
        for sd, sg in (("Left", 1), ("Right", -1)):
            rot(a, sd + "Arm", "y", sg * 55); rot(a, sd + "ForeArm", "z", -sg * 30)
        drop_to_ground(a)
    else:
        r, l, lo = STYLE.get(name, STYLE["hoodie_teen"])
        shamble(a, 1.1, (r[0] * 0.5, r[1] * 0.5), l * 0.7, lo)
        rot(a, "Head", "z", 16)
    hp = head_pos(a, up=0.0)
    hb = a.pose.bones["Head"]
    hl = ((a.matrix_world @ a.pose.bones["head_end"].head) - (a.matrix_world @ hb.head)).length
    c = hp + Vector((0, 0, hl * 0.48))
    ff = a.matrix_world @ a.pose.bones["headfront"].head
    fwd = (ff - (a.matrix_world @ hb.head)); fwd.z = 0; fwd.normalize()
    side = Vector((-fwd.y, fwd.x, 0))
    dist = max(0.9, hl * 5.6)
    cam_loc = c + fwd * dist * 0.93 + side * dist * 0.36 + Vector((0, 0, -0.03))
    light("AREA", c + fwd * 0.5 - side * 1.5 + Vector((0, 0, 0.7)), c, 70, (1.0, 0.78, 0.6), 0.35)   # hard side key
    light("SPOT", c - fwd * 2.2 + side * 1.4 + Vector((0, 0, 1.0)), c, 1500, (0.45, 0.7, 1.0), 0.05, 45)  # rim
    light("AREA", c + fwd * 1.5 + side * 1.6 + Vector((0, 0, -0.5)), c, 14, (0.5, 0.65, 1.0), 1.5)     # faint fill
    camera(cam_loc, c - Vector((0, 0, hl * 0.25)), lens=90, fstop=2.8, focus=c + fwd * hl * 0.42)
    render("portrait_" + name)


DETAIL = {  # bone to aim at, offset along (fwd, side, up), distance
    "builder": ("Spine01", 0.0, 0.55), "nurse": ("Spine01", 0.0, 0.5), "bloated_giant": ("Spine02", -0.05, 0.9),
    "mutant_arm": ("RightForeArm", 0.0, 0.7), "farmer": ("Spine", 0.0, 0.5), "lanky_stalker": ("Spine01", 0.0, 0.5),
    "one_arm": ("LeftArm", 0.0, 0.42), "hoodie_teen": ("Spine", 0.02, 0.5), "office_worker": ("Spine", 0.0, 0.5),
    "legless": ("Hips", -0.05, 0.5),
}


def shot_detail(name):
    setup(2000, 1250, 200)
    ground(20)
    a = load(name)
    bone, up, dist = DETAIL[name]
    bpy.context.view_layer.update()
    t = a.matrix_world @ a.pose.bones[bone].head + Vector((0, 0, up))
    m = mesh_of(a)
    front = min((m.matrix_world @ v.co).y for v in m.data.vertices if abs((m.matrix_world @ v.co).z - t.z) < 0.08
                and abs((m.matrix_world @ v.co).x - t.x) < 0.12)
    surf = Vector((t.x, front, t.z))
    dist *= 3.0
    cam_loc = surf + Vector((0.32 * dist, -dist, 0.12 * dist))
    light("AREA", surf + Vector((-1.1, -0.35, 0.5)), surf, 45, (1.0, 0.85, 0.7), 0.25)     # raking key
    light("AREA", surf + Vector((1.2, -0.5, -0.2)), surf, 5, (0.5, 0.7, 1.0), 1.0)
    light("SPOT", surf + Vector((0.8, 2.0, 1.2)), surf, 700, (0.5, 0.7, 1.0), 0.05, 50)
    camera(cam_loc, surf, lens=100, fstop=4.0, focus=surf)
    render("detail_" + name)


def shot_sequence():
    setup(2800, 1100, 200)
    ground(); fog(0.004)
    n = 6
    for i in range(n):
        a = load("office_worker", (-3.4 + i * 1.36, 0, 0), 90)   # walking toward +X, seen side-on
        shamble(a, i * 2 * math.pi / n, (1.0, 0.75), 1.0, 1.0)
    light("AREA", (-2, -6, 4), (0, 0, 1), 1400, (1.0, 0.8, 0.62), 3.0)
    light("SPOT", (7, 6, 4.5), (0, 0, 1.1), 7000, (0.55, 0.75, 1.0), 0.15, 70)
    light("AREA", (4, -5, 0.6), (0, 0, 1), 120, (0.5, 0.7, 1.0), 3.0)
    camera((0, -9.5, 1.15), (0, 0, 0.95), lens=41, fstop=8, focus=(0, 0, 1))
    render("03_gait_sequence")


def xray_material():
    m = bpy.data.materials.new("xray")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    lw = nt.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.22
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (0.25, 0.6, 1.0, 1); em.inputs["Strength"].default_value = 1.6
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lw.outputs["Facing"], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    return m


def emit_material(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color, 1); em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    return m


def skeleton_geo(arm, stick_mat, joint_mat, r=0.012):
    bpy.context.view_layer.update()
    mw = arm.matrix_world
    pbs = list(arm.pose.bones)
    verts = [mw @ pb.head for pb in pbs]
    idx = {pb.name: i for i, pb in enumerate(pbs)}
    edges = [(idx[pb.parent.name], idx[pb.name]) for pb in pbs if pb.parent]
    me = bpy.data.meshes.new("skel")
    me.from_pydata(verts, edges, [])
    o = link(bpy.data.objects.new("skel", me))
    o.modifiers.new("skin", "SKIN")
    for sv in me.skin_vertices[0].data:
        sv.radius = (r, r)
    o.modifiers.new("sub", "SUBSURF").levels = 1
    me.materials.append(stick_mat)
    for v in verts:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r * 2.1, location=v, segments=16, ring_count=8)
        bpy.context.object.data.materials.append(joint_mat)


def shot_rigs(which):
    names = STD if which == "std" else WILD
    setup(3000, 1300, 160)
    bpy.context.scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.006, 0.012, 1)
    xm = xray_material()
    stick = emit_material("stick", (1.0, 0.45, 0.08), 6)
    joint = emit_material("joint", (1.0, 0.9, 0.6), 12)
    xs = {"std": [-4.0, -2.0, 0, 2.0, 4.0], "wild": [-4.3, -2.6, -0.6, 1.9, 4.2]}[which]
    for n, x in zip(names, xs):
        a = load(n, (x, 0, 0))
        m = mesh_of(a)
        for i in range(len(m.material_slots)):
            m.material_slots[i].material = xm
        m.visible_shadow = False
        skeleton_geo(a, stick, joint)
    camera((0, -30, 1.1), (0, 0, 1.1), lens=90)
    render("04_rigs_standard" if which == "std" else "05_rigs_wildcards")


def clay_wire_material():
    m = bpy.data.materials.new("claywire")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.55
    w = nt.nodes.new("ShaderNodeWireframe"); w.use_pixel_size = True; w.inputs["Size"].default_value = 0.9
    mixc = nt.nodes.new("ShaderNodeMix"); mixc.data_type = "RGBA"
    mixc.inputs["A"].default_value = (0.42, 0.40, 0.38, 1); mixc.inputs["B"].default_value = (0.01, 0.01, 0.012, 1)
    nt.links.new(w.outputs["Fac"], mixc.inputs["Factor"])
    nt.links.new(mixc.outputs["Result"], b.inputs["Base Color"])
    return m


def shot_wire():
    setup(3000, 1300, 160)
    ground()
    cm = clay_wire_material()
    names = ["hoodie_teen", "legless", "bloated_giant", "mutant_arm"]
    xs = [-3.3, -1.5, 0.6, 3.0]
    for n, x in zip(names, xs):
        a = load(n, (x, 0, 0))
        m = mesh_of(a)
        for i in range(len(m.material_slots)):
            m.material_slots[i].material = cm
    light("AREA", (-5, -7, 6), (0, 0, 1), 3000, (1, 0.95, 0.9), 5.0)
    light("AREA", (7, -4, 2), (0, 0, 1), 500, (0.7, 0.85, 1.0), 5.0)
    light("SPOT", (0, 8, 6), (0, 0, 1), 9000, (0.6, 0.8, 1.0), 0.3, 80)
    camera((0, -30, 1.25), (-0.1, 0, 1.05), lens=125)
    render("06_mesh_wireframe")


def shot_wirehead(name="farmer"):
    setup(1600, 1600, 160)
    ground(20)
    a = load(name)
    m = mesh_of(a)
    cm = clay_wire_material()
    for i in range(len(m.material_slots)):
        m.material_slots[i].material = cm
    c = head_pos(a, up=0.11)
    light("AREA", c + Vector((-1.2, -1.0, 0.8)), c, 60, (1, 0.95, 0.9), 0.6)
    light("AREA", c + Vector((1.4, -0.6, 0.0)), c, 10, (0.7, 0.85, 1.0), 1.0)
    light("SPOT", c + Vector((0.8, 2.0, 0.8)), c, 800, (0.6, 0.8, 1.0), 0.05, 45)
    camera(c + Vector((0.32, -0.95, 0.02)), c, lens=85, fstop=4, focus=c + Vector((0, -0.1, 0)))
    render("07_mesh_wireframe_head_" + name)


def shot_clip():
    """Four zombies shambling on the spot while the camera orbits. 96 frames, loops."""
    setup(1280, 720, 72)
    ground(); fog(0.007)
    cast = [("hoodie_teen", (-1.5, 0.3), 0.0), ("one_arm", (0.0, -0.5), 2.1), ("mutant_arm", (1.5, 0.3), 4.0), ("legless", (0.1, -2.1), 1.0)]
    arms = [(load(n, (x, y, 0)), ph) for n, (x, y), ph in cast]
    light("SPOT", (1.5, 9, 6), (0, 0, 1.2), 9000, (0.62, 0.76, 1.0), 0.25, 70)
    light("AREA", (-5, -5, 3), (0, 0, 1.2), 700, (1.0, 0.62, 0.36), 3.0)
    light("AREA", (5, -3, 1), (0, 0, 1.0), 120, (0.5, 0.7, 1.0), 4.0)
    total = 96
    frames = [FRAME] if FRAME is not None else range(total)
    d = os.path.join(OUT, "clip_frames")
    os.makedirs(d, exist_ok=True)
    for f in frames:
        out = os.path.join(d, "%s%03d.png" % ("preview_" if PREVIEW else "f", f))
        if os.path.exists(out) and not PREVIEW:
            continue
        t = f / total
        for a, ph in arms:
            e = a.rotation_euler; a.rotation_euler = (0, e.y, e.z); a.location.z = 0
            pose(a, ph + 4 * math.pi * t)       # two gait cycles
        ang = math.radians(-90 + 26 * math.sin(2 * math.pi * t))
        loc = (6.4 * math.cos(ang), 6.4 * math.sin(ang) - 0.6, 1.0 + 0.25 * math.cos(2 * math.pi * t))
        if bpy.context.scene.camera:
            bpy.data.objects.remove(bpy.context.scene.camera)
        camera(loc, (0, -0.6, 1.0), lens=42, fstop=2.8, focus=head_pos(arms[1][0]))
        bpy.context.scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        print("RENDERED", out)


def shot_face(name, angle=22):
    """Tight, full-frame face close-up, sharp across the face, to judge mesh and texture quality."""
    setup(2000, 2000, 256)
    ground(20)
    a = load(name)
    bpy.context.view_layer.update()
    mw = a.matrix_world
    hb = mw @ a.pose.bones["Head"].head
    hl = ((mw @ a.pose.bones["head_end"].head) - hb).length
    fwd = (mw @ a.pose.bones["headfront"].head) - hb; fwd.z = 0; fwd.normalize()
    side = Vector((-fwd.y, fwd.x, 0))
    c = hb + Vector((0, 0, hl * 0.47))
    # face surface point straight ahead of the head centre
    m = mesh_of(a)
    pts = [m.matrix_world @ v.co for v in m.data.vertices]
    near = [p for p in pts if abs(p.z - c.z) < hl * 0.12 and abs((p - c).dot(side)) < hl * 0.12]
    surf = c + fwd * max((p - c).dot(fwd) for p in near)
    th = math.radians(angle)
    d = hl * 3.6
    cam_loc = surf + (fwd * math.cos(th) + side * math.sin(th)) * d + Vector((0, 0, hl * 0.05))
    light("AREA", surf + fwd * 0.9 - side * 0.9 + Vector((0, 0, 0.55)), surf, 55, (1.0, 0.86, 0.72), 0.5)   # key
    light("AREA", surf + fwd * 1.0 + side * 1.3 + Vector((0, 0, -0.1)), surf, 9, (0.6, 0.75, 1.0), 1.2)     # fill
    light("SPOT", c - fwd * 2.0 + side * 1.2 + Vector((0, 0, 0.9)), c, 1200, (0.45, 0.7, 1.0), 0.05, 45)    # rim
    camera(cam_loc, surf - fwd * hl * 0.25, lens=100, fstop=6.3, focus=surf)
    render("face_" + name)


def shot_eyes(name):
    """Macro across both eyes."""
    setup(2400, 1200, 256)
    a = load(name)
    c = Vector((0.0, -0.092, 1.603))
    light("AREA", c + Vector((-0.8, -0.9, 0.5)), c, 40, (1.0, 0.86, 0.72), 0.35)
    light("AREA", c + Vector((1.2, -0.9, -0.1)), c, 8, (0.6, 0.75, 1.0), 1.0)
    light("SPOT", c + Vector((0.9, 2.0, 0.9)), c, 1000, (0.45, 0.7, 1.0), 0.05, 45)
    camera(c + Vector((0.16, -0.62, 0.02)), c, lens=135, fstop=11, focus=c)
    render("eyes_" + name)


kind, _, arg = SHOT.partition(":")
{"horde": shot_horde, "trio": shot_trio, "sequence": shot_sequence, "wire": shot_wire, "clip": shot_clip,
 "portrait": lambda: shot_portrait(arg), "face": lambda: shot_face(arg), "eyes": lambda: shot_eyes(arg), "detail": lambda: shot_detail(arg),
 "rigs": lambda: shot_rigs(arg), "wirehead": lambda: shot_wirehead(arg or "farmer")}[kind]()
