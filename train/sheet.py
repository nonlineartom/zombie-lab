"""Contact sheets of a controller. It is run once, in the same world score.py uses, and the pictures are drawn afterwards from the recorded poses.

  .venv/bin/python sheet.py BUNDLE [--body NAME] [--style shambler] [--out ../evidence/sheets]
  .venv/bin/python sheet.py BUNDLE --limbs 0.3,1,1,1 --lean 0.3 --reach 0.7 --speed 0.9 --vigour 0.3 --lurch 0

With legs:     _walk.jpg   one full stride from the side and from the front, then the last steps up to the player
               _rise.jpg   getting up from face down and from face up
Without legs:  _crawl_side.jpg and _crawl_34.jpg   one full pull cycle; the camera stands still, so a planted hand must stay put in the picture
               _rise.jpg   turning over from its back
Every row of the real zombie (its own rig, skinned as in the browser) is followed by the physics shapes in the same poses: left limbs orange,
right limbs blue. Dots: that foot or hand is carrying weight. The floor grid is 0.5 m.
"""
from __future__ import annotations

import argparse
import io
import json
from pathlib import Path

import imageio.v2 as imageio
import mujoco
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from bodygen import accessor, read_glb
from rig_inspect import local
from score import SEED0, World, motors_at
from zlab.metrics import CHEST, DT, L_ARM, PELVIS, STYLES, crawl, debounce, pool_crawl, runs, toward_player, walking_mask

LEFT, RIGHT, TRUNK_C, HEAD_C = (0.95, 0.50, 0.12), (0.16, 0.46, 0.90), (0.62, 0.66, 0.60), (0.85, 0.83, 0.74)
# physics body -> bone, child bone that gives the bone's direction, rest direction of the body. As JOINT_MAP in web/src/skin.ts
BONES = {"pelvis": ("Hips", None, None), "chest": ("Spine02", "neck", (0, 0, 1)), "head": ("neck", "head_end", (0, 0, 1))}
for _s, _S in (("l", "Left"), ("r", "Right")):
    BONES |= {f"{_s}_upper_arm": (f"{_S}Arm", f"{_S}ForeArm", (0, 0, -1)), f"{_s}_forearm": (f"{_S}ForeArm", f"{_S}Hand", (0, 0, -1)), f"{_s}_hand": (f"{_S}Hand", None, (0, 0, -1)),
              f"{_s}_thigh": (f"{_S}UpLeg", f"{_S}Leg", (0, 0, -1)), f"{_s}_shin": (f"{_S}Leg", f"{_S}Foot", (0, 0, -1)), f"{_s}_foot": (f"{_S}Foot", None, None)}
RIG_TO_PHYSICS = np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]])


def rot_between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), a @ b
    if c < -0.9999:
        x = np.cross(a, np.eye(3)[np.argmin(abs(a))])
        x /= np.linalg.norm(x)
        return 2 * np.outer(x, x) - np.eye(3)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


