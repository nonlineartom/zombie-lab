"""Blender (headless) fixes for the non-standard zombies. Run from the project root:

  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/fix_wild_rigs.py

legless: Meshy's humanoid auto-rig invents leg bones inside the torn waist.
         Delete the 8 leg bones and fold their weights into Hips -> 16 joints.
one_arm: Meshy's auto-rig refuses the model. Borrow the office_worker armature,
         fit it to the mesh, drop the forearm and hand on the missing side,
         and skin with Blender's automatic weights -> 22 joints.
Also renders a posed preview of each result to check the skinning.
"""
import bpy, math, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Z = os.path.join(ROOT, "assets", "zombies")
LEGS = [s + b for s in ("Left", "Right") for b in ("UpLeg", "Leg", "Foot", "ToeBase")]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    junk = [o for o in new if o.type == "MESH" and o.parent is None and o.name.startswith("Icosphere")]
    new = [o for o in new if o not in junk]
    for o in junk:  # importer's bone-shape helper
        bpy.data.objects.remove(o)
    arm = next((o for o in new if o.type == "ARMATURE"), None)
    mesh = next(o for o in new if o.type == "MESH")
    return arm, mesh


def select(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def merge_group(mesh, src, dst):
    vg_s, vg_d = mesh.vertex_groups.get(src), mesh.vertex_groups.get(dst)
    if not vg_s:
        return
    if not vg_d:
        vg_d = mesh.vertex_groups.new(name=dst)
    for v in mesh.data.vertices:
        for g in v.groups:
            if g.group == vg_s.index and g.weight > 0:
                vg_d.add([v.index], g.weight, "ADD")
    mesh.vertex_groups.remove(vg_s)


def remove_bones(arm, mesh, names, into):
    for n in names:
        merge_group(mesh, n, into)
    select(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for n in names:
        eb = arm.data.edit_bones.get(n)
        if eb:
            arm.data.edit_bones.remove(eb)
    bpy.ops.object.mode_set(mode="OBJECT")


def export(arm, mesh, path):
    if arm.animation_data:
        arm.animation_data_clear()
    select(arm, mesh)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True,
                              export_animations=False, export_skins=True, export_yup=True)
    print("EXPORTED", os.path.relpath(path, ROOT), len(arm.data.bones), "bones")


def preview(arm, mesh, pose, path):
    """Pose a few joints and render front view, to eyeball the skinning."""
    for name, (axis, deg) in pose.items():
        pb = arm.pose.bones.get(name)
        if pb:
            pb.rotation_mode = "XYZ"
            setattr(pb.rotation_euler, axis, math.radians(deg))
    bpy.context.view_layer.update()
    vs = [mesh.matrix_world @ v.co for v in mesh.data.vertices]
    h = max(v.z for v in vs)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    bpy.context.scene.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(h, 1.9) * 1.25
    cam.location = (0, -6, h / 2)
    cam.rotation_euler = (math.radians(90), 0, 0)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4
    sun.rotation_euler = (math.radians(60), 0, math.radians(20))
    bpy.context.scene.collection.objects.link(sun)
    sc = bpy.context.scene
    sc.camera = cam
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.25, 0.25, 0.25)
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [
        e.identifier for e in type(sc.render).bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    sc.render.resolution_x = sc.render.resolution_y = 700
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for pb in arm.pose.bones:
        pb.rotation_euler = (0, 0, 0)


def fix_legless():
    reset()
    d = os.path.join(Z, "legless")
    src = os.path.join(d, "legless_rigged_meshy24.glb")
    if not os.path.exists(src):
        os.rename(os.path.join(d, "legless_rigged.glb"), src)
    arm, mesh = load(src)
    remove_bones(arm, mesh, LEGS, "Hips")
    export(arm, mesh, os.path.join(d, "legless_rigged.glb"))
    preview(arm, mesh, {"LeftForeArm": ("z", 70), "RightArm": ("z", -60), "Spine01": ("x", 35), "Head": ("z", 40)},
            os.path.join(d, "legless_posed_check.png"))


def fix_one_arm(height=1.78):
    reset()
    d = os.path.join(Z, "one_arm")
    _, mesh = load(os.path.join(d, "one_arm_static.glb"))
    select(mesh)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    co = [v.co for v in mesh.data.vertices]
    zmin, zmax = min(c.z for c in co), max(c.z for c in co)
    s = height / (zmax - zmin)
    # body centre line: middle of the head (top 6% of the body)
    head = [c.x for c in co if c.z > zmax - 0.06 * (zmax - zmin)]
    cx = (min(head) + max(head)) / 2
    for v in mesh.data.vertices:
        v.co = Vector(((v.co.x - cx) * s, v.co.y * s, (v.co.z - zmin) * s))
    co = [v.co for v in mesh.data.vertices]
    reach_l, reach_r = max(c.x for c in co), -min(c.x for c in co)  # +X is the character's left
    missing = "Left" if reach_l < reach_r else "Right"
    reach = max(reach_l, reach_r)
    print("one_arm reach left %.2f right %.2f -> missing %s" % (reach_l, reach_r, missing))

    arm, donor = load(os.path.join(Z, "office_worker", "office_worker_rigged.glb"))
    dco = [donor.matrix_world @ v.co for v in donor.data.vertices]
    d_h, d_reach = max(c.z for c in dco), max(c.x for c in dco)
    if arm.animation_data:
        arm.animation_data_clear()
    mw = donor.matrix_world.copy()
    donor.parent = None
    donor.matrix_world = mw
    for m in list(donor.modifiers):
        donor.modifiers.remove(m)
    select(arm, donor)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    select(arm)
    sz, sx = height / d_h, reach / d_reach
    ycen_m = sum(c.y for c in co) / len(co)
    bpy.ops.object.mode_set(mode="EDIT")
    ebs = arm.data.edit_bones
    ycen_a = ebs["Hips"].head.y
    for eb in ebs:
        for p in (eb.head, eb.tail):
            p.x *= sx
            p.y = (p.y - ycen_a) * sz + ycen_m
            p.z *= sz
    for n in (missing + "Hand", missing + "ForeArm"):
        ebs.remove(ebs[n])
    # shorten the stump bone so it ends inside the stump
    stump = ebs[missing + "Arm"]
    sign = 1 if missing == "Left" else -1
    tip = (reach_l if missing == "Left" else reach_r) - 0.02
    if sign * stump.tail.x > tip:
        f = max(0.2, (tip - sign * stump.head.x) / (sign * stump.tail.x - sign * stump.head.x))
        stump.tail = stump.head + (stump.tail - stump.head) * f
    bpy.ops.object.mode_set(mode="OBJECT")

    # Heat weighting fails on this mesh, so copy weights from the donor's
    # skin (fitted the same way as its armature) by nearest surface point.
    for v in donor.data.vertices:
        v.co = Vector((v.co.x * sx, (v.co.y - ycen_a) * sz + ycen_m, v.co.z * sz))
    select(mesh)
    dt = mesh.modifiers.new("wt", "DATA_TRANSFER")
    dt.object = donor
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"
    dt.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.datalayout_transfer(modifier="wt")
    bpy.ops.object.modifier_apply(modifier="wt")
    bpy.data.objects.remove(donor)
    for n in (missing + "Hand", missing + "ForeArm"):
        merge_group(mesh, n, missing + "Arm")
    mesh.parent = arm
    mesh.modifiers.new("Armature", "ARMATURE").object = arm
    deform = {b.name for b in arm.data.bones}
    weighted = sum(1 for v in mesh.data.vertices
                   if any(mesh.vertex_groups[g.group].name in deform and g.weight > 0 for g in v.groups))
    print("one_arm weighted verts %d / %d" % (weighted, len(mesh.data.vertices)))
    mesh.name = "char1"
    export(arm, mesh, os.path.join(d, "one_arm_rigged.glb"))
    other = "Right" if missing == "Left" else "Left"
    preview(arm, mesh, {other + "ForeArm": ("z", 70 if other == "Left" else -70), missing + "Arm": ("z", 50),
                        "LeftUpLeg": ("x", -50), "LeftLeg": ("x", 60), "Spine01": ("x", 20)},
            os.path.join(d, "one_arm_posed_check.png"))


fix_legless()
fix_one_arm()
