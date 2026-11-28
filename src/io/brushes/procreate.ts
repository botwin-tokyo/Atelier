import { parse } from '@plist/binary.parse'

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

export function procreateSettings(data: Uint8Array) {
  if (data.byteLength > 1024 ** 2) throw Error('Brush metadata exceeds 1 MiB.')
  const archive = record(parse(new Uint8Array(data).buffer)),
    objects = archive.$objects
  if (!Array.isArray(objects)) throw Error('Missing Procreate settings.')
  const ref = (value: unknown) => objects[Number(record(value)['CF$UID'])]
  const brush = record(ref(record(archive.$top).root)),
    name = ref(brush.name)
  return {
    name: typeof name === 'string' && name !== '$null' ? name : undefined,
    spacing: typeof brush.plotSpacing === 'number' ? brush.plotSpacing : undefined,
    inverted: brush.shapeInverted === true,
  }
}