class Rig:
    """The zombie's own mesh, skinned from physics poses the way web/src/skin.ts does it for a body made from this rig ("exact")."""

    def __init__(self, path):
        g, b = read_glb(path)
        nodes, sk = g["nodes"], g["skins"][0]
        parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
        W = {}

        def world(i):
            if i not in W:
                W[i] = (world(parent[i]) if i in parent else np.eye(4)) @ local(nodes[i])
            return W[i]

        joints = sk["joints"]
        at_ = {j: k for k, j in enumerate(joints)}
        self.names = [nodes[j].get("name") for j in joints]
        self.idx = {n: i for i, n in enumerate(self.names)}
        self.parent = [at_.get(parent.get(j, -1), -1) for j in joints]
        jw = np.stack([world(j) for j in joints])
        A = jw @ accessor(g, b, sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        V, J, w, T, UV, n = [], [], [], [], [], 0
        for p in (p for m in g["meshes"] for p in m["primitives"] if "JOINTS_0" in p["attributes"]):
            a = p["attributes"]
            V.append(accessor(g, b, a["POSITION"])); J.append(accessor(g, b, a["JOINTS_0"]).astype(int)); w.append(accessor(g, b, a["WEIGHTS_0"]))
            UV.append(accessor(g, b, a["TEXCOORD_0"])); T.append(accessor(g, b, p["indices"]).astype(int).reshape(-1, 3) + n)
            n += len(V[-1])
        V, self.J, w, self.T, self.UV = (np.concatenate(x) for x in (V, J, w, T, UV))
        self.w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
        Vh, bind = np.c_[V, np.ones(len(V))], np.zeros((len(V), 3))
        for k in range(4):
            bind += self.w[:, k : k + 1] * np.einsum("nij,nj->ni", A[self.J[:, k]], Vh)[:, :3]
        self.bind, self.bpos = bind @ RIG_TO_PHYSICS.T, jw[:, :3, 3] @ RIG_TO_PHYSICS.T
        self.weld = np.unique(self.bind.round(5), axis=0, return_inverse=True)[1].ravel()  # vertices split along texture seams share a normal
        mat = g["materials"][g["meshes"][0]["primitives"][0].get("material", 0)]
        im = g["images"][g["textures"][mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
        v = g["bufferViews"][im["bufferView"]]
        self.image = Image.open(io.BytesIO(b[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]])).convert("RGB").resize((1024, 1024))

    def attach(self, m, d0):
        """Fixed rotation between each driven bone and its physics body, from the rest pose d0."""
        self.drive = {}
        for body, (bone, child, along) in BONES.items():
            b = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_BODY, body)
            if b < 0 or bone not in self.idx:
                continue
            i, R0, turn = self.idx[bone], d0.xmat[b].reshape(3, 3), np.eye(3)
            if along is not None:
                rest = R0 @ np.array(along, float) if body != "chest" else d0.xpos[m.body("head").id] - d0.xpos[b]  # the trunk keeps the rig's own hunch
                mine = self.bpos[self.idx[child]] - self.bpos[i] if child in self.idx else self.bpos[i] - self.bpos[self.parent[i]]
                turn = rot_between(rest, mine)
            self.drive[i] = b, R0.T @ turn.T
        self.pelvis = m.body("pelvis").id

    def vertices(self, d):
        n = len(self.names)
        R, pos, seen = [None] * n, np.zeros((n, 3)), set()

        def solve(i):
            if i in seen:
                return
            p = self.parent[i]
            if p >= 0:
                solve(p)
            pos[i] = d.xpos[self.pelvis] if self.names[i] == "Hips" else pos[p] + R[p] @ (self.bpos[i] - self.bpos[p]) if p >= 0 else self.bpos[i]
            R[i] = d.xmat[self.drive[i][0]].reshape(3, 3) @ self.drive[i][1] if i in self.drive else R[p] if p >= 0 else np.eye(3)
            seen.add(i)

        for i in range(n):
            solve(i)
        R, out = np.stack(R), np.zeros_like(self.bind)
        for k in range(4):
            j = self.J[:, k]
            out += self.w[:, k : k + 1] * (np.einsum("nij,nj->ni", R[j], self.bind - self.bpos[j]) + pos[j])
        return out

    def normals(self, V):
        f = np.cross(V[self.T[:, 1]] - V[self.T[:, 0]], V[self.T[:, 2]] - V[self.T[:, 0]])
        N = np.zeros((self.weld.max() + 1, 3))
        for k in range(3):
            np.add.at(N, self.weld[self.T[:, k]], f)
        return (N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12))[self.weld]


