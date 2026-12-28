// Run node tests/emitDense.mjs for COMPACT in src/fastPolicy.ts.
// Reproducible WebAssembly emitter for the inner matrix kernel. Avoids
// needing a C compiler or target-specific code generation in the browser.
// Call signature matches tests/fastPolicy.c, with strictly positive sizes.
function unsigned(n) {
  const bytes = [];
  while (n >= 128) {bytes.push((n & 127) | 128);n >>>= 7}
  bytes.push(n);
  return bytes;
}
const positive = n => {
  const b = unsigned(n);
  if(b.at(-1) & 64){b[b.length-1] |= 128;b.push(0)}
  return b;
};
const section = (i, arr) => [i,...unsigned(arr.length),...arr];
const label = s => [s.length,...new TextEncoder().encode(s)];
const simd = n => [0xfd,...unsigned(n)];
const get = i => [0x20,i], set = i => [0x21,i];
const advance = (i,n) => [...get(i),0x41,...positive(n),0x6a,...set(i)];
const countdown = i => [...get(i),0x41,1,0x6b,0x22,i,0x0d,0,0x0b];
const contiguous = (k,n) => [...simd(k),4,...unsigned(n)];
export function emitDense({tile=16,unroll=1,fma=true,fp32=true}={}) {
  // Accumulate a pair of independent outputs per SIMD register, preserving
  // the original order of addition. Each float32 x float32 product fits
  // exactly in float64, so a fused multiply-add has the same result as
  // separately rounded multiply and add on every finite policy input.
  const pairs=tile/2, stride=fp32?8:16;
  if(!(pairs>0&&pairs<48&&Number.isInteger(pairs)&&Number.isInteger(unroll)&&unroll>=1&&unroll<=16))throw Error('Invalid emitter shape');
  // Each stored pair occupies 8 bytes. load64_zero then promote_low_f32x4
  // widens the pair before multiplication. The full-size layout and other
  // tile shapes are for one-at-a-time comparisons in evidence/kernel.
  const weight = j => [...get(0),...(fp32?
      [...simd(0x5d),3,...unsigned(j*8),...simd(0x5f)]:
      contiguous(0,j*16))];
  // w, x, y, input groups, tiles. Locals 5 and 6 hold x cursor/input
  // groups left, 7 holds x broadcast, 8 onwards are output pairs.
  const body = [2,2,0x7f,1+pairs,0x7b,0x03,0x40];
  for(let j=0;j<pairs;j++)body.push(...weight(j),...set(j+8));
  body.push(...advance(0,pairs*stride),...get(1),...set(5),...get(3),...set(6),0x03,0x40);
  for(let u=0;u<unroll;u++){
    body.push(...get(5),...simd(10),3,...unsigned(8*u),...set(7));
    for(let j=0;j<pairs;j++){
      body.push(...weight(j+u*pairs),...get(7));
      if(fma)body.push(...get(8+j),...simd(0x107));
      else body.push(...simd(0xf2),...get(8+j),...simd(0xf0));
      body.push(...set(8+j));
    }
  }
  // Move the weight and input pointers and repeat until all columns
  // in the current tile have contributed, then store its output pairs.
  body.push(...advance(0,pairs*stride*unroll),...advance(5,8*unroll),...countdown(6));
  for(let j=0;j<pairs;j++)body.push(...get(2),...get(8+j),...contiguous(11,16*j));
  body.push(...advance(2,pairs*16),...countdown(4),0x0b);
  return Uint8Array.from([
    0,0x61,0x73,0x6d,1,0,0,0,
    ...section(1,[1,0x60,5,0x7f,0x7f,0x7f,0x7f,0x7f,0]),
    ...section(3,[1,0]),
    ...section(5,[1,0,1]),
    ...section(7,[2,...label('memory'),2,0,...label('dense'),0,0]),
    ...section(10,[1,...unsigned(body.length),...body])
  ]);
}

if (import.meta.main) console.log(Buffer.from(emitDense()).toString('base64'));
