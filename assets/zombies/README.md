# Zombie render rigs (Meshy, 27 Dec 2026)

Five textured, skinned humanoid zombies for the view layer. Source assets: do not overwrite; work on copies.

| Name | Height (m) | Notes |
| --- | --- | --- |
| `office_worker` | 1.80 | lean, one bare foot |
| `nurse` | 1.68 | |
| `builder` | 1.85 | heavy build, widest torso (0.49 m deep) |
| `hoodie_teen` | 1.75 | |
| `farmer` | 1.72 | wellington boots |

Per folder: `<name>_rigged.glb` (use this), `<name>_rigged.fbx`, `<name>_static.glb` (unrigged original), `<name>_thumb.png`. `contact_sheet.jpg` shows all five.

## Measured facts (from the GLB files)

- T-pose bind, Y up, feet at Y = 0, metres. Scene root node is `Armature`.
- 30,000 triangles, one mesh, one skin, `JOINTS_0`/`WEIGHTS_0` present.
- One PBR material: base colour, metallic-roughness and normal maps embedded. About 12 MB each.
- The same 24-joint skeleton in every file, in this skin order:
  `Hips, Spine02, Spine01, Spine, neck, Head, head_end, headfront, LeftShoulder, LeftArm, LeftForeArm, LeftHand, RightShoulder, RightArm, RightForeArm, RightHand, LeftUpLeg, LeftLeg, LeftFoot, LeftToeBase, RightUpLeg, RightLeg, RightFoot, RightToeBase`
- No finger bones: each hand is a single rigid bone.
- Each GLB holds one animation, `Armature|clip0|baselayer`, which is a single-keyframe bind pose, not a cycle. Strip it in the working copy.

## Not checked

- Bone local axes and the spine order (`Spine02`/`Spine01`/`Spine`) have not been inspected; confirm before building the joint map.
- Skin weights have not been tested under deformation (bent knees, raised arms, prone poses).

## Regenerating

`python3 tools/meshy_zombies.py run [name ...]` (key in `.env`, task ids in `state.json`; about 35 credits per zombie).

## Wildcards: non-standard bodies (added 27 Dec 2026)

`contact_sheet_wild.jpg` shows all five. Same file layout and conventions as above unless noted.

| Name | Height (m) | Joints | What is non-standard |
| --- | --- | --- | --- |
| `one_arm` | 1.78 | 22 | Left arm ends in a shoulder stump: `LeftForeArm` and `LeftHand` do not exist. Mass and reach are lopsided (x from -0.88 to +0.27). |
| `legless` | 0.95 | 16 | No legs at all: skeleton is `Hips`, spine, neck/head and two full arms. Must locomote on its arms. |
| `bloated_giant` | 2.05 | 24 | Standard joint list, extreme proportions: 0.99 m deep belly, short thick legs. |
| `lanky_stalker` | 2.20 | 24 | Standard joint list, very long thin limbs, 2.24 m arm span, 0.29 m deep. |
| `mutant_arm` | 1.45 | 24 | Standard joint list, strongly asymmetric: one huge right arm, one withered left arm, spinal hump, 0.79 m deep. |

How the two amputees were made (`tools/fix_wild_rigs.py`, headless Blender):

- `legless`: Meshy's humanoid auto-rig invented eight leg bones inside the torn waist. They were deleted and their weights folded into `Hips`. Meshy's untouched 24-joint version is kept as `legless_rigged_meshy24.glb`; the FBX is also the untouched 24-joint version.
- `one_arm`: Meshy's auto-rig rejected the model ("pose estimation failed"). The `office_worker` armature was scaled to this body, the missing forearm and hand removed, and skin weights copied from the office worker by nearest surface. Joint positions are therefore a fit, not measured from this mesh: check them before deriving segment lengths. No FBX. Its `Armature` node has scale 1; the Meshy files use 0.01.
- Both were posed and rendered to confirm the skin follows the bones: `<name>_posed_check.png`.
- These two GLBs have no animation track; the three Meshy-rigged ones carry the same single-keyframe bind pose as the standard set.

Not checked: deformation of `bloated_giant`, `lanky_stalker` and `mutant_arm` under bending, and whether the mutant's bones sit sensibly inside its oversized arm.

## Premium head test: `_quality_test/D_premium_rigged.glb`

Hero version of the image-based hoodie zombie (`C_image4k_rigged.glb`, untouched). Same 24 joints, order, hierarchy and rest pose. About 491,000 triangles, 39 MB, no animation: for close-ups, not for the browser lab as it stands.

- `LeftEye` / `RightEye`: separate meshes parented to the `Head` joint, origin at the eyeball centre, so rotate the node to aim the gaze.
- `EyeDetails` (tear ducts, lashes) and `HairStrands` (144,000 triangles, can be dropped for speed) are also children of `Head`.
- The head has its own 4K colour, roughness and normal maps. Skin above the jaw is weighted fully to `Head`; the original auto-rig sheared the face when the head turned.
- Blender's glTF importer puts these `Head` children about 16 m away. The file is correct; `load()` in `tools/render_showcase.py` has the fix.
- Rebuild: `blender -b -P tools/premium_head.py -- geo`, then `bake`, then `hair`.

## Lab version: `hoodie_premium/hoodie_premium_rigged.glb`

Browser copy of the premium zombie: 42,457 triangles, 5.2 MB, same 24 joints, no animation. `sync-assets.mjs` picks it up from this folder with no code change. The hero's pores, wounds and hair strands are baked into its textures.

- It is a **skin only**. It has no physics body in `model/bodies`, so it appears with single-body controllers (scaled to the v1 mannequin) and not with controllers that list several bodies.
- `LeftEye`, `RightEye`, `EyeDetails` and `HairStrands` are plain meshes under the `Head` joint. Checked in three.js: they track the head correctly.
- Rebuild: `blender -b -P tools/premium_head.py -- lite` (after `geo`, `bake`, `hair`).
