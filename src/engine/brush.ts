import type { Tip } from './brushes/presets'
export type Tool =
  | 'brush'
  | 'eraser'
  | 'hand'
  | 'eyedropper'
  | 'marquee'
  | 'ellipse-select'
  | 'lasso'
  | 'polygon'
  | 'wand'
  | 'rectangle'
  | 'ellipse'
  | 'move'
  | 'transform'
  | 'crop'
  | 'fill'
  | 'gradient'
  | 'text'
  | 'zoom'
  | 'rotate'
export interface Brush {
  solid?: boolean
  autoSelect?: boolean
  showBounds?: boolean
  trim?: boolean
  angle?: number
  gap?: number
  expand?: number
  gradient?: 'linear' | 'radial' | 'reflected' | 'diamond' | 'angle'
  transparent?: boolean
  reverse?: boolean
  dither?: boolean
  blend?: import('./render/blends').Blend
  textStyle?: Partial<import('./tools/text').TextStyle>
  size: number
  color: string
  pressure: boolean
  stamp?: string
  tip?: Tip
  flow?: number
  opacity?: number
  spacing?: number
  stabilizer?: number
  stabilizerMode?: 'average' | 'pulled' | 'catch-up'
  selectionMode?: import('./selection/mask').Combine
  feather?: number
  antialias?: boolean
  tolerance?: number
  contiguous?: boolean
  marqueeStyle?: 'normal' | 'ratio' | 'fixed'
  shapeWidth?: number
  shapeHeight?: number
  sampleSize?: number
  sampleAll?: boolean
  mousePressure?: number
  tool: Tool
}
export interface Point {
  t?: number
  twist?: number
  tiltX?: number
  tiltY?: number
  x: number
  y: number
  pressure: number
}
export function penPoint(e: PointerEvent, rect: DOMRect, width: number, height: number): Point {
  return {
    x: ((e.clientX - rect.left) * width) / rect.width,
    y: ((e.clientY - rect.top) * height) / rect.height,
    pressure: e.pointerType === 'pen' ? Math.max(0.025, Math.sqrt(e.pressure)) : 1,
  }
}
export function draw(g: CanvasRenderingContext2D, brush: Brush, from: Point, to: Point) {
  g.globalCompositeOperation = brush.tool === 'eraser' ? 'destination-out' : 'source-over'
  g.fillStyle = g.strokeStyle = brush.color
  const radius = Math.max(0.25, (brush.size * (brush.pressure ? to.pressure : 1)) / 2)
  g.lineCap = 'round'
  g.lineWidth = radius * 2
  g.beginPath()
  g.moveTo(from.x, from.y)
  g.lineTo(to.x, to.y)
  g.stroke()
  g.beginPath()
  g.arc(to.x, to.y, radius, 0, Math.PI * 2)
  g.fill()
}
