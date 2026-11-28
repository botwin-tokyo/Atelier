export function brushPressure(raw: number, exponent: number, fullForce: number, minimum: number) {
  const p = Math.min(1, Math.max(0, raw) / Math.max(0.008, fullForce))
  return minimum + (1 - minimum) * Math.pow(p, exponent)
}
// Use a percentile so a single hard landing does not flatten the rest of the curve.
export function comfortableForce(samples: number[]) {
  const sorted = samples.filter((v) => v > 0 && Number.isFinite(v)).sort((a, b) => a - b)
  if (sorted.length < 8) return undefined
  return Math.max(0.008, Math.min(1, sorted[Math.floor((sorted.length - 1) * 0.85)] * 1.2))
}
