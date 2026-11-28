export interface View {
  zoom: number | null // null fits the document in the current viewport
  rotation: number
  flip: boolean
  panX: number
  panY: number
}
export const fitted = (): View => ({ zoom: null, rotation: 0, flip: false, panX: 0, panY: 0 })
export interface Frame {
  fitInset?: number
  width: number
  height: number
  documentWidth: number
  documentHeight: number
}
export function matrix(view: View, frame: Frame) {
  const { width: w, height: h, documentWidth: dw, documentHeight: dh } = frame
  const angle = (view.rotation * Math.PI) / 180
  const c = Math.abs(Math.cos(angle)),
    s = Math.abs(Math.sin(angle))
  const padding = 2 * (frame.fitInset ?? 24)
  const fit = Math.max(
    0.01,
    Math.min((w - padding) / (dw * c + dh * s), (h - padding) / (dw * s + dh * c)),
  )
  const scale = view.zoom ?? fit
  const m = new DOMMatrix()
    .translate(w / 2 + view.panX, h / 2 + view.panY)
    .rotate(view.rotation)
    .scale(scale * (view.flip ? -1 : 1), scale)
    .translate(-dw / 2, -dh / 2)
  return { m, inverse: m.inverse(), scale, fit }
}
export function zoomAt(view: View, frame: Frame, zoom: number, x: number, y: number): View {
  const before = matrix(view, frame)
  const anchor = before.inverse.transformPoint({ x, y })
  const next = { ...view, zoom: Math.min(64, Math.max(0.01, zoom)) }
  const projected = matrix(next, frame).m.transformPoint(anchor)
  return { ...next, panX: next.panX + x - projected.x, panY: next.panY + y - projected.y }
}
export function visibleBounds(inverse: DOMMatrix, width: number, height: number) {
  const corners = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ].map(([x, y]) => inverse.transformPoint({ x, y }))
  return {
    left: Math.min(...corners.map((p) => p.x)),
    top: Math.min(...corners.map((p) => p.y)),
    right: Math.max(...corners.map((p) => p.x)),
    bottom: Math.max(...corners.map((p) => p.y)),
    corners,
  }
}

export const zoomSteps = [
  1, 2, 3, 5, 8, 12.5, 17, 25, 33, 50, 67, 100, 150, 200, 300, 400, 600, 800, 1200, 1600, 3200,
  6400,
]
export function nextZoom(scale: number, inward: boolean) {
  const percent = scale * 100
  return (
    (inward
      ? (zoomSteps.find((z) => z > percent + 0.01) ?? 6400)
      : ([...zoomSteps].reverse().find((z) => z < percent - 0.01) ?? 1)) / 100
  )
}
