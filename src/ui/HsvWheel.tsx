import { t } from '../i18n/locale'
import { useEffect, useRef } from 'react'
import { rgb, toHex, type HSV } from '../engine/color/model'
// A fixed upright edge keeps the visual bounding box centered as the hue changes.
const halfWidth = 43
const halfHeight = (halfWidth * 2) / Math.sqrt(3)
const span = halfWidth * 2
const vertices = [
  [halfWidth, 0],
  [-halfWidth, -halfHeight],
  [-halfWidth, halfHeight],
]
function weights(x: number, y: number) {
  const hue = (x + halfWidth) / span,
    black = (1 - hue + y / halfHeight) / 2
  return [hue, 1 - hue - black, black]
}
function closest(x: number, y: number) {
  if (weights(x, y).every((n) => n >= 0)) return [x, y]
  let distance = Infinity,
    point = [x, y]
  vertices.forEach(([ax, ay], i) => {
    const [bx, by] = vertices[(i + 1) % 3],
      dx = bx - ax,
      dy = by - ay,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))),
      px = ax + t * dx,
      py = ay + t * dy,
      d = Math.hypot(px - x, py - y)
    if (d < distance) {
      distance = d
      point = [px, py]
    }
  })
  return point
}
export function HsvWheel({ color, change }: { color: HSV; change: (c: HSV) => void }) {
  const ref = useRef<HTMLCanvasElement>(null),
    mode = useRef<'ring' | 'triangle' | null>(null),
    queued = useRef<HSV | null>(null),
    frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  useEffect(() => {
    const c = ref.current!,
      dpr = devicePixelRatio
    c.width = c.height = Math.round(180 * dpr)
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    g.translate(90, 90)
    const grad = g.createConicGradient(0, 0, 0)
    for (let i = 0; i <= 6; i++) grad.addColorStop(i / 6, toHex({ h: i * 60, s: 1, v: 1, a: 1 }))
    g.strokeStyle = grad
    g.lineWidth = 17
    g.beginPath()
    g.arc(0, 0, 77, 0, Math.PI * 2)
    g.stroke()
    const theta = (color.h * Math.PI) / 180
    g.save()
    g.beginPath()
    vertices.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    g.clip()
    // Barycentric RGB interpolation across each scan column.
    const hue = rgb(toHex({ ...color, s: 1, v: 1 }))
    for (let i = 0; i < span * dpr; i++) {
      const x = i / dpr,
        p = x / span,
        half = halfHeight * (1 - p),
        column = g.createLinearGradient(0, -half, 0, Math.max(-half + 0.001, half))
      column.addColorStop(0, 'rgb(' + hue.map((v) => v * p + 255 * (1 - p)).join(',') + ')')
      column.addColorStop(1, 'rgb(' + hue.map((v) => v * p).join(',') + ')')
      g.fillStyle = column
      g.fillRect(x - halfWidth, -halfHeight, 1 / dpr + 0.6, 2 * halfHeight)
    }
    g.restore()
    for (const [x, y] of [
      [77 * Math.cos(theta), 77 * Math.sin(theta)],
      [-halfWidth + span * color.s * color.v, halfHeight * (1 - color.v - (1 - color.s) * color.v)],
    ]) {
      g.beginPath()
      g.arc(x, y, 4, 0, Math.PI * 2)
      g.strokeStyle = '#181818'
      g.lineWidth = 3
      g.stroke()
      g.strokeStyle = 'white'
      g.lineWidth = 1
      g.stroke()
    }
  }, [color])
  function pick(e: React.PointerEvent<HTMLCanvasElement>, start = false) {
    const r = e.currentTarget.getBoundingClientRect(),
      x = ((e.clientX - r.left) * 180) / r.width - 90,
      y = ((e.clientY - r.top) * 180) / r.height - 90
    if (start) mode.current = Math.hypot(x, y) > 68 ? 'ring' : 'triangle'
    if (!mode.current) return
    let next = color
    if (mode.current === 'ring')
      next = { ...color, h: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 }
    else {
      const [px, py] = closest(x, y),
        [p, w] = weights(px, py),
        v = Math.max(0, Math.min(1, p + w))
      next = { ...color, s: v ? Math.max(0, Math.min(1, p / v)) : 0, v }
    }
    queued.current = next
    if (!frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0
        if (queued.current) change(queued.current)
      })
  }
  return (
    <canvas
      ref={ref}
      data-pen-drag=""
      tabIndex={0}
      aria-label={t('Hue ring and saturation triangle')}
      onKeyDown={(e) => {
        if (!e.key.startsWith('Arrow')) return
        e.preventDefault()
        const n = e.shiftKey ? 10 : 1
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
          change({ ...color, h: (color.h + (e.key === 'ArrowLeft' ? -n : n) + 360) % 360 })
        else
          change({
            ...color,
            v: Math.max(0, Math.min(1, color.v + (e.key === 'ArrowUp' ? n : -n) / 100)),
          })
      }}
      onPointerDown={(e) => {
        if (e.nativeEvent.isTrusted) e.currentTarget.setPointerCapture(e.pointerId)
        pick(e, true)
      }}
      onPointerMove={(e) => {
        if (e.buttons === 1) pick(e)
      }}
      onPointerUp={() => {
        mode.current = null
      }}
      onPointerCancel={() => {
        mode.current = null
      }}
    />
  )
}
