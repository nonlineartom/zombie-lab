"""Portraits for the master lab, one per zombie: blender -b -P tools/cast_portraits.py -- OUT_DIR   Transparent PNG, three-quarter light, arms as rigged."""
import bpy, glob, math, os, sys
from mathutils import Vector
out = sys.argv[sys.argv.index("--") + 1]; os.makedirs(out, exist_ok=True)
for f in sorted(glob.glob("assets/zombies_fit/*/*_rigged.glb")):
    n = os.path.basename(f)[:-11]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.name.startswith("Icosphere"): bpy.data.objects.remove(o)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE"); arm.animation_data_clear()
    for p in arm.pose.bones: p.matrix_basis.identity()
    bpy.context.view_layer.update(); mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.find_armature())
    dg = bpy.context.evaluated_depsgraph_get(); V = [mesh.matrix_world @ v.co for v in mesh.evaluated_get(dg).data.vertices]; h = max(v.z for v in V)
    top = [v for v in V if v.z > .86 * h] if n != "two_heads" else [v for v in V if v.z > .8 * h]; cx = (min(v.x for v in top) + max(v.x for v in top)) / 2
    span = {"big_head": .66, "legless": .95, "half_crawler": .95, "ball": .72, "knuckle_brute": .8, "bloated_giant": .7, "mutant_arm": .8}.get(n, .46) * h
    sc = bpy.context.scene; c = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(c); sc.camera = c; c.data.lens = 85
    look = Vector((cx, 0, h - span * .5 + .02 * h)); d = span / 2 / math.tan(c.data.angle / 2) * 1.02; a = math.radians(-14); c.location = look + Vector((math.sin(a) * d, -math.cos(a) * d, .03 * h)); c.rotation_euler = (look - c.location).to_track_quat("-Z", "Y").to_euler()
    for e, r, col in ((3.4, (50, 0, -40), (1, .95, .86)), (1.0, (62, 0, 60), (.7, .82, 1)), (2.6, (-60, 0, 170), (.75, .9, 1))):
        s = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); s.data.energy = e; s.data.color = col; s.rotation_euler = [math.radians(x) for x in r]; sc.collection.objects.link(s)
    sc.world = bpy.data.worlds.new("w"); sc.world.color = (.05, .055, .06); sc.render.film_transparent = True; sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"
    sc.render.resolution_x = sc.render.resolution_y = 360; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.filepath = f"{out}/{n}.png"; bpy.ops.render.render(write_still=True); print("PORTRAIT", n)
