export const frameStats = { tiles: 0, bytes: 0, ms: 0, fps: 0 }
let previous = 0
export function recordFrame(start: number, tiles: number, bytes: number) {
  const delta = start - previous
  previous = start
  performance.clearMeasures('atelier:composite')
  performance.measure('atelier:composite', { start })
  frameStats.fps = delta > 0 && delta < 200 ? 1000 / delta : 0
  Object.assign(frameStats, { tiles, bytes, ms: performance.now() - start })
}
