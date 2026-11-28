import { photoshop } from './photoshop'
import { unzipSync } from 'fflate'
import type { Preset } from '../../engine/brushes/presets'
import { procreateSettings } from './procreate'
import { krita } from './krita'
import { gbr, gih, vbr } from './gimp'
import { bitmapTip, checkDimensions, clamp, generatedTip, preset } from './tip'

export interface BrushImport {
  brushes: Preset[]
  notes: string[]
}
const result = (): BrushImport => ({ brushes: [], notes: [] })
const raster = /\.(png|jpe?g|webp)$/i
const ext = (name: string) => name.split('.').pop()?.toLowerCase()
const basename = (path: string) =>
  path
    .split('/')
    .pop()!
    .replace(/\.[^.]+$/, '')
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))
const limit = 512

async function image(bytes: Uint8Array, name: string, procreate = false, inverted = false) {
  const type =
    ext(name) === 'png' ? 'image/png' : ext(name) === 'webp' ? 'image/webp' : 'image/jpeg'
  const source = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type }))
  try {
    checkDimensions(source.width, source.height)
    return preset(
      basename(name),
      bitmapTip(
        source,
        source.width,
        source.height,
        procreate ? (inverted ? 'inverted-shape' : 'shape') : 'image',
      ),
      Math.max(source.width, source.height),
    )
  } finally {
    source.close()
  }
}

function mypaint(bytes: Uint8Array, name: string) {
  const data = JSON.parse(new TextDecoder().decode(bytes)),
    settings = data.settings
  if (!settings || !Number.isFinite(settings.radius_logarithmic?.base_value))
    throw Error('Choose a JSON MyPaint brush with radius settings.')
  const base = (key: string, fallback: number) =>
    Number.isFinite(settings[key]?.base_value) ? (settings[key].base_value as number) : fallback
  const p = preset(
    name,
    generatedTip(
      base('hardness', 0.8),
      1 / Math.max(1, base('elliptical_dab_ratio', 1)),
      base('elliptical_dab_angle', 0),
    ),
    2 * Math.exp(base('radius_logarithmic', 2)),
    0.5 / Math.max(0.1, base('dabs_per_actual_radius', 2)),
  )
  p.opacity = clamp(base('opaque', 1), 0, 1)
  p.pressure = !!settings.radius_logarithmic.inputs?.pressure?.length
  return {
    brushes: [p],
    notes: [
      'MyPaint imports basic nib geometry, opacity and size pressure. Mixing and input curves are omitted.',
    ],
  }
}

