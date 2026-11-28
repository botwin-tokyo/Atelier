import { flatten, layer, type Drawing, type Layer } from './document'
import { ancestors } from './render/stack'
import { Raster } from './render/raster'

export function selectedTree(doc: Drawing, ids: string[]) {
  const selected = new Set(ids)
  return doc.layers.filter(
    (l) => selected.has(l.id) || ancestors(doc.layers, l).some((p) => selected.has(p.id)),
  )
}
export function duplicate(doc: Drawing, ids: string[]) {
  const sources = selectedTree(doc, ids),
    names = new Map(sources.map((l) => [l.id, crypto.randomUUID()]))
  if (!sources.length) return doc
  const copies = sources.map((l) => ({
    ...l,
    id: names.get(l.id)!,
    parent: l.parent ? (names.get(l.parent) ?? l.parent) : undefined,
    name: l.name + ' copy',
    pixels: l.pixels.fork(),
    mask: l.mask?.fork(),
  }))
  const layers = [...doc.layers],
    i = layers.indexOf(sources[sources.length - 1]) + 1
  layers.splice(i, 0, ...copies)
  return { ...doc, layers, active: names.get(doc.active) ?? copies[0].id }
}
export function removeLayers(doc: Drawing, ids: string[], allowLocked = false) {
  const removed = selectedTree(doc, ids)
  if (!allowLocked && removed.some((l) => l.locked)) return doc
  const layers = doc.layers.filter((l) => !removed.includes(l))
  if (!layers.some((l) => !l.group) || layers.length === doc.layers.length) return doc
  return {
    ...doc,
    layers,
    active: layers.some((l) => l.id === doc.active) ? doc.active : layers[layers.length - 1].id,
  }
}
export function group(doc: Drawing, ids: string[]) {
  const roots = doc.layers.filter(
    (l) => ids.includes(l.id) && !ancestors(doc.layers, l).some((p) => ids.includes(p.id)),
  )
  const folder = { ...layer('Group', doc.width, doc.height), group: true, parent: roots[0]?.parent }
  const layers = doc.layers.map((l) => (roots.includes(l) ? { ...l, parent: folder.id } : l))
  const index = roots.length ? doc.layers.indexOf(roots[roots.length - 1]) + 1 : layers.length
  layers.splice(index, 0, folder)
  return { ...doc, layers, active: folder.id }
}
export function reorder(doc: Drawing, id: string, targetId: string, inside: boolean, above = true) {
  const source = doc.layers.find((l) => l.id === id),
    target = doc.layers.find((l) => l.id === targetId)
  if (!source || !target || id === targetId || ancestors(doc.layers, target).includes(source))
    return doc
  const layers = doc.layers.filter((l) => l !== source)
  layers.splice(layers.indexOf(target) + (above ? 1 : 0), 0, {
    ...source,
    parent: inside && target.group ? target.id : target.parent,
  })
  return { ...doc, layers }
}
export function merge(doc: Drawing, mode: 'down' | 'visible' | 'flatten') {
  const active = doc.layers.find((l) => l.id === doc.active)!
  const siblings = doc.layers.filter((l) => l.parent === active.parent)
  const below = siblings[siblings.indexOf(active) - 1]
  if (mode === 'down' && (!below || below.locked || active.locked)) return doc
  const roots =
    mode === 'down'
      ? [below, active]
      : doc.layers.filter((l) => !l.parent && (mode === 'flatten' || l.visible))
  if (!roots.length) return doc
  const all = selectedTree(
    doc,
    roots.map((l) => l.id),
  )
  const paint = all.map((l) => (roots.includes(l) ? { ...l, parent: undefined } : l))
  const merged = layer(
    mode === 'down' ? below.name : mode === 'flatten' ? 'Background' : 'Merged',
    doc.width,
    doc.height,
  )
  merged.parent = mode === 'down' ? active.parent : undefined
  merged.pixels.importImage(
    flatten({ ...doc, layers: paint }, mode === 'flatten' ? '#ffffff' : undefined),
  )
  const index = doc.layers.indexOf(roots.at(-1)!)
  const layers = doc.layers.flatMap((l, i) => (i === index ? [merged] : all.includes(l) ? [] : [l]))
  return { ...doc, layers, active: merged.id }
}
export function applyMask(l: Layer): Raster {
  const c = l.pixels.toCanvas(),
    g = c.getContext('2d')!
  if (l.mask) {
    g.globalCompositeOperation = 'destination-in'
    g.drawImage(l.mask.toCanvas(), 0, 0)
  }
  const r = new Raster(c.width, c.height)
  r.importImage(c)
  return r
}
