import { refine } from './morphology'
export interface FloodInput {
  pixels: ImageData
  x: number
  y: number
  tolerance: number
  contiguous: boolean
  gap: number
  expand: number
  antialias: boolean
}
self.onmessage = (e: MessageEvent<FloodInput>) => {
  const { pixels, x, y, tolerance, contiguous, gap, expand, antialias } = e.data,
    { width: w, height: h, data } = pixels
  const seed = (y * w + x) * 4,
    target = data.slice(seed, seed + 4)
  let region = new Uint8Array(w * h)
  for (let i = 0; i < region.length; i++) {
    const p = i * 4
    let distance = 0
    for (let c = 0; c < 4; c++) distance = Math.max(distance, Math.abs(data[p + c] - target[c]))
    if (distance <= tolerance) region[i] = 255
  }
  if (gap) {
    region = new Uint8Array(refine(refine(region, w, h, 'contract', gap), w, h, 'expand', gap))
  }
  if (contiguous) {
    const visited = new Uint8Array(w * h),
      queue = [y * w + x]
    while (queue.length) {
      const i = queue.pop()!
      if (!region[i] || visited[i]) continue
      const row = Math.floor(i / w),
        start = row * w,
        end = start + w
      let left = i,
        right = i
      while (left > start && region[left - 1] && !visited[left - 1]) left--
      while (right + 1 < end && region[right + 1] && !visited[right + 1]) right++
      visited.fill(255, left, right + 1)
      for (const dy of [-w, w]) {
        if (left + dy < 0 || right + dy >= visited.length) continue
        let span = false
        for (let j = left + dy; j <= right + dy; j++) {
          if (region[j] && !visited[j]) {
            if (!span) queue.push(j)
            span = true
          } else span = false
        }
      }
    }
    region = visited
  }
  if (expand) region = new Uint8Array(refine(region, w, h, 'expand', expand))
  if (antialias) {
    const soft = new Uint8Array(region)
    for (let j = 1; j < h - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const k = j * w + i
        if (region[k])
          soft[k] = Math.round(
            (4 * region[k] + region[k - 1] + region[k + 1] + region[k - w] + region[k + w]) / 8,
          )
      }
    region = soft
  }
  self.postMessage(region, { transfer: [region.buffer] })
}