class Stage:
    """A copy of the body's world for drawing only: lights, a grid floor, coloured limbs and the skin. Poses come from the recording."""

    def __init__(self, xml: Path, W, H):
        sp = mujoco.MjSpec.from_file(str(xml))
        info = xml.with_suffix(".json")
        src = (Path(__file__).resolve().parent / json.loads(info.read_text())["source"]).resolve() if info.exists() else None
        self.rig = Rig(src) if src and src.exists() else None
        self.no_rig = None if self.rig else ("The first mannequin" if xml.stem == "lab" else xml.stem) + " has no rig of its own: physics shapes only."
        sp.visual.global_.offwidth, sp.visual.global_.offheight = max(W, 640), max(H, 480)  # room for film-sized frames (clip.py)
        sp.stat.extent, sp.visual.quality.shadowsize, sp.visual.quality.offsamples = 3.0, 4096, 8
        sp.visual.headlight.ambient, sp.visual.headlight.diffuse, sp.visual.headlight.specular = [0.42] * 3, [0.32] * 3, [0.0] * 3
        mj = mujoco.mjtTexture
        sp.add_texture(name="sky", type=mj.mjTEXTURE_SKYBOX, builtin=mujoco.mjtBuiltin.mjBUILTIN_GRADIENT, rgb1=[0.80, 0.83, 0.86], rgb2=[0.60, 0.63, 0.67], width=256, height=256 * 6)
        sp.add_texture(name="grid", type=mj.mjTEXTURE_2D, builtin=mujoco.mjtBuiltin.mjBUILTIN_FLAT, mark=mujoco.mjtMark.mjMARK_EDGE, rgb1=[0.50, 0.51, 0.52], rgb2=[0.50, 0.51, 0.52], markrgb=[0.30, 0.31, 0.32], width=256, height=256)
        role = mujoco.mjtTextureRole.mjTEXROLE_RGB
        g = sp.add_material(name="grid", texuniform=True, texrepeat=[2, 2], specular=0.0, shininess=0.0)
        g.textures[role] = "grid"
        sp.geom("floor").material = "grid"
        for pos, diffuse, shadow in (([1.5, -3, 5], 0.62, True), ([-3, 2, 3], 0.22, False)):  # key from the camera side, soft fill from behind
            l = sp.worldbody.add_light(pos=pos, dir=(-np.array(pos, float)).tolist(), type=mujoco.mjtLightType.mjLIGHT_DIRECTIONAL, castshadow=shadow)
            l.diffuse, l.ambient, l.specular = [diffuse] * 3, [0.0] * 3, [0.1] * 3
        if self.rig:
            r = self.rig
            t = sp.add_texture(name="skin", type=mj.mjTEXTURE_2D, width=1024, height=1024, nchannel=3)
            t.data = np.clip(np.asarray(r.image, float) * 1.35 + 12, 0, 255).astype(np.uint8).tobytes()  # a little brighter than the browser
            sm = sp.add_material(name="skin", specular=0.1, shininess=0.2)
            sm.textures[role] = "skin"
            me = sp.add_mesh(name="skin")
            me.uservert, me.usernormal, me.usertexcoord = r.bind.ravel().tolist(), r.normals(r.bind).ravel().tolist(), r.UV.ravel().tolist()
            me.userface = me.userfacenormal = me.userfacetexcoord = r.T.ravel().tolist()
            me.inertia = mujoco.mjtMeshInertia.mjMESH_INERTIA_SHELL
            sp.worldbody.add_geom(name="skin", type=mujoco.mjtGeom.mjGEOM_MESH, meshname="skin", material="skin", contype=0, conaffinity=0)
        self.m = m = sp.compile()
        self.d, d0 = mujoco.MjData(m), mujoco.MjData(m)
        mujoco.mj_forward(m, d0)
        pel = m.body("pelvis").id
        for i in range(m.ngeom):
            b, name = int(m.geom_bodyid[i]), m.geom(i).name
            if m.body_rootid[b] == pel:
                body = m.body(b).name
                c = np.array(LEFT if body.startswith("l_") else RIGHT if body.startswith("r_") else HEAD_C if body == "head" else TRUNK_C)
                m.geom_rgba[i], m.geom_group[i] = [*(c * (0.7 if "hand" in name or "foot" in body else 1.0)), 1], 1
        m.geom_group[m.geom("player_body").id], m.geom_rgba[m.geom("player_body").id] = 3, [0.35, 0.40, 0.50, 0.45]
        if self.rig:
            k = m.geom("skin").id
            self.rig.attach(m, d0)
            m.geom_group[k], m.geom_pos[k], m.geom_quat[k], m.geom_rbound[k] = 2, 0, [1, 0, 0, 0], 50.0  # its vertices are written in world coordinates
        # two renderers: in MuJoCo 4.2.0 uploading a changed mesh makes the plain spheres of that context disappear (the physics head)
        self.ren = {g: mujoco.Renderer(m, H, W) for g in ((2, 1) if self.rig else (1,))}
        self.cam, self.opt = mujoco.MjvCamera(), mujoco.MjvOption()
        self.light0 = m.light_pos.copy()
        self.opt.sitegroup[:] = 0

    def shot(self, q, look, azimuth, elevation, distance, player=True):
        """The same moment twice: skin (if there is a rig) and physics shapes."""
        m, d = self.m, self.d
        m.light_pos[:] = self.light0 + [look[0], look[1], 0]
        d.qpos[:] = q
        mujoco.mj_kinematics(m, d)
        if self.rig:
            k = m.mesh("skin").id
            V = self.rig.vertices(d)
            m.mesh_vert[:], m.mesh_normal[:] = V, self.rig.normals(V)
            self.ren[2]._gl_context.make_current()
            mujoco.mjr_uploadMesh(m, self.ren[2]._mjr_context, k)
        mujoco.mj_comPos(m, d)
        mujoco.mj_camlight(m, d)
        self.cam.lookat[:], self.cam.azimuth, self.cam.elevation, self.cam.distance = look, azimuth, elevation, distance
        out = []
        for group, ren in self.ren.items():
            self.opt.geomgroup[:] = [1, group == 1, group == 2, player, 0, 0]
            ren.update_scene(d, self.cam, self.opt)
            out.append(ren.render().copy())
        return out


