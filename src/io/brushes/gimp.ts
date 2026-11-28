import { checkDimensions, generatedTip, preset, sampledTip } from './tip'
const decoder = new TextDecoder()
export function gbr(bytes: Uint8Array, fallback: string) {
  if (bytes.length < 20) throw Error('Incomplete GIMP brush header.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const header = view.getUint32(0),
    version = view.getUint32(4),
    w = view.getUint32(8),
    h = view.getUint32(12),
    depth = view.getUint32(16)
  checkDimensions(w, h)
  if (version !== 1 && version !== 2) throw Error('Unsupported GIMP brush version.')
  const start = version === 1 ? 20 : 28,
    end = header + w * h * depth
  if (
    header < start ||
    header > bytes.length ||
    end > bytes.length ||
    (version === 2 && view.getUint32(20) !== 0x47494d50)
  )
    throw Error('Invalid GIMP brush header or truncated pixels.')
  if (depth !== 1 && depth !== 4) throw Error('Unsupported GIMP brush color depth.')
  const name = decoder.decode(bytes.subarray(start, header)).split('\0')[0].trim() || fallback
  const alpha =
    depth === 1
      ? bytes.subarray(header, end)
      : Uint8Array.from({ length: w * h }, (_, i) => bytes[header + 4 * i + 3])
  return {
    brush: () =>
      preset(
        name,
        sampledTip(w, h, alpha),
        Math.max(w, h),
        version === 1 ? 0.25 : view.getUint32(24) / 100,
      ),
    end,
  }
}

export function gih(bytes: Uint8Array, fallback: string) {
  const first = bytes.indexOf(10),
    second = bytes.indexOf(10, first + 1)
  if (first < 0 || second < 0 || second > 8192) throw Error('Invalid GIMP image hose header.')
  const name = decoder.decode(bytes.subarray(0, first)).trim() || fallback
  const count = Number(
    decoder
      .decode(bytes.subarray(first + 1, second))
      .trim()
      .split(/\s+/)[0],
  )
  if (!Number.isInteger(count) || count < 1 || count > 512)
    throw Error('Image hose must contain 1–512 tips.')
  let offset = second + 1
  const brushes = [],
    notes = ['Image-hose frames import as separate selectable tips.']
  for (let i = 0; i < count; i++) {
    const title = count === 1 ? name : name + ' · ' + (i + 1)
    try {
      const frame = gbr(bytes.subarray(offset), title)
      offset += frame.end
      try {
        brushes.push({ ...frame.brush(), name: title })
      } catch (e) {
        notes.push(title + ' — ' + String(e))
      }
    } catch (e) {
      notes.push(title + ' — ' + String(e))
      break
    }
  }
  return { brushes, notes }
}

export function vbr(bytes: Uint8Array) {
  const [magic, version, name, ...lines] = decoder
    .decode(bytes)
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim())
  if (magic !== 'GIMP-VBR' || !['1.0', '1.5'].includes(version))
    throw Error('Unsupported generated GIMP brush.')
  const newer = version === '1.5',
    shape = newer ? lines.shift() : 'circle'
  const [spacing, radius, spikes, hardness, aspect, angle] = (
    newer ? lines : [...lines.slice(0, 2), '2', ...lines.slice(2)]
  ).map(Number)
  if (
    ![spacing, radius, spikes, hardness, aspect, angle].every(Number.isFinite) ||
    radius <= 0 ||
    aspect < 1 ||
    !['circle', 'square', 'diamond'].includes(shape ?? '')
  )
    throw Error('Invalid generated GIMP tip settings.')
  return preset(
    name,
    generatedTip(hardness, 1 / aspect, angle, shape, spikes),
    radius * 2,
    spacing / 100,
  )
}
