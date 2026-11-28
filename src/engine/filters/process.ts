import type { Effect } from './catalog'
export function processPixels(
  image: ImageData,
  effect: Effect,
  v: number[],
  blurred?: Uint8ClampedArray,
) {
  const { width: w, height: h, data } = image,
    out = new Uint8ClampedArray(data),
    r = v[0] ?? 1
  const idx = (x: number, y: number) =>
    4 * (Math.max(0, Math.min(w - 1, x)) + Math.max(0, Math.min(h - 1, y)) * w)
  const lum = (k: number) => 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]
  const angle = ((v[1] ?? 0) * Math.PI) / 180,
    cs = Math.cos(angle),
    sn = Math.sin(angle)
  if (!blurred && ['Gaussian Blur', 'Box Blur', 'Unsharp Mask', 'High Pass'].includes(effect)) {
    const weights = Array.from({ length: 2 * r + 1 }, (_, i) =>
        effect === 'Box Blur' ? 1 : Math.exp(-0.5 * ((i - r) / Math.max(0.5, r / 2)) ** 2),
      ),
      sum = weights.reduce((a, b) => a + b)
    let input: Uint8ClampedArray = data
    for (let axis = 0; axis < 2; axis++) {
      const dst = new Uint8ClampedArray(data.length)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          for (let c = 0; c < 4; c++) {
            let value = 0
            for (let k = -r; k <= r; k++)
              value += weights[k + r] * input[idx(x + (axis ? 0 : k), y + (axis ? k : 0)) + c]
            dst[(y * w + x) * 4 + c] = value / sum
          }
      input = dst
    }
    blurred = input
  }
  const lut = Array.from({ length: 256 }, (_, n) => {
    if (effect === 'Levels')
      return (
        255 * Math.pow(Math.max(0, Math.min(1, (n - v[0]) / Math.max(1, v[1] - v[0]))), 100 / v[2])
      )
    if (effect === 'Curves') {
      const stops = [0, ...v, 255],
        p = (n * 4) / 255,
        i = Math.min(3, Math.floor(p))
      return stops[i] + (stops[i + 1] - stops[i]) * (p - i)
    }
    if (effect === 'Brightness / Contrast') {
      const contrast = (100 + v[1]) / (101 - v[1])
      return (n - 127.5) * contrast + 127.5 + v[0] * 2.55
    }
    return n
  })
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4,
        L = lum(k)
      if (effect === 'Extract Lines') {
        out[k] = out[k + 1] = out[k + 2] = 0
        out[k + 3] = data[k + 3] * (1 - L / 255)
        continue
      }
      if (effect === 'Offset') {
        const j = idx((((x - v[0]) % w) + w) % w, (((y - v[1]) % h) + h) % h)
        out.set(data.subarray(j, j + 4), k)
        continue
      }
      if (effect === 'Hue / Saturation') {
        const a = (v[0] * Math.PI) / 180,
          s = 1 + v[1] / 100,
          rr = data[k],
          gg = data[k + 1],
          bb = data[k + 2]
        const Y = 0.299 * rr + 0.587 * gg + 0.114 * bb,
          I = 0.596 * rr - 0.274 * gg - 0.322 * bb,
          Q = 0.211 * rr - 0.523 * gg + 0.312 * bb
        const u = (I * Math.cos(a) - Q * Math.sin(a)) * s,
          z = (I * Math.sin(a) + Q * Math.cos(a)) * s
        out[k] = Y + 0.956 * u + 0.621 * z
        out[k + 1] = Y - 0.272 * u - 0.647 * z
        out[k + 2] = Y - 1.106 * u + 1.703 * z
        continue
      }
      for (let c = 0; c < 4; c++) {
        const n = data[k + c]
        let next = n
        if (effect === 'Gaussian Blur' || effect === 'Box Blur') next = blurred![k + c]
        else if (effect === 'Motion Blur') {
          let sum = 0
          for (let p = -r; p <= r; p++)
            sum += data[idx(x + Math.round(cs * p), y + Math.round(sn * p)) + c]
          next = sum / (2 * r + 1)
        } else if (c === 3) continue
        else
          switch (effect) {
            case 'Invert':
              next = 255 - n
              break
            case 'Desaturate':
              next = L
              break
            case 'Levels':
            case 'Curves':
            case 'Brightness / Contrast':
              next = lut[n]
              break
            case 'Threshold':
              next = L >= r ? 255 : 0
              break
            case 'Posterize':
              next = (Math.round((n * (r - 1)) / 255) * 255) / (r - 1)
              break
            case 'Color Balance':
              next = n + v[c]
              break
            case 'High Pass':
              next = 128 + n - blurred![k + c]
              break
            case 'Unsharp Mask':
              next = n + ((n - blurred![k + c]) * v[1]) / 100
              break
            case 'Sharpen':
              next =
                n +
                (r / 100) *
                  (4 * n -
                    data[idx(x - 1, y) + c] -
                    data[idx(x + 1, y) + c] -
                    data[idx(x, y - 1) + c] -
                    data[idx(x, y + 1) + c])
              break
            case 'Add Noise':
              next = n + (((Math.imul(k + c + 37, 1103515245) >>> 8) % 1024) / 1023 - 0.5) * r * 2
              break
            case 'Median': {
              const values = []
              for (let a = -1; a <= 1; a++)
                for (let b = -1; b <= 1; b++) values.push(data[idx(x + a, y + b) + c])
              next = values.sort((a, b) => a - b)[4]
              break
            }
            case 'Find Edges':
              next = Math.hypot(
                lum(idx(x + 1, y)) - lum(idx(x - 1, y)),
                lum(idx(x, y + 1)) - lum(idx(x, y - 1)),
              )
              break
            case 'Emboss':
              next = 128 + ((data[idx(x + 1, y + 1) + c] - data[idx(x - 1, y - 1) + c]) * r) / 100
              break
          }
        out[k + c] = next
      }
    }
  return new ImageData(new Uint8ClampedArray(out), w, h)
}