# ------------------------------------------------------------------ words on pictures
def font(size):
    for f in ("/System/Library/Fonts/Helvetica.ttc", "/System/Library/Fonts/Supplemental/Arial.ttf"):
        if Path(f).exists():
            return ImageFont.truetype(f, size)
    return ImageFont.load_default(size)


def label(img, text, left=False, right=False, note=""):
    im = Image.fromarray(img)
    dr = ImageDraw.Draw(im)
    dr.rectangle([0, 0, im.width, 19], fill=(28, 30, 33))
    dr.text((5, 2), text, font=font(14), fill=(255, 255, 255))
    if note:
        dr.text((im.width - 40 - dr.textlength(note, font=font(13)), 3), note, font=font(13), fill=(205, 208, 212))
    for x, on, c in ((im.width - 27, left, LEFT), (im.width - 12, right, RIGHT)):
        c = tuple(int(255 * v) for v in c)
        dr.ellipse([x - 5, 5, x + 5, 15], fill=c if on else None, outline=c)
    dr.line([im.width - 1, 0, im.width - 1, im.height], fill=(28, 30, 33))
    return np.asarray(im)


def strip(width, text, big=False):
    f = font(17 if big else 14)
    probe = ImageDraw.Draw(Image.new("RGB", (8, 8)))
    lines, line = [], ""
    for word in text.split():
        if probe.textlength(line + word, font=f) > width - 20:
            lines, line = lines + [line], ""
        line += word + " "
    lines.append(line)
    h = 23 if big else 19
    im = Image.new("RGB", (width, h * len(lines) + 8), (245, 244, 240) if big else (222, 221, 216))
    for i, t in enumerate(lines):
        ImageDraw.Draw(im).text((8, 4 + i * h), t, font=f, fill=(20, 20, 22))
    return np.asarray(im)


def rows(shots, labels, cols):
    """Rows of `cols` pictures; each row of the zombie is followed by the same moments as physics shapes."""
    out = []
    for i in range(0, len(shots), cols):
        for look in range(len(shots[0])):
            r = [label(s[look], **l) for s, l in zip(shots[i : i + cols], labels[i : i + cols])]
            r += [np.full_like(r[0], 235)] * (cols - len(r))
            out.append(np.concatenate(r, 1))
    return out


