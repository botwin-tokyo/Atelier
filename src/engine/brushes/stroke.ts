import type { Brush, Point } from '../brush'
import type { Tip } from './presets'
import type { Bounds } from '../render/raster'

type Paint = (bounds: Bounds, render: (g: CanvasRenderingContext2D) => void) => void
const tips = new Map<string, HTMLCanvasElement>()
function tipImage(tip: Tip, color: string, stamp?: string) {
  const key = (stamp ?? tip) + color,
    existing = tips.get(key)
  if (existing) return existing
  const c = document.createElement('canvas')
  const side = stamp?.length === 49152 ? 192 : 96
  c.width = c.height = side
  const g = c.getContext('2d')!
  g.fillStyle = color
  if (stamp && stamp.length === (side * side * 4) / 3) {
    const alpha = atob(stamp),
      img = g.createImageData(side, side)
    for (let i = 0; i < alpha.length; i++) img.data[i * 4 + 3] = alpha.charCodeAt(i)
    g.putImageData(img, 0, 0)
    g.globalCompositeOperation = 'source-in'
    g.fillRect(0, 0, side, side)
  } else if (tip === 'ink' || tip === 'flat') {
    g.beginPath()
    g.ellipse(48, 48, 47, tip === 'flat' ? 17 : 47, 0, 0, 2 * Math.PI)
    g.fill()
  } else {
    // A graphite core remains visible when a textured stamp is reduced to a few pixels.
    if (tip === 'pencil') {
      g.globalAlpha = 0.68
      g.beginPath()
      g.ellipse(48, 48, 30, 26, 0, 0, 2 * Math.PI)
      g.fill()
    }
    let seed = 71347
    const rng = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const count = tip === 'pencil' ? 4100 : tip === 'charcoal' ? 1800 : 150
    for (let i = 0; i < count; i++) {
      const a = rng() * 2 * Math.PI,
        d = Math.sqrt(rng()) * 46,
        r = tip === 'charcoal' ? 1 + rng() * 3 : 0.8 + rng() * 1.8
      g.globalAlpha = (1 - d / 55) * (0.15 + 0.85 * rng())
      g.fillRect(48 + Math.cos(a) * d, 48 + Math.sin(a) * d, r, r)
    }
  }
  if (tips.size >= 64) tips.delete(tips.keys().next().value!)
  tips.set(key, c)
  return c
}
export class BrushStroke {
  private previous?: Point
  private previous2?: Point
  private raw?: Point
  private carry = 0
  private seed = 19373
  private positions = new Float64Array(60)
  private sampleCount = 0
  private sampleHead = 0
  private tip: HTMLCanvasElement
  constructor(
    private brush: Brush,
    private paint: Paint,
    private scale = 1,
  ) {
    this.tip = tipImage(brush.tip ?? 'ink', brush.color, brush.stamp)
  }
  private noise() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  private size(p: number) {
    return Math.max(0.5, this.brush.size * (this.brush.pressure ? p : 1))
  }
  private dab(pt: Point, direction: number) {
    const kind = this.brush.tip ?? 'ink',
      d = this.size(pt.pressure),
      scatter = kind === 'texture' ? d * 0.18 : 0
    const x = pt.x + (this.noise() - 0.5) * scatter,
      y = pt.y + (this.noise() - 0.5) * scatter
    const angle =
      kind === 'flat'
        ? pt.tiltX || pt.tiltY
          ? Math.atan2(pt.tiltY ?? 0, pt.tiltX ?? 0)
          : direction
        : kind === 'ink'
          ? 0
          : this.noise() * Math.PI * 2
    const r = d * 0.72 + 2
    this.paint({ x: x - r, y: y - r, right: x + r, bottom: y + r }, (g) => {
      g.save()
      g.translate(x, y)
      g.rotate(angle)
      g.globalAlpha =
        (this.brush.flow ?? 1) *
        (this.brush.pressure && kind === 'pencil' ? 0.65 + 0.35 * pt.pressure : 1)
      g.drawImage(this.tip, -d / 2, -d / 2, d, d)
      g.restore()
    })
  }
  private filtered(p: Point) {
    const n = this.brush.stabilizer ?? 0,
      mode = this.brush.stabilizerMode ?? 'average'
    if (!n || !this.previous) return p
    if (mode === 'pulled') {
      const dx = p.x - this.previous.x,
        dy = p.y - this.previous.y,
        dist = Math.hypot(dx, dy)
      const lag = Math.min(dist, (n * 4) / this.scale)
      if (!dist) return p
      return { ...p, x: p.x - (dx / dist) * lag, y: p.y - (dy / dist) * lag }
    }
    const capacity = Math.min(30, Math.max(1, Math.round(n * 3)))
    this.positions[this.sampleHead * 2] = p.x
    this.positions[this.sampleHead * 2 + 1] = p.y
    this.sampleHead = (this.sampleHead + 1) % capacity
    this.sampleCount = Math.min(this.sampleCount + 1, capacity)
    let x = 0,
      y = 0
    for (let age = 0; age < this.sampleCount; age++) {
      const index = (this.sampleHead + capacity - 1 - age) % capacity,
        weight = this.sampleCount - age
      x += this.positions[index * 2] * weight
      y += this.positions[index * 2 + 1] * weight
    }
    const weight = (this.sampleCount * (this.sampleCount + 1)) / 2
    return { ...p, x: x / weight, y: y / weight }
  }
  private segment(p: Point) {
    const a = this.previous
    if (!a) {
      this.dab(p, 0)
      this.previous = p
      return
    }
    const dx = p.x - a.x,
      dy = p.y - a.y,
      dist = Math.hypot(dx, dy)
    if (!dist) return
    const prior = this.previous2 ?? { x: a.x - dx, y: a.y - dy }
    // Evaluate a Catmull-Rom segment, extrapolating its final tangent for immediate feedback.
    const m0x = (p.x - prior.x) / 2,
      m0y = (p.y - prior.y) / 2
    const step = Math.max(
      0.5,
      (this.brush.spacing ?? 0.08) * this.size((a.pressure + p.pressure) / 2),
    )
    let pos = step - this.carry
    for (; pos <= dist; pos += step) {
      const t = Math.max(0, pos / dist),
        u = t * t,
        v = u * t,
        h00 = 2 * v - 3 * u + 1,
        h10 = v - 2 * u + t,
        h01 = 3 * u - 2 * v,
        h11 = v - u
      this.dab(
        {
          ...p,
          x: h00 * a.x + h10 * m0x + h01 * p.x + h11 * dx,
          y: h00 * a.y + h10 * m0y + h01 * p.y + h11 * dy,
          pressure: a.pressure + (p.pressure - a.pressure) * t,
        },
        Math.atan2(dy, dx),
      )
    }
    this.carry = (this.carry + dist) % step
    this.previous2 = a
    this.previous = p
  }
  add(p: Point) {
    this.raw = p
    this.segment(this.filtered(p))
  }
  finish() {
    if (this.raw && this.brush.stabilizerMode === 'catch-up') this.segment(this.raw)
  }
}
