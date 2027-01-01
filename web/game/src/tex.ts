// Every surface in the yard is painted here, at load. No image files.
import * as T from 'three';
import { random } from './level.ts';

const canvas = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!] as const; };
/** Tileable value noise, 0 to 1, summed over octaves. */
export function noise(n: number, cells: number, octaves: number, seed: number) {
  const out = new Float32Array(n * n); let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++, cells *= 2, amp *= 0.5) {
    const r = random(seed + o * 131), g = Float32Array.from({ length: cells * cells }, r); sum += amp;
    for (let y = 0; y < n; y++) { const v = (y / n) * cells, j = Math.floor(v), a = v - j, sa = a * a * (3 - 2 * a);
      for (let x = 0; x < n; x++) { const u = (x / n) * cells, i = Math.floor(u), b = u - i, sb = b * b * (3 - 2 * b), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
        out[y * n + x] += amp * ((g[j * cells + i] * (1 - sb) + g[j * cells + i1] * sb) * (1 - sa) + (g[j1 * cells + i] * (1 - sb) + g[j1 * cells + i1] * sb) * sa); } }
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum; return out;
}
type Pixel = (x: number, y: number, i: number) => [number, number, number, number]; // r g b 0-255, roughness 0-1
function pair(n: number, height: Float32Array, bump: number, f: Pixel, repeat: [number, number]) {
  const [a, ca] = canvas(n), [b, cb] = canvas(n), [m, cm] = canvas(n), A = ca.createImageData(n, n), B = cb.createImageData(n, n), M = cm.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, k = 4 * i, [r, g, bl, rough] = f(x, y, i);
    A.data.set([r, g, bl, 255], k); M.data.set([255, rough * 255, 0, 255], k);
    const dx = (height[y * n + ((x + 1) % n)] - height[y * n + ((x + n - 1) % n)]) * bump, dy = (height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x]) * bump, l = Math.hypot(dx, dy, 1);
    B.data.set([(-dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], k);
  }
  ca.putImageData(A, 0, 0); cb.putImageData(B, 0, 0); cm.putImageData(M, 0, 0);
  const t = (c: HTMLCanvasElement, srgb = false) => { const x = new T.CanvasTexture(c); x.wrapS = x.wrapT = T.RepeatWrapping; x.repeat.set(...repeat); x.anisotropy = 8; if (srgb) x.colorSpace = T.SRGBColorSpace; return x; };
  return { map: t(a, true), normalMap: t(b), roughnessMap: t(m), roughness: 1, metalness: 0 };
}
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k), step = (a: number, b: number, v: number) => { const x = Math.min(Math.max((v - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); };

/** Churned mud over broken asphalt, with standing water in the low places. */
export function mud(repeat: [number, number]) {
  const n = 512, big = noise(n, 4, 5, 3), fine = noise(n, 32, 4, 9), h = big.map((v, i) => Math.max(v, 0.41) * 1.6 + fine[i] * 0.34 * step(0.4, 0.47, v));
  return pair(n, h, 5, (_x, _y, i) => { const wet = 1 - step(0.4, 0.49, big[i]), c = mix(mix([38, 36, 32], [76, 72, 64], step(0.4, 0.72, big[i]) * 0.6 + fine[i] * 0.5), [20, 20, 19], wet * 0.8); return [c[0], c[1], c[2], 0.95 - 0.76 * wet - 0.1 * (1 - fine[i])]; }, repeat);
}
export function concrete(repeat: [number, number], tint = [118, 116, 110]) {
  const n = 512, big = noise(n, 3, 5, 21), fine = noise(n, 64, 3, 5), streak = noise(n, 24, 2, 77), h = fine.map((v, i) => v * 0.5 + big[i]);
  return pair(n, h, 1.3, (x, y, i) => { const seam = Math.min(x % 256, 255 - (x % 256)) < 2 ? 0.45 : 1, s = streak[(7 * n + x) % (n * n)] * step(0.1, 1, y / n), c = mix(tint, [46, 42, 36], Math.min(1, 0.34 * step(0.4, 0.75, big[i]) + 0.42 * s)), k = (0.72 + 0.5 * fine[i]) * seam; return [c[0] * k, c[1] * k, c[2] * k, 0.92]; }, repeat);
}
/** Corrugated, rusting steel. */
export function steel(colour: number[], seed: number, repeat: [number, number]) {
  const n = 512, big = noise(n, 4, 5, seed), fine = noise(n, 48, 3, seed + 1), h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x % 64) / 64; h[y * n + x] = 5 * (step(0.08, 0.2, u) - step(0.58, 0.7, u)) + 0.3 * fine[y * n + x]; }
  return pair(n, h, 1, (x, y, i) => { const rust = Math.min(1, 0.55 * step(0.56, 0.74, big[i] + 0.3 * (fine[i] - 0.5)) + 0.9 * step(0.52, 0.72, 0.5 * big[i] + 0.3 * step(0.72, 1, y / n) + 0.3 * fine[(7 * n + x) % (n * n)])), c = mix(colour, mix([92, 44, 22], [44, 24, 16], fine[i]), rust), k = 0.66 + 0.5 * fine[i] + 0.1 * Number((x % 64) < 36); return [c[0] * k, c[1] * k, c[2] * k, 0.5 + 0.45 * rust]; }, repeat);
}
export function planks() {
  const n = 256, g = noise(n, 8, 4, 41), h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = (y % 43 < 3 ? 0 : 3) + g[y * n + ((x >> 3) % n)];
  return pair(n, h, 1.5, (x, y) => { const k = (y % 43 < 3 ? 0.25 : 0.75) * (0.7 + 0.6 * g[y * n + (x >> 3)]); return [128 * k, 98 * k, 62 * k, 0.9]; }, [1, 1]);
}
/** Blood, soot and smoke: soft irregular blots with alpha. */
export function blot(seed: number, hard: number) {
  const n = 128, [c, x] = canvas(n), d = x.createImageData(n, n), g = noise(n, 5, 4, seed);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = Math.hypot(i - 63.5, j - 63.5) / 63.5, a = 1 - step(0.55 - 0.45 * (1 - hard), 0.62 + 0.35 * (1 - hard), r + (g[j * n + i] - 0.5) * 1.1 * Math.min(1, 2 * r)); d.data.set([255, 255, 255, 255 * a * step(0, 0.08, 1 - r)], 4 * (j * n + i)); }
  x.putImageData(d, 0, 0); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
export function sign(text: string, ink: string, paper: string, w = 512, h = 160, size = 120) {
  const [c, x] = canvas(w, h); x.fillStyle = paper; x.fillRect(0, 0, w, h); x.fillStyle = ink; x.font = `800 ${size}px "Big Shoulders Stencil", Impact, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 6);
  const r = random(text.length); x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { x.globalAlpha = 0.5 * r(); x.fillRect(r() * w, r() * h, 1 + 5 * r(), 1 + 3 * r()); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
