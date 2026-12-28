// JavaScript bundled with our installed Three, which omits the simplifier's TS declarations.
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  type Indices = Uint32Array | Uint16Array;
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplify(indices: Indices, positions: Float32Array, stride: number, target: number, error: number): [Indices, number];
    simplifyWithAttributes(indices: Indices, positions: Float32Array, stride: number,
      attributes: Float32Array, attrStride: number, weights: number[], lock: null, target: number, error: number,
      flags: string[]): [Indices, number];
    compactMesh(indices: Indices): [Uint32Array, number];
  };
}