# ------------------------------------------------------------------ the takes
class Take:
    """One run of the controller with every pose kept."""

    def __init__(self, w):
        self.w, self.q = w, []

    def start(self, seed):
        self.w.reset(np.random.default_rng(seed), seed=seed)
        self.q = []
        self.w.on_frame = lambda w: self.q.append(w.lab.data.qpos.copy())

    def approach(self, seed, after=1.2, limit=25.0):
        """From 6 m, facing the player, who stands still."""
        w = self.w
        self.start(seed)
        w.place((0.0, 0.0), 0.0, (6.0, 0.0))
        touch = None
        while w.t < limit and (touch is None or w.t < touch + after):
            w.tick()
            if w.touching and touch is None:
                touch = w.t
        self.tr = w.rec.arrays()
        self.touch = None if touch is None else int(round(touch / DT)) - 1

    def rise(self, seed, face_up, limit):
        """Laid on its front or back, limp for a second, then motors on until it has stood for 0.8 s, or the limit."""
        w, lab, m, d = self.w, self.w.lab, self.w.lab.model, self.w.lab.data
        self.start(seed)
        rng = np.random.default_rng(seed)
        d.qpos[lab.px_q : lab.px_q + 1], d.qpos[lab.py_q] = 5.0, 0.0
        d.qpos[lab.root_q : lab.root_q + 7] = [0, 0, 0.35, 0.7071, 0, -0.7071 if face_up else 0.7071, 0]
        d.qpos[lab.jq] = np.clip(rng.normal(0.2, 0.2, lab.n_act), lab.lo, lab.hi)
        lab.prev_action[:] = 0
        lab.set_action(np.zeros(lab.n_act))
        with motors_at(lab, 0.1):
            mujoco.mj_forward(m, d)
            for _ in range(50):
                lab.step_control((0, 0), 320)
        lab.prev_action[:] = np.clip(d.qpos[lab.jq] / lab.scale, -1, 1)
        w.t0, self.q = d.time, [d.qpos.copy()]
        self.up = None
        while w.t < limit and (self.up is None or w.t < self.up + 0.8):
            w.tick()
            if not w.info.crawler:
                self.up = w.up_from * DT if w.up_from is not None and w.ticks - w.up_from >= 15 else None
        self.tr = w.rec.arrays()


