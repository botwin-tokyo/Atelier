import { readAbr } from 'ag-psd'
import { clamp, generatedTip, preset, sampledTip } from './tip'
import type { BrushImport } from './formats'
export function photoshop(bytes: Uint8Array, name: string) {
  const data = readAbr(bytes, { totalMemoryLimit: 160 * 1024 * 1024 }),
    out: BrushImport = { brushes: [], notes: [] }
  if (Math.max(data.brushes.length, data.samples.length) > 512)
    throw Error('This ABR exceeds 512 brushes.')
  const samples = new Map(data.samples.map((s) => [s.id, s])),
    used = new Set<string>()
  for (const [i, b] of data.brushes.entries()) {
    const s = b.shape,
      title = b.name || ('name' in s && s.name) || name + ' ' + (i + 1)
    try {
      let stamp: string
      if (s.type === 'computed') stamp = generatedTip(s.hardness, s.roundness, s.angle)
      else if (s.type === 'sampled') {
        const sample = samples.get(s.sampledData)
        if (!sample) throw Error('The referenced sample is missing.')
        used.add(sample.id)
        stamp = sampledTip(
          sample.bounds.w,
          sample.bounds.h,
          sample.alpha,
          s.angle,
          s.roundness,
          s.flipX,
          s.flipY,
        )
      } else throw Error('Requires the Photoshop bristle or erodible-tip engine.')
      const p = preset(title, stamp, s.size, s.spacingOn ? s.spacing : 0.08)
      p.pressure = !!(
        b.shapeDynamics?.sizeDynamics.control === 'pen pressure' ||
        b.toolOptions?.usePressureOverridesSize
      )
      p.flow = clamp((b.toolOptions?.flow ?? 100) / 100, 0, 1)
      p.opacity = clamp((b.toolOptions?.opacity ?? 100) / 100, 0, 1)
      out.brushes.push(p)
    } catch (e) {
      out.notes.push(title + ' — ' + String(e))
    }
  }
  for (const s of samples.values())
    if (!used.has(s.id)) {
      try {
        out.brushes.push(
          preset(
            name + ' sample ' + (out.brushes.length + 1),
            sampledTip(s.bounds.w, s.bounds.h, s.alpha),
            Math.max(s.bounds.w, s.bounds.h),
          ),
        )
      } catch (e) {
        out.notes.push('Sample ' + s.id + ' — ' + String(e))
      }
    }
  out.notes.push(
    'ABR imports readable tips and basic settings. Photoshop textures, mixing and advanced dynamics are omitted.',
  )
  return out
}
