import { SaxesParser } from 'saxes'
import type { Preset } from '../../engine/brushes/presets'
import { clamp, generatedTip, preset } from './tip'

async function metadata(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder()
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a)
    throw Error('Invalid Krita preset.')
  for (let p = 8; p + 12 <= bytes.length;) {
    const length = view.getUint32(p),
      type = decoder.decode(bytes.subarray(p + 4, p + 8)),
      start = p + 8
    if (start + length + 4 > bytes.length) throw Error('Incomplete Krita preset.')
    p += length + 12
    if (type !== 'tEXt' && type !== 'zTXt') continue
    const text = bytes.subarray(start, start + length),
      keyEnd = text.indexOf(0)
    if (decoder.decode(text.subarray(0, keyEnd)) !== 'preset') continue
    const payload = text.subarray(keyEnd + 1)
    if (payload.length > 4 * 1024 ** 2) throw Error('Krita preset metadata exceeds 4 MiB.')
    if (type === 'tEXt') return decoder.decode(payload)
    if (payload[0] !== 0) throw Error('Unknown Krita preset compression.')
    const reader = new Blob([new Uint8Array(payload.subarray(1))])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'))
      .getReader()
    let size = 0,
      xml = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return xml + decoder.decode()
      size += value.length
      if (size > 4 * 1024 ** 2) {
        await reader.cancel()
        throw Error('Krita preset metadata exceeds 4 MiB.')
      }
      xml += decoder.decode(value, { stream: true })
    }
  }
  throw Error('Missing Krita preset metadata.')
}

export async function krita(
  bytes: Uint8Array,
  name: string,
  lookup?: (file: string) => Promise<Preset[]>,
) {
  const params: Record<string, string> = Object.create(null)
  let key = '',
    engine = ''
  const parser = new SaxesParser()
  parser.on('opentag', (tag) => {
    if (tag.name === 'Preset') {
      name = tag.attributes.name || name
      engine = tag.attributes.paintopid
    }
    if (tag.name === 'param') {
      key = tag.attributes.name
      params[key] = ''
    }
  })
  const value = (text: string) => {
    if (key) params[key] += text
  }
  parser.on('text', value)
  parser.on('cdata', value)
  parser.on('closetag', (tag) => {
    if (tag.name === 'param') key = ''
  })
  parser.write(await metadata(bytes)).close()
  if (engine !== 'paintbrush' || !params.brush_definition)
    throw Error('Requires the Krita ' + (engine || 'unknown') + ' paint engine.')
  let shape: Record<string, string> = {},
    mask: Record<string, string> = {}
  const brushXml = new SaxesParser()
  brushXml.on('opentag', (tag) => {
    if (tag.name === 'Brush') shape = tag.attributes
    if (tag.name === 'MaskGenerator') mask = tag.attributes
  })
  brushXml.write(params.brush_definition.trim()).close()
  const number = (str: string | undefined, fallback: number) =>
    str && Number.isFinite(Number(str)) ? Number(str) : fallback
  const spacing = number(shape.spacing, 0.12)
  let tips: Preset[]
  if (shape.type === 'auto_brush' && mask.diameter) {
    const hardness = (number(mask.hfade, 1) + number(mask.vfade, 1)) / 2
    tips = [
      preset(
        name,
        generatedTip(
          hardness,
          number(mask.ratio, 1),
          (number(shape.angle, 0) * 180) / Math.PI,
          mask.type === 'rect' ? 'square' : 'circle',
          number(mask.spikes, 2),
        ),
        number(mask.diameter, 24),
        spacing,
      ),
    ]
  } else if (shape.filename && lookup) {
    tips = (await lookup(shape.filename)).map((p, i, all) => ({
      ...p,
      name: all.length === 1 ? name : name + ' · ' + (i + 1),
      size: clamp(Math.round(p.size * number(shape.scale, 1)), 1, 2000),
      spacing: clamp(spacing, 0.01, 10),
    }))
  } else
    throw Error(
      shape.filename
        ? 'Needs ' + shape.filename + ' from its original Krita bundle.'
        : 'Unsupported Krita brush tip.',
    )
  return {
    brushes: tips.map((p) => ({
      ...p,
      pressure: params.PressureSize === 'true',
      flow: clamp(number(params.FlowValue, 1), 0, 1),
      opacity: clamp(number(params.OpacityValue, 1), 0, 1),
    })),
    notes: [
      'Krita presets use Atelier paint with the source tip and basic settings. Mask curves, color modes and paint-engine effects are approximated.',
    ],
  }
}
