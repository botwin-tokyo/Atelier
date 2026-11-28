// Separable sliding windows bound work per pixel independently of brush radius.
function pass(
  src: Uint8Array,
  w: number,
  h: number,
  r: number,
  op: 'min' | 'max' | 'mean',
  vertical: boolean,
) {
  const result = new Uint8Array(src.length),
    length = vertical ? h : w,
    lines = vertical ? w : h,
    stride = vertical ? w : 1
  const q = new Int32Array(length + 2 * r + 1)
  for (let line = 0; line < lines; line++) {
    const start = vertical ? line : line * w
    const read = (i: number) => (i < 0 || i >= length ? 0 : src[start + i * stride])
    let head = 0,
      tail = 0,
      sum = 0
    for (let i = -r; i < length + r; i++) {
      const val = read(i)
      if (op === 'mean') {
        sum += val
        if (i > r) sum -= read(i - 2 * r - 1)
      } else {
        while (tail > head && (op === 'max' ? read(q[tail - 1]) <= val : read(q[tail - 1]) >= val))
          tail--
        q[tail++] = i
        while (q[head] < i - 2 * r) head++
      }
      if (i >= r)
        result[start + (i - r) * stride] =
          op === 'mean' ? Math.round(sum / (2 * r + 1)) : read(q[head])
    }
  }
  return result
}
export function refine(src: Uint8Array, w: number, h: number, op: string, r: number) {
  const run = (a: Uint8Array, kind: 'min' | 'max' | 'mean') =>
    pass(pass(a, w, h, r, kind, false), w, h, r, kind, true)
  if (op === 'expand') return run(src, 'max')
  if (op === 'contract') return run(src, 'min')
  if (op === 'feather') return run(run(src, 'mean'), 'mean')
  if (op === 'smooth') return run(run(src, 'min'), 'max')
  const inner = run(src, 'min'),
    outer = run(src, 'max')
  return outer.map((v, i) => v - inner[i])
}