async function archive(bytes: Uint8Array, filename: string, depth: number): Promise<BrushImport> {
  const kind = ext(filename),
    pro = kind === 'brush' || kind === 'brushset',
    bundle = kind === 'bundle'
  let total = 0,
    count = 0
  const roots = new Set<string>(),
    out = result()
  let nativeFiles = false
  if (kind === 'zip')
    unzipSync(bytes, {
      filter: (e) => {
        if (
          !e.name.split('/').some((p) => p.startsWith('.') || p === '__MACOSX') &&
          /\.(abr|gbr|gih|vbr|myb|kpp|brushset|brush|bundle)$/i.test(e.name)
        )
          nativeFiles = true
        return false
      },
    })
  const entries = unzipSync(bytes, {
    filter(entry) {
      const path = entry.name
      if (path.split('/').some((p) => p.startsWith('.') || p === '__MACOSX')) return false
      if (pro && /^(?:[^/]+\/)?Brush\.archive$/i.test(path))
        roots.add(path.slice(0, -'Brush.archive'.length))
      const wanted = pro
        ? /^(?:[^/]+\/)?(?:Shape\.png|Brush\.archive)$/i.test(path)
        : bundle
          ? /^paintoppresets\/[^/]+\.kpp$/i.test(path) ||
            /^brushes\/[^/]+\.(png|jpe?g|webp|gbr|gih|vbr|abr)$/i.test(path)
          : /\.(abr|gbr|gih|vbr|myb|kpp|brushset|brush|bundle)$/i.test(path) ||
            (!nativeFiles && raster.test(path) && !/preview|thumbnail|quicklook/i.test(path))
      if (!wanted) return false
      total += entry.originalSize
      if (++count > limit || total > 128 * 1024 ** 2 || entry.originalSize > 64 * 1024 ** 2)
        throw Error('Brush archive exceeds the unpacked size or entry limit.')
      return true
    },
  })
  if (pro) {
    for (const root of roots)
      if (!Object.keys(entries).some((p) => p.toLowerCase() === (root + 'Shape.png').toLowerCase()))
        out.notes.push(
          (root.slice(0, -1) || basename(filename)) +
            ' — shape is stored in Procreate and was skipped.',
        )
    out.notes.push(
      'Procreate imports embedded shapes only. Grain, dynamics and built-in shapes require Procreate.',
    )
  }
  const consumed = new Set<string>()
  if (bundle) {
    const cache = new Map<string, Preset[]>()
    for (const [path, content] of Object.entries(entries).filter(([p]) => ext(p) === 'kpp')) {
      consumed.add(path)
      try {
        const k = await krita(content, basename(path), async (file) => {
          const target = 'brushes/' + file
          if (!Object.hasOwn(entries, target)) throw Error('Missing brush resource ' + file + '.')
          let tips = cache.get(target)
          if (!tips) {
            const decoded = await decode(target, entries[target], depth + 1)
            tips = decoded.brushes
            out.notes.push(...decoded.notes)
            cache.set(target, tips)
          }
          consumed.add(target)
          return tips
        })
        out.brushes.push(...k.brushes)
        out.notes.push(...k.notes)
      } catch (e) {
        out.notes.push(path + ' — ' + reason(e))
      }
      if (out.brushes.length > limit) throw Error('Archive exceeds 512 output tips.')
    }
  }
  for (const [path, content] of Object.entries(entries)) {
    if (consumed.has(path) || (pro && !/Shape\.png$/i.test(path))) continue
    if (out.brushes.length >= limit) throw Error('Archive exceeds 512 output tips.')
    try {
      if (pro) {
        const root = path.slice(0, -'Shape.png'.length)
        const archive = Object.keys(entries).find(
          (p) => p.toLowerCase() === (root + 'Brush.archive').toLowerCase(),
        )
        let settings: ReturnType<typeof procreateSettings> | undefined
        if (archive)
          try {
            settings = procreateSettings(entries[archive])
          } catch {
            out.notes.push(path + ' — could only read the shape.')
          }
        const brush = await image(content, path, true, settings?.inverted)
        brush.name =
          settings?.name ||
          (kind === 'brush'
            ? basename(filename)
            : basename(filename) + ' · ' + (out.brushes.length + 1))
        if (settings?.spacing !== undefined) brush.spacing = clamp(settings.spacing, 0.01, 10)
        out.brushes.push(brush)
      } else {
        const decoded = await decode(path, content, depth + 1)
        out.brushes.push(...decoded.brushes)
        out.notes.push(...decoded.notes)
      }
    } catch (e) {
      out.notes.push(path + ' — ' + reason(e))
    }
    if (out.brushes.length > limit) throw Error('Archive exceeds 512 output tips.')
  }
  return out
}

export async function decode(name: string, bytes: Uint8Array, depth = 0): Promise<BrushImport> {
  const base = basename(name)
  let out: BrushImport
  switch (ext(name)) {
    case 'abr':
      out = photoshop(bytes, base)
      break
    case 'gbr':
      out = { brushes: [gbr(bytes, base).brush()], notes: [] }
      break
    case 'gih':
      out = gih(bytes, base)
      break
    case 'vbr':
      out = { brushes: [vbr(bytes)], notes: [] }
      break
    case 'kpp':
      out = await krita(bytes, base)
      break
    case 'myb':
      out = mypaint(bytes, base)
      break
    case 'brush':
    case 'brushset':
    case 'zip':
    case 'bundle':
      if (depth > 1) throw Error('Too many nested brush archives.')
      out = await archive(bytes, name, depth)
      break
    default:
      if (!raster.test(name))
        throw Error('Unsupported brush format. Try an ABR or export the brush tip as PNG.')
      out = { brushes: [await image(bytes, name)], notes: [] }
  }
  if (!out.brushes.length)
    throw Error(
      out.notes.length
        ? 'No usable tips. ' + [...new Set(out.notes)].join(' ')
        : 'No supported brush tips found.',
    )
  out.notes = [...new Set(out.notes)]
  return out
}
