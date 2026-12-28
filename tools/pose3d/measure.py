"""Joint angles over time from a video, an image or a folder of images, in the units of docs/film_motion_targets.json.

  nice -n 15 .venv/bin/python measure.py clip.mov --out clip.json --every 3 --box 400,120,900,1000
  nice -n 15 .venv/bin/python measure.py frames/ --out frames.json --camera-pitch 10 --fov 63

One person, one frame at a time. A measuring stick for comparing with the simulator, never a source of motion.
Read README.md first: which angles can be trusted, from which side, is measured there.

Person box: --box (fixed), or --boxes FILE ({"file name or frame number": [x1,y1,x2,y2]}); with neither, macOS's own
person finder is used. If it loses the person the last box is kept for half a second ("box_held"); after that, null.
Without legs in the picture the knee and hip values are the model's invention: ignore them.
Vertical: the camera is taken as level unless --camera-pitch says how many degrees it points down.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
import tempfile
import time
import zlib
from pathlib import Path

for _v in ("OMP_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "OPENBLAS_NUM_THREADS", "RAYON_NUM_THREADS"):
    os.environ.setdefault(_v, "2")
os.environ.setdefault("HF_HUB_OFFLINE", "1")  # nothing is fetched at run time
import numpy as np

HERE = Path(__file__).resolve().parent
IMAGES = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
# MHR70 keypoints used, left then right
KP = dict(shoulder=(5, 6), elbow=(7, 8), wrist=(62, 41), hip=(9, 10), knee=(11, 12), ankle=(13, 14), neck=69)


# ---------------------------------------------------------------- angles (shared with test/compare.py)
def _u(v):
    return v / max(float(np.linalg.norm(v)), 1e-9)


def _bend(a, b, c):
    """0 for a straight limb a-b-c, in degrees."""
    return 180.0 - math.degrees(math.acos(float(np.clip(_u(a - b) @ _u(c - b), -1, 1))))


def angles(p: dict, up) -> dict:
    """p: shoulder, elbow, wrist, hip, knee, ankle as (2,3) [left, right], neck (3); any consistent 3D frame. Degrees.
    knee, ankle may be missing; hip may be a single point (pelvis) twice, then the shoulders give left and right."""
    up = _u(np.asarray(up, float))
    p = {k: np.asarray(v, float) for k, v in p.items()}
    mid = p["hip"].mean(0)
    trunk = _u(p["neck"] - mid)
    left = p["hip"][0] - p["hip"][1]
    if np.linalg.norm(left) < 1e-6:
        left = p["shoulder"][0] - p["shoulder"][1]
    left_h = _u(left - (left @ up) * up)
    fwd_h = np.cross(left_h, up)
    left_t = _u(left - (left @ trunk) * trunk)
    fwd_t = np.cross(left_t, trunk)
    out = dict(
        lean=math.degrees(math.atan2(trunk @ fwd_h, trunk @ up)),  # + forward; about 90 face down, -90 on the back
        side_lean=math.degrees(math.atan2(trunk @ left_h, trunk @ up)),  # + to its left; read only when upright
        trunk_tilt=math.degrees(math.acos(float(np.clip(trunk @ up, -1, 1)))),
    )
    for k, s in enumerate("lr"):
        sh, el, wr = p["shoulder"][k], p["elbow"][k], p["wrist"][k]
        arm = max(np.linalg.norm(el - sh) + np.linalg.norm(wr - el), 1e-9)
        out[f"elbow_{s}"] = _bend(sh, el, wr)
        out[f"arm_raise_{s}"] = math.degrees(math.acos(float(np.clip(-_u(wr - sh) @ up, -1, 1))))  # shoulder-hand line from straight down
        ua = _u(el - sh)
        out[f"shoulder_raise_{s}"] = math.degrees(math.acos(float(np.clip(-ua @ trunk, -1, 1))))  # upper arm from the trunk line
        out[f"arm_extension_{s}"] = float((wr - sh) @ fwd_h / arm)
        if "knee" in p:
            th = p["knee"][k] - p["hip"][k]
            out[f"hip_{s}"] = math.degrees(math.atan2(th @ fwd_t, -th @ trunk))  # + thigh forward of the trunk line
            out[f"knee_{s}"] = _bend(p["hip"][k], p["knee"][k], p["ankle"][k])
    return out


def points_from_mhr70(k) -> dict:
    return {n: (k[list(i)] if isinstance(i, tuple) else k[i]) for n, i in KP.items()}


def head_angles(fwd, hup, p) -> dict:
    """Head against the trunk line: pitch + chin down, side + top of the head to its left, turn + face to its left. Degrees."""
    p = {k: np.asarray(v, float) for k, v in p.items()}
    trunk = _u(p["neck"] - p["hip"].mean(0))
    left = p["shoulder"][0] - p["shoulder"][1]
    left = _u(left - (left @ trunk) * trunk); front = np.cross(left, trunk)
    return dict(head_pitch=math.degrees(math.atan2(hup @ front, hup @ trunk)), head_side=math.degrees(math.atan2(hup @ left, hup @ trunk)),
                head_turn=math.degrees(math.atan2(fwd @ left, fwd @ front)))


HEAD_REST = 8.2  # degrees; the steady offset of the face points with the close head crop, from our own renders (test/compare_heads2.py)


def head_from_mhr70(k) -> dict:
    """From nose, eyes and ears."""
    k = np.asarray(k, float)
    left = _u((k[3] - k[4]) + (k[1] - k[2]))
    f = (k[0] + k[1] + k[2]) / 3 - (k[3] + k[4]) / 2
    f = _u(f - (f @ left) * left); up = np.cross(f, left)
    c, s = math.cos(math.radians(HEAD_REST)), math.sin(math.radians(HEAD_REST))
    return head_angles(c * f - s * up, c * up + s * f, points_from_mhr70(k))


def with_close_head(net, rgb, box, focal=None):
    """Keypoints with the face points taken from a second look at the head and shoulders: halves the sideways-tilt error."""
    k, r = net(rgb, box, focal)
    h, w = rgb.shape[:2]; f = focal or math.hypot(w, h); cam = r["pred_camera"]; bs = max(box[2] - box[0], box[3] - box[1]) * -cam[0]
    p = k[:5].mean(0) + [cam[1] + 2 * ((box[0] + box[2]) / 2 - w / 2) / bs, -cam[2] + 2 * ((box[1] + box[3]) / 2 - h / 2) / bs, 2 * f / bs]
    x, y, a = p[0] / p[2] * f + w / 2, p[1] / p[2] * f + h / 2, 0.45 * f / p[2]  # a square 0.9 m across
    k = np.array(k); k[:5] = net(rgb, [x - a, y - a, x + a, y + a], focal)[0][:5]
    return k


# ---------------------------------------------------------------- the model
class Sam3dBody:
    """SAM 3D Body through mlx-vlm. variant: 'port' = the package as shipped; 'fixed' = its two departures that the
    model card names and that can be put right from outside: 'gelu' in the decoder layers (the default: it lowered the
    error on our test set) and 'square', one square crop used everywhere (no gain)."""

    def __init__(self, weights=HERE / "weights", variant="port"):
        import mlx.core as mx
        import mlx.nn as nn
        from mlx_vlm.models.sam3d_body import model as M, transformer as T
        from mlx_vlm.models.sam3d_body.generate import SAM3DPredictor
        from mlx_vlm.utils import load_model

        if not (Path(weights) / "model.safetensors").exists():
            sys.exit(f"no weights in {weights}; see README.md")
        mx.set_cache_limit(1 << 30)
        if "gelu" in variant or variant == "fixed":
            class GeluFFN(T.DecoderFFN):  # decoder layers only; the output heads keep ReLU
                def __call__(s, x):
                    return s.layers[1](nn.gelu(s.layers[0][0](x)))
        self.square = "square" in variant or variant == "fixed"
        self.model = load_model(Path(weights), strict=False)
        if "gelu" in variant or variant == "fixed":
            for layer in self.model.decoder.layers:
                layer.ffn.__class__ = GeluFFN
        self.pred = SAM3DPredictor(self.model, self.model.config)
        self.mx, self.M = mx, M

    def __call__(self, rgb, box, focal=None):
        h, w = rgb.shape[:2]
        f = focal or math.hypot(h, w)
        K = np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]], np.float32)
        x1, y1, x2, y2 = (float(v) for v in box)
        if self.square:  # crop, rays, camera and size cue all from one square; the package itself pads the crop by 1.2
            s = max(x2 - x1, y2 - y1); cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
            r = self._square(rgb, cx, cy, s, K)
        else:
            r = self.pred.predict(rgb, bbox=[x1, y1, x2, y2], cam_int=K)
        return r["pred_keypoints_3d"], r

    def _square(self, rgb, cx, cy, s, K):
        from mlx_vlm.models.sam3d_body.batch_prep import prepare_image

        mx, m, c = self.mx, self.model, self.pred.config
        h, w = rgb.shape[:2]
        b = [cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2]
        S = 1.2 * s
        B = [cx - S / 2, cy - S / 2, cx + S / 2, cy + S / 2]
        img = mx.array(prepare_image(rgb, b, image_size=c.image_size, mean=c.image_mean, std=c.image_std))
        f = float(K[0, 0])
        cliff = mx.array(np.array([[(cx - w / 2) / f, (cy - h / 2) / f, S / f]], np.float32))
        rays, proj = m.compute_ray_map, m._perspective_projection
        cls = type(m)
        try:  # rays over the padded crop; projection with the padded size, back into crop coordinates
            cls.compute_ray_map = lambda self_, bbox, size, k: _RAYS(self_, B, size, k)
            def pp(self_, kp, cam, bbox, size, cam_int=None):
                return _PROJ(self_, kp, cam, B, size, cam_int) * 1.2
            cls._perspective_projection = pp
            out, cam = m(img, cliff_condition=cliff, bbox=b, img_size=(h, w), cam_int=mx.array(K))
            mx.eval(out["pred_vertices"], out["pred_keypoints_3d"], cam)
        finally:
            cls.compute_ray_map, cls._perspective_projection = _RAYS, _PROJ
        return dict(pred_keypoints_3d=np.array(out["pred_keypoints_3d"][0]), pred_vertices=np.array(out["pred_vertices"][0]), pred_camera=np.array(cam[0]))


def _keep_originals():
    global _RAYS, _PROJ
    from mlx_vlm.models.sam3d_body.model import SAM3DBody

    _RAYS, _PROJ = SAM3DBody.compute_ray_map, SAM3DBody._perspective_projection


# ---------------------------------------------------------------- the person finder built into macOS (no download)
SWIFT = r"""
import Foundation
import Vision
import ImageIO
var out: [String: Any] = [:]
for path in CommandLine.arguments.dropFirst() {
  guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let im = CGImageSourceCreateImageAtIndex(src, 0, nil) else { continue }
  let w = Double(im.width), h = Double(im.height); let hd = VNImageRequestHandler(cgImage: im, options: [:]); var r: [String: Any] = [:]
  let q = VNDetectHumanRectanglesRequest(); q.upperBodyOnly = false
  if (try? hd.perform([q])) != nil {
    r["boxes"] = (q.results ?? []).map { o -> [Double] in let b = o.boundingBox; return [b.minX*w, (1-b.maxY)*h, b.maxX*w, (1-b.minY)*h, Double(o.confidence)] } }
  if ProcessInfo.processInfo.environment["POSE3D"] != nil {
    let p = VNDetectHumanBodyPose3DRequest()
    if (try? hd.perform([p])) != nil, let o = p.results?.first {
      var j: [String: [Double]] = [:]
      for n in o.availableJointNames { if let m = try? o.cameraRelativePosition(n) { j[n.rawValue.rawValue] = [Double(m.columns.3.x), Double(m.columns.3.y), Double(m.columns.3.z)] } }
      r["joints"] = j } }
  out[path] = r
}
print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
"""


def apple_vision(paths, pose3d=False) -> dict:
    exe = Path(tempfile.gettempdir()) / f"zl_vision_{zlib.crc32(SWIFT.encode())}"
    if not exe.exists():
        src = exe.with_suffix(".swift")
        src.write_text(SWIFT)
        subprocess.run(["swiftc", "-O", str(src), "-o", str(exe)], check=True, capture_output=True)
    env = dict(os.environ, **({"POSE3D": "1"} if pose3d else {}))
    out = {}
    for i in range(0, len(paths), 50):
        r = subprocess.run([str(exe), *map(str, paths[i : i + 50])], capture_output=True, text=True, env=env)
        out.update(json.loads(r.stdout.strip().splitlines()[-1]))
    return out


def pick(boxes, prev):
    """The box that best overlaps the last one; the largest to begin with."""
    if not boxes:
        return None
    area = lambda b: (b[2] - b[0]) * (b[3] - b[1])
    if prev is None:
        return max(boxes, key=area)[:4]

    def iou(b):
        i = max(0, min(b[2], prev[2]) - max(b[0], prev[0])) * max(0, min(b[3], prev[3]) - max(b[1], prev[1]))
        return i / max(area(b) + area(prev) - i, 1e-9)

    b = max(boxes, key=iou)
    return b[:4] if iou(b) > 0.1 else None


# ---------------------------------------------------------------- summary, with the same formulas as train/zlab/metrics.py
def _smooth(x, n):
    n = max(1, min(int(n) | 1, len(x) if len(x) % 2 else len(x) - 1))
    return np.convolve(np.pad(x, n // 2, mode="edge"), np.ones(n) / n, "valid")


def _half(x):
    return float(np.percentile(x, 95) - np.percentile(x, 5)) / 2


def summary(rows, fps) -> dict:
    ok = [r["angles"] for r in rows if r.get("angles")]
    if not ok:
        return {}
    g = lambda k: np.array([a[k] for a in ok if k in a])
    out = dict(frames=len(rows), frames_measured=len(ok), lean=float(g("lean").mean()), side_lean=abs(float(g("side_lean").mean())),
               elbow=[float(g(f"elbow_{s}").mean()) for s in "lr"], arm_raise=[float(g(f"arm_raise_{s}").mean()) for s in "lr"],
               arm_extension=[float(g(f"arm_extension_{s}").mean()) for s in "lr"])
    if "head_pitch" in ok[0]:  # + chin down, + tipped to its left, against the trunk line; wobble is half the 5th-95th percentile range
        for q in ("head_pitch", "head_side"):
            x = _smooth(g(q), 3) if len(ok) > 3 else g(q)
            out[q], out[q + "_wobble"] = float(x.mean()), _half(x)
    out["arm_difference"] = abs(out["arm_raise"][0] - out["arm_raise"][1])
    if fps and len(ok) == len(rows) and len(ok) >= 2 * fps:  # needs an unbroken run of 2 s
        for k, name in (("side_lean", "sway_side"), ("lean", "sway_fore")):
            x = g(k) - _smooth(g(k), 2 * fps)
            out[name] = _half(x)
            if name == "sway_side":
                f = np.fft.rfftfreq(len(x), 1 / fps); a = np.abs(np.fft.rfft(x * np.hanning(len(x)))); a[f < 0.2] = 0
                out["sway_hz"] = float(f[a.argmax()])
        out["arm_swing"] = [_half(g(f"shoulder_raise_{s}")) for s in "lr"]
        knees = []
        for s in "lr":  # largest bend in each cycle: peaks at least 0.5 s apart and 15 degrees above the dip before them
            if not len(g(f"knee_{s}")):
                continue
            x = _smooth(g(f"knee_{s}"), 0.12 * fps); w = max(1, int(0.25 * fps))
            pk = [x[i] for i in range(w, len(x) - w) if x[i] == x[i - w : i + w + 1].max() and x[i] - x[max(0, i - int(fps)) : i + 1].min() > 15]
            knees.append(float(np.median(pk)) if pk else None)
        if knees:
            out["knee_peak_per_step"] = knees  # compare with swing_knee
    return out


def frames(path: Path, every: int, start: float, end: float | None):
    """Yields (key, seconds or None, RGB array)."""
    import cv2

    if path.is_dir() or path.suffix.lower() in IMAGES:
        fs = sorted(f for f in path.iterdir() if f.suffix.lower() in IMAGES) if path.is_dir() else [path]
        for f in fs[::every]:
            yield f.name, None, cv2.cvtColor(cv2.imread(str(f)), cv2.COLOR_BGR2RGB)
        return
    cap = cv2.VideoCapture(str(path)); fps = cap.get(cv2.CAP_PROP_FPS) or 25.0; i = -1
    while True:
        ok, im = cap.read(); i += 1
        if not ok or (end is not None and i / fps > end):
            break
        if i / fps >= start and i % every == 0:
            yield str(i), i / fps, cv2.cvtColor(im, cv2.COLOR_BGR2RGB)
    cap.release()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", type=Path); ap.add_argument("--out", type=Path)
    ap.add_argument("--box"); ap.add_argument("--boxes", type=Path)
    ap.add_argument("--every", type=int, default=1, help="use every Nth frame"); ap.add_argument("--start", type=float, default=0); ap.add_argument("--end", type=float)
    ap.add_argument("--fov", type=float, help="horizontal field of view in degrees (iPhone main camera, video: about 63); default 53 across the diagonal")
    ap.add_argument("--camera-pitch", type=float, default=0, help="degrees the camera points below level")
    ap.add_argument("--head", action="store_true", help="also head pitch, side tilt and turn against the trunk (doubles the time)")
    ap.add_argument("--variant", default="gelu", choices=["port", "gelu", "square", "fixed"]); ap.add_argument("--weights", type=Path, default=HERE / "weights")
    a = ap.parse_args()
    os.nice(max(0, 10 - os.nice(0)))
    import cv2

    _keep_originals()
    net = Sam3dBody(a.weights, a.variant)
    fixed = [float(x) for x in a.box.split(",")] if a.box else None
    given = json.loads(a.boxes.read_text()) if a.boxes else None
    c, s = math.cos(math.radians(a.camera_pitch)), math.sin(math.radians(a.camera_pitch))
    up = [0, -c, -s]  # camera frame: x right, y down, z forward
    rows, prev, seen, tmp = [], None, None, Path(tempfile.mkdtemp())
    for key, t, im in frames(a.input, a.every, a.start, a.end):
        box, held = fixed or (given or {}).get(key), False
        if box is None and given is None:
            f = tmp / "f.jpg"; cv2.imwrite(str(f), cv2.cvtColor(im, cv2.COLOR_RGB2BGR))
            box = pick(apple_vision([f]).get(str(f), {}).get("boxes"), prev)
            if box is not None:
                seen = t
            elif prev is not None and t is not None and seen is not None and t - seen <= 0.5:
                box, held = prev, True  # the finder blinks on lying people: keep the last box for up to half a second
        row = dict(frame=key, t=t, box=box, angles=None)
        if held:
            row["box_held"] = True
        if box is not None:
            prev = box
            t0 = time.perf_counter()
            focal = (im.shape[1] / 2 / math.tan(math.radians(a.fov / 2))) if a.fov else None
            k = with_close_head(net, im, box, focal) if a.head else net(im, box, focal)[0]
            row["seconds"] = round(time.perf_counter() - t0, 3)
            row["angles"] = {n: round(v, 3) for n, v in {**angles(points_from_mhr70(k), up), **(head_from_mhr70(k) if a.head else {})}.items()}
        rows.append(row)
        print(key, "no person found" if box is None else f"lean {row['angles']['lean']:.0f} knees {row['angles']['knee_l']:.0f} {row['angles']['knee_r']:.0f}", flush=True)
    dt = [b["t"] - x["t"] for x, b in zip(rows, rows[1:]) if x["t"] is not None]
    fps = 1 / float(np.median(dt)) if dt else None
    out = dict(source=a.input.name, model="SAM 3D Body (mlx-community bf16)", variant=a.variant, sample_fps=fps, camera_pitch=a.camera_pitch, units="degrees; arm_extension is a fraction of arm length; pairs are [left, right]",
               summary=summary(rows, fps), frames=rows)
    dst = a.out or a.input.with_suffix(".pose.json")
    dst.write_text(json.dumps(out, indent=1))
    print("wrote", dst)


if __name__ == "__main__":
    main()