def even(a, b, n):
    return np.unique(np.round(np.linspace(a, b, n)).astype(int))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("bundle")
    ap.add_argument("--body")
    ap.add_argument("--style", choices=list(STYLES))
    ap.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "evidence" / "sheets"))
    ap.add_argument("--seed", type=int, default=SEED0 + 3)
    ap.add_argument("--limbs", help="strengths of left arm, right arm, left leg, right leg")
    for k in ("lean", "reach", "speed", "vigour", "lurch", "neck"):
        ap.add_argument(f"--{k}", type=float)
    a = ap.parse_args()
    from zlab.bundle import BundleActor

    body = a.body or BundleActor(a.bundle).bodies[0] or "v1"
    w = World(a.bundle, body, a.speed, a.lean, a.reach, [float(x) for x in a.limbs.split(",")] if a.limbs else None, vigour=a.vigour, lurch=a.lurch, style=a.style, neck=a.neck)
    I, take = w.info, Take(w)
    b = w.actor.b
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    tag = f"{w.actor.id}{'__' + a.body if a.body else ''}{'__' + a.style if a.style else ''}"
    title = f"{w.actor.id} ({b['meta'].get('train_steps', 0) / 1e6:.0f}M steps) on {body}" + (f", style {a.style}" if a.style else "") + f": speed {w.speed:.2f} m/s"
    if w.actor.obs_version == 2:
        title += f", lean {w.lean:g}, reach {w.reach:g}, vigour {w.vigour:g}, lurch {w.lurch:g}, neck {w.neck:g}, limb strengths {', '.join(f'{x:g}' for x in w.base_limbs)}"
    title += ". " + "; ".join(x for x in (w.note, w.clipped) if x)
    stages = {}

    def stage(W, H):
        if (W, H) not in stages:
            stages[W, H] = Stage(w.file, W, H)
        return stages[W, H]

    def write(name, parts):
        width = max(p.shape[1] for p in parts if not isinstance(p, str))
        first = stage(*next(iter(stages))).no_rig
        parts = [strip(width, title, big=True)] + ([strip(width, first)] if first else []) + [strip(width, p) if isinstance(p, str) else p for p in parts]
        imageio.imwrite(out / f"{tag}_{name}.jpg", np.concatenate(parts), quality=88)
        print("wrote", out / f"{tag}_{name}.jpg")

    take.approach(a.seed)
    tr, q = take.tr, take.q
    to = toward_player(tr)
    ang = np.degrees(np.unwrap(np.arctan2(to[:, 1], to[:, 0])))
    ground = np.array([0, 0, 1.0])
    if I.crawler:
        raw = crawl(tr, I)
        c = pool_crawl([raw])
        cyc = [x for x in raw["cycles"] if (x[1] - x[0]) * DT >= 0.2]
        if cyc:
            mid = np.median([y - x for x, y, _ in cyc])
            i, j, hand = min(cyc, key=lambda x: (abs(x[1] - x[0] - mid), x[0]))
            what = f"One full pull cycle: from one pull of the {('left', 'right')[hand]} hand to its next, {(j - i) * DT:.2f} s, starting at {tr['t'][i]:.2f} s."
        else:
            i, j = min(100, len(q) - 2), min(100 + 70, len(q) - 1)
            what = f"NO PULL CYCLE FOUND in {tr['t'][-1]:.0f} s. Shown instead: {(j - i) * DT:.1f} s from {tr['t'][i]:.1f} s on."
        verdict = f"{c['verdict']}" + (f" ({'; '.join(c['why'])})" if c["why"] else "")
        W, H, n = 480, 300, 8
        at = even(i, j, n)
        st, W8 = stage(W, H), I.weight
        k = at[len(at) // 2]
        spine = (tr["neck"] - tr["pelvis"])[:, :2]
        path = tr["pelvis"][at, :2] + spine[at] * 0.8  # the middle of the picture lies near the shoulders, half way through what it covers
        look, room = np.append((path[0] + path[-1]) / 2, 0.16), max(1.0, (1.1 + np.linalg.norm(path[-1] - path[0])) / 1.9)
        down = tr["chest_x"][:, 2] < 0
        labels = []
        for f in at:
            hands = tr["part"][f, L_ARM : L_ARM + 2] / W8 > 0.05
            belly, hips = tr["part"][f, CHEST] * down[f] / W8, tr["part"][f, PELVIS] / W8  # apart: with the trunk propped up only the hips touch
            labels.append(dict(text=f"{(f - i) * DT:.2f} s", left=hands[0], right=hands[1], note="airborne" if tr["fz"][f].sum() < 0.02 * W8 else f"load: belly {belly:.0%}, hips {hips:.0%}"))
        moved = float((tr["pelvis"][j, :2] - tr["pelvis"][i, :2]) @ to[k]) * 100
        for name, az, el, dist, view, way in (("crawl_side", 90, -7, 1.55, "From the side", "to the right"), ("crawl_34", 90 + 52, -24, 1.6, "Three-quarter view from the front", "down and to the right")):
            shots = [st.shot(q[f], look, ang[k] + az, el, dist * room, player=False) for f in at]
            write(name, [f"{view}. {what} It moves {moved:.0f} cm toward the player, {way}. The camera stands still. Dots: left (orange) and right (blue) hand or forearm carrying weight.", *rows(shots, labels, 4), f"This run from 6 m: {verdict}"])
    else:
        W, H, n = 240, 300, 8
        st, feet = stage(W, H), np.stack([debounce(tr["fz"][:, 3 + k] > 0.05 * I.weight) if I.has_leg[k] else np.zeros(len(q), bool) for k in range(2)], 1)
        land = [x for x, _ in runs(feet[:, 0])]
        ok = walking_mask(tr, I)
        strides = [(x, y) for x, y in zip(land, land[1:]) if ok[x : y + 1].all() and x > 75]
        if strides:
            mid = np.median([y - x for x, y in strides])
            i, j = min(strides, key=lambda s: (abs(s[1] - s[0] - mid), s[0]))
            what = f"One stride, from left foot landing to left foot landing, {(j - i) * DT:.2f} s, starting at {tr['t'][i]:.2f} s."
        else:
            i, j = min(100, len(q) - 2), min(100 + 60, len(q) - 1)
            what = f"NO FULL STRIDE FOUND. Shown instead: {(j - i) * DT:.1f} s from {tr['t'][i]:.1f} s on."
        size, at = I.head_rest, even(i, j, n)
        D = 1.65 * size
        lab_ = lambda f, t: dict(text=t, left=feet[f, 0], right=feet[f, 1])
        view = lambda f, az, player, ahead=0.0, D=D: st.shot(q[f], np.append(tr["pelvis"][f, :2] + ahead * to[f], 0.53 * size), ang[f] + az, -6, D, player)
        stride = [lab_(f, f"{(f - i) * DT:.2f} s") for f in at]
        parts = [f"Side view; the player is to the right. {what} Dots: left (orange) and right (blue) foot carrying weight.", *rows([view(f, 90 + 12, False) for f in at], stride, n),
                 "Front view, seen from the player: the same moments. Its left side is on the right.", *rows([view(f, 180, False) for f in at], stride, n)]
        end = take.touch if take.touch is not None else len(q) - 1 - int(0.6 / DT)
        near = [f for f in (end + np.arange(2 - n, 2) * int(0.4 / DT) + 0).tolist() if 0 <= f < len(q)]
        when = lambda f: f"{(f - end) * DT:+.1f} s, {tr['dist'][f]:.2f} m"
        parts += [("The last steps, 0.4 s apart. Times are counted from the first touch, distances from hips to player." if take.touch is not None else f"It did not touch the player within {tr['t'][-1]:.0f} s. The end of the run, 0.4 s apart."),
                  *rows([view(f, 90 + 12, True, 0.35 * min(tr["dist"][f], 1.2)) for f in near], [lab_(f, when(f)) for f in near], n)]
        write("walk", parts)

    # getting up, or for a body without legs turning over
    W, H, n = 240, 220, 16
    st, parts = stage(W, H), []
    for face_up in ((True,) if I.crawler else (False, True)):
        take.rise(a.seed, face_up, 4.0 if I.crawler else 9.0)
        tr, q = take.tr, take.q
        at = even(0, len(q) - 1, n)
        to = toward_player(tr)
        ang = np.degrees(np.unwrap(np.arctan2(to[:, 1], to[:, 0])))
        ends = [L_ARM, L_ARM + 1] if I.crawler else [3, 4]
        load = lambda f: (tr["part"] if I.crawler else tr["fz"])[max(f - 1, 0), ends] / I.weight > 0.05
        hands = lambda f: tr["fz"][max(f - 1, 0), :2].sum() / I.weight
        size, middle = (0.9, 0.5) if I.crawler else (I.head_rest, 0.0)  # look at the middle of the trunk, or at the hips
        shots, labels = [], []
        for f in at:
            k = max(f - 1, 0)
            shots.append(st.shot(q[f], np.append(tr["pelvis"][k, :2] + middle * (tr["neck"][k] - tr["pelvis"][k])[:2], 0.42 * size if not I.crawler else 0.2), ang[k] + 90 + 12, -10, 1.6 * size, False))
            labels.append(dict(text=f"{f * DT:.2f} s", left=load(f)[0], right=load(f)[1], note=f"hands {hands(f):.0%}" if hands(f) > 0.05 else ""))
        if I.crawler:
            turned = np.flatnonzero(tr["chest_x"][:, 2] < -0.5)
            res = f"Chest down after {turned[0] * DT:.1f} s." if len(turned) else f"DID NOT TURN OVER within {tr['t'][-1]:.0f} s."
        else:
            res = f"Stands after {take.up:.1f} s." if take.up is not None else f"DID NOT STAND UP within {tr['t'][-1]:.0f} s."
        parts += [f"From {'its back' if face_up else 'face down'}. {res} Dots: {'hand or forearm' if I.crawler else 'foot'} carrying weight; \"hands\" is the share of body weight on both hands.", *rows(shots, labels, 8)]
    write("rise", parts)


if __name__ == "__main__":
    main()
