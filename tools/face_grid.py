"""Straight-on, flat-lit picture of a head, with its scale, for measuring eye sockets (web/src/gaze.ts).

  blender -b -P tools/face_grid.py -- OUT_DIR NAME=path.glb[:BONE[:cx,cy,half]] ...

Writes OUT_DIR/NAME.png and NAME.json: mm per pixel and the mm position (from the Head joint, x to the character's left, y up) of the picture's centre."""
import bpy, json, math, sys
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]; out = a[0]
for spec in a[1:]:
    name, rest = spec.split("=", 1); q = rest.split(":"); path = q[0]; bone = q[1] if len(q) > 1 and q[1] else "Head"
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=path)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE"); arm.animation_data_clear()
    for p in arm.pose.bones: p.matrix_basis.identity()
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.name.startswith("Icosphere"): bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    h = arm.matrix_world @ arm.data.bones[bone].head_local
    mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.find_armature())
    dg = bpy.context.evaluated_depsgraph_get(); V = [mesh.matrix_world @ v.co for v in mesh.evaluated_get(dg).data.vertices]
    if len(q) > 2: cx, cy, half = [float(x) / 1000 for x in q[2].split(",")]
    else:
        gi = {g.index for g in mesh.vertex_groups if g.name in (bone, "head_end", "headfront")}
        P = [V[v.index] for v in mesh.data.vertices if any(g.group in gi and g.weight > .5 for g in v.groups)] or [p for p in V if p.z > h.z]
        x0, x1, z0, z1 = min(p.x for p in P), max(p.x for p in P), min(p.z for p in P), max(p.z for p in P)
        cx, cy, half = (x0 + x1) / 2 - h.x, (z0 + z1) / 2 - h.z, max(x1 - x0, z1 - z0) / 2 * 1.02
    for m in bpy.data.materials:  # paint only: emission from the colour map
        nt = m.node_tree
        if not nt: continue
        b = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None); o = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if b and o and b.inputs["Base Color"].links:
            e = nt.nodes.new("ShaderNodeEmission"); nt.links.new(b.inputs["Base Color"].links[0].from_socket, e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0])
    sc = bpy.context.scene; cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 2 * half; cam.location = (h.x + cx, min(p.y for p in V) - 1, h.z + cy); cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.engine = "BLENDER_EEVEE_NEXT" if bpy.app.version < (5, 0) else "BLENDER_EEVEE"
    sc.view_settings.view_transform = "Standard"; sc.render.resolution_x = sc.render.resolution_y = 1000; sc.render.filepath = f"{out}/{name}.png"
    bpy.ops.render.render(write_still=True)
    json.dump(dict(mm_per_px=2 * half, cx=cx * 1000, cy=cy * 1000, verts=len(mesh.data.vertices)), open(f"{out}/{name}.json", "w"))
    print("FACE", name, round(cx * 1000), round(cy * 1000), round(half * 1000), "mm")
