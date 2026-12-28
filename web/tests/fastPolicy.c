// Portable SIMD fallback in src/fastPolicy.ts. No imports, heap, stack usage or libc.
// See emitDense.mjs for the optional relaxed SIMD kernel.
// Build with a clang distribution that includes the wasm32 backend and wasm-ld.
// clang --target=wasm32 -O3 -ffp-contract=off -msimd128 -nostdlib \
//   -Wl,--no-entry,--export=dense,--export-memory,--strip-all,-z,stack-size=0 \
//   tests/fastPolicy.c -o /tmp/zombie-dense.wasm
// base64 -i /tmp/zombie-dense.wasm     (replace KERNEL in src/fastPolicy.ts)
//
// Weights are promoted once when loading. Double accumulators sum each
// output in exactly the same order as JS, with no fused multiply-add.
// Layout per tile: 16 biases, then 16 weights per input column.
typedef double Pair __attribute__((vector_size(16)));

void dense(const Pair *restrict weights, const double *restrict x,
           Pair *restrict y, int inputs, int tiles) {
  for (int tile = 0; tile < tiles; ++tile) {
    Pair s[8];
    #pragma clang loop unroll(full)
    for (int j = 0; j < 8; ++j) s[j] = *weights++;
    for (int i = 0; i < inputs; ++i) {
      const Pair a = { x[i], x[i] };
      #pragma clang loop unroll(full)
      for (int j = 0; j < 8; ++j) s[j] = s[j] + *weights++ * a;
    }
    #pragma clang loop unroll(full)
    for (int j = 0; j < 8; ++j) *y++ = s[j];
  }
}
