import { compositeMode, type Blend } from './render/blends'
import { maskRegion } from './selection/mask'
import { ancestors } from './render/stack'
import { removeLayers } from './layers'
import { surface, tileOrigin, type Bounds } from './render/raster'
import { Events } from '../core/events'
import { History } from '../core/history/history'
import { captureTiles } from '../core/history/tiles'
import { layer, newDrawing, type Drawing, type Layer } from './document'

export class Editor {
  private preview?: Drawing
  projection = () => this.preview ?? this.doc
  previewBlend(ids: string[], blend?: Layer['blend']) {
    this.preview = blend
      ? {
          ...this.doc,
          layers: this.doc.layers.map((l) => (ids.includes(l.id) ? { ...l, blend } : l)),
        }
      : undefined
    this.events.emit('pixels:dirty', { x: 0, y: 0, right: this.doc.width, bottom: this.doc.height })
  }
  previewPixels(id: string, pixels?: Layer['pixels']) {
    this.preview = pixels
      ? { ...this.doc, layers: this.doc.layers.map((l) => (l.id === id ? { ...l, pixels } : l)) }
      : undefined
    this.events.emit('pixels:dirty', { x: 0, y: 0, right: this.doc.width, bottom: this.doc.height })
  }
  previewTransform(ids: string[], matrix?: DOMMatrix) {
    this.preview = matrix
      ? {
          ...this.doc,
          layers: this.doc.layers.map((l) =>
            ids.includes(l.id) && !l.locked ? { ...l, previewMatrix: matrix } : l,
          ),
        }
      : undefined
    this.events.emit('pixels:dirty', { x: 0, y: 0, right: this.doc.width, bottom: this.doc.height })
  }
  selectedIds: string[] = []
  maskTarget?: string
  private doc: Drawing
  edit(label: string, apply: (doc: Drawing) => Drawing, merge?: string) {
    if (this.painting) return
    const next = apply(this.doc)
    if (next !== this.doc) this.record(this.doc, next, label, merge)
  }
  private target(layer: Layer) {
    return this.maskTarget === layer.id && layer.mask ? layer.mask : layer.pixels
  }

  constructor(doc = newDrawing()) {
    this.doc = doc
  }
  history = new History()
  private traveling = false
  private touched = new Map<number, Bounds>()
  private coverage = new Map<number, HTMLCanvasElement>()
  private spareCoverage: HTMLCanvasElement[] = []
  private pendingTiles = new Set<number>()
  private strokeStart = 0
  private strokeLabel = 'Brush stroke'
  readonly events = new Events<{
    'pixels:dirty': { x: number; y: number; right: number; bottom: number }
    'document:changed': Drawing
    'history:changed': number
  }>()
  private draftBase?: Drawing
  private transactionBase?: Drawing
  getSnapshot = () => this.doc
  subscribe = (fn: () => void) => this.events.on('document:changed', fn)
  private publish(doc: Drawing) {
    const rev = this.doc.revision
    this.doc = doc
    this.preview = undefined
    this.events.emit('document:changed', doc)
    if (doc.revision !== rev) this.events.emit('history:changed', this.history.cursor)
  }
  transaction(label: string, edit: () => void) {
    if (this.painting) return
    if (this.transactionBase) {
      edit()
      return
    }
    const before = this.doc
    this.transactionBase = before
    try {
      edit()
      const after = this.doc
      this.doc = before
      this.transactionBase = undefined
      if (after !== before) this.record(before, after, label)
    } catch (error) {
      this.doc = before
      throw error
    } finally {
      this.transactionBase = undefined
    }
  }
  get canUndo() {
    return !!this.history.undoLabel && !this.traveling
  }
  get canRedo() {
    return !!this.history.redoLabel && !this.traveling
  }
  get painting() {
    return !!this.draftBase || this.traveling
  }
  reset(doc: Drawing) {
    this.history.dispose()
    this.history = new History()
    this.draftBase = undefined
    this.publish(doc)
  }
  private record(before: Drawing, after: Drawing, label = 'Layer change', merge?: string) {
    if (this.transactionBase) {
      this.doc = after
      return
    }
    const next = { ...after, revision: crypto.randomUUID() }
    this.history.document(before, next, label, merge)
    this.publish(next)
  }
  private travel(direction: 'before' | 'after') {
    if (this.painting) return
    const next = this.history.travel(this.doc, direction)
    if (next instanceof Promise) {
      this.traveling = true
      return next
        .then((d) => this.publish(d))
        .finally(() => {
          this.traveling = false
          this.publish({ ...this.doc })
        })
    }
    this.publish(next)
  }
  undo() {
    return this.travel('before')
  }
  redo() {
    return this.travel('after')
  }
  paintStroke(
    bounds: { x: number; y: number; right: number; bottom: number },
    paint: (g: CanvasRenderingContext2D) => void,
  ) {
    if (!this.draftBase) return
    const l = this.doc.layers.find((l) => l.id === this.doc.active)!
    const local = {
      x: bounds.x - l.x,
      y: bounds.y - l.y,
      right: bounds.right - l.x,
      bottom: bounds.bottom - l.y,
    }
    l.pixels.each(local, (key, x, y, w, h) => {
      if (!this.touched.has(key)) {
        l.pixels.tiles.set(key, l.pixels.copyTile(key))
      }
      this.touched.set(key, { x: 0, y: 0, right: w, bottom: h })
      const g = l.pixels.tiles.get(key)!.getContext('2d')!
      g.save()
      g.translate(-l.x - x, -l.y - y)
      g.beginPath()
      g.rect(0, 0, this.doc.width, this.doc.height)
      g.clip()
      paint(g)
      g.restore()
    })
    this.events.emit('pixels:dirty', bounds)
  }
  brushDab(bounds: Bounds, paint: (g: CanvasRenderingContext2D) => void) {
    if (!this.draftBase) return
    const l = this.doc.layers.find((l) => l.id === this.doc.active)!
    this.target(l).each(
      {
        x: bounds.x - l.x,
        y: bounds.y - l.y,
        right: bounds.right - l.x,
        bottom: bounds.bottom - l.y,
      },
      (key, x, y, w, h) => {
        let c = this.coverage.get(key)
        if (!c) {
          const spare = this.spareCoverage.findIndex(
            (tile) => tile.width === w && tile.height === h,
          )
          c = spare >= 0 ? this.spareCoverage.splice(spare, 1)[0] : surface(w, h)
          if (spare >= 0) c.getContext('2d')!.clearRect(0, 0, w, h)
          this.coverage.set(key, c)
          this.target(l).tiles.set(key, this.target(l).copyTile(key))
        }
        // Store the union of this stroke's dab bounds in tile-local integer pixels.
        const left = Math.max(0, Math.floor(bounds.x - l.x - x))
        const top = Math.max(0, Math.floor(bounds.y - l.y - y))
        const right = Math.min(w, Math.ceil(bounds.right - l.x - x))
        const bottom = Math.min(h, Math.ceil(bounds.bottom - l.y - y))
        if (right <= left || bottom <= top) return
        const dirty = this.touched.get(key)
        if (dirty) {
          dirty.x = Math.min(dirty.x, left)
          dirty.y = Math.min(dirty.y, top)
          dirty.right = Math.max(dirty.right, right)
          dirty.bottom = Math.max(dirty.bottom, bottom)
        } else this.touched.set(key, { x: left, y: top, right, bottom })
        const g = c.getContext('2d')!
        g.save()
        g.translate(-l.x - x, -l.y - y)
        paint(g)
        g.restore()
        this.pendingTiles.add(key)
      },
    )
  }
  flushBrush(opacity: number, erase: boolean, color?: string, blend?: Blend) {
    if (!this.draftBase) return
    const i = this.doc.layers.findIndex((l) => l.id === this.doc.active),
      l = this.doc.layers[i],
      base = this.draftBase.layers[i]
    const baseRaster = this.target(base)
    for (const key of this.pendingTiles) {
      const tile = this.target(l).tiles.get(key)!,
        g = tile.getContext('2d')!,
        original = baseRaster.tiles.get(key),
        p = tileOrigin(key)
      g.save()
      g.clearRect(0, 0, tile.width, tile.height)
      if (original) g.drawImage(original, 0, 0)
      else if (baseRaster.fill) {
        g.fillStyle = baseRaster.fill
        g.fillRect(0, 0, tile.width, tile.height)
      }
      g.beginPath()
      g.rect(-l.x - p.x, -l.y - p.y, this.doc.width, this.doc.height)
      g.clip()
      g.globalAlpha = opacity
      const mask = this.maskTarget === l.id && l.mask
      let overlay = this.coverage.get(key)!
      if (this.doc.selection) {
        const clipped = surface(tile.width, tile.height),
          ctx = clipped.getContext('2d')!
        ctx.drawImage(overlay, 0, 0)
        ctx.globalCompositeOperation = 'destination-in'
        ctx.drawImage(
          maskRegion(this.doc.selection, p.x + l.x, p.y + l.y, tile.width, tile.height),
          0,
          0,
        )
        overlay = clipped
      }
      if (mask) {
        g.globalCompositeOperation = 'destination-out'
        g.drawImage(overlay, 0, 0)
        if (!erase) {
          const rgb = (color ?? '#ffffff')
            .slice(1)
            .match(/../g)!
            .map((n) => parseInt(n, 16) / 255)
          g.globalAlpha = opacity * (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2])
          g.globalCompositeOperation = 'lighter'
          g.drawImage(overlay, 0, 0)
        }
      } else if (!erase || !l.lockAlpha) {
        g.globalCompositeOperation = erase
          ? 'destination-out'
          : l.lockAlpha
            ? 'source-atop'
            : compositeMode(blend)
        g.drawImage(overlay, 0, 0)
      }
      g.restore()
      this.events.emit('pixels:dirty', {
        x: l.x + p.x,
        y: l.y + p.y,
        right: l.x + p.x + tile.width,
        bottom: l.y + p.y + tile.height,
      })
    }
    this.pendingTiles.clear()
  }
  select(id: string, mask = false) {
    if (this.painting || !this.doc.layers.some((l) => l.id === id)) return
    this.maskTarget = mask ? id : undefined
    this.publish({ ...this.doc, active: id })
  }
  changeLayer(id: string, patch: Partial<Omit<Layer, 'id'>>) {
    if (!this.painting)
      this.record(
        this.doc,
        {
          ...this.doc,
          layers: this.doc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        },
        'Layer ' + Object.keys(patch).join(', '),
        patch.opacity !== undefined ? 'opacity:' + id : undefined,
      )
  }
  add(image?: CanvasImageSource, size?: [number, number], name?: string) {
    if (this.painting) return
    const { width, height, layers, active } = this.doc
    const w = Math.max(width, size?.[0] ?? 0),
      h = Math.max(height, size?.[1] ?? 0)
    const next = layer(name || 'Layer ' + (layers.length + 1), w, h)
    next.x = Math.floor((width - w) / 2)
    next.y = Math.floor((height - h) / 2)
    if (image && size)
      next.pixels.importImage(
        image,
        Math.floor((width - size[0]) / 2) - next.x,
        Math.floor((height - size[1]) / 2) - next.y,
      )
    const parent = layers.find((l) => l.id === active)!
    next.parent = parent.group ? parent.id : parent.parent
    const index = layers.findIndex((l) => l.id === active) + 1
    this.record(
      this.doc,
      {
        ...this.doc,
        layers: [...layers.slice(0, index), next, ...layers.slice(index)],
        active: next.id,
      },
      image ? 'Import layer' : 'Add layer',
    )
  }
  remove() {
    this.edit('Delete layer', (d) => removeLayers(d, [d.active]))
  }
  startStroke(label = 'Brush stroke') {
    if (this.painting) return
    const base = this.doc
    const active = base.layers.find((l) => l.id === base.active)
    if (
      !active ||
      active.locked ||
      (active.text && this.maskTarget !== active.id) ||
      !active.visible ||
      (active.group && !(this.maskTarget === active.id && active.mask)) ||
      ancestors(base.layers, active).some((p) => p.locked || !p.visible)
    )
      return
    const target = this.target(active).fork()
    const drawingMask = !!active.mask && this.maskTarget === active.id
    this.coverage.clear()
    this.pendingTiles.clear()
    this.touched.clear()
    this.strokeStart = performance.now()
    this.strokeLabel = label
    this.draftBase = base
    this.publish({
      ...base,
      layers: base.layers.map((l) =>
        l === active ? { ...l, [drawingMask ? 'mask' : 'pixels']: target } : l,
      ),
    })
    return true
  }
  endStroke(commit: boolean) {
    const before = this.draftBase
    if (!before) return
    this.draftBase = undefined
    performance.clearMeasures('atelier:stroke')
    performance.measure('atelier:stroke', { start: this.strokeStart })
    if (
      commit &&
      this.touched.size &&
      this.maskTarget === before.active &&
      before.layers.some((l) => l.id === before.active && l.mask)
    ) {
      this.record(before, this.doc, 'Paint layer mask')
    } else if (commit && this.touched.size) {
      const index = before.layers.findIndex((l) => l.id === before.active)
      const tiles = captureTiles(
        before.layers[index].pixels,
        this.doc.layers[index].pixels,
        this.touched,
      )
      if (tiles.length) {
        const next = { ...this.doc, revision: crypto.randomUUID() }
        this.history.pixels(before, next, tiles, this.strokeLabel)
        this.publish(next)
      } else this.publish(before)
    } else this.publish(before)
    // Keep at most 4 MiB of reusable stamp coverage across consecutive strokes.
    for (const c of this.coverage.values()) {
      if (this.spareCoverage.length < 16) this.spareCoverage.push(c)
      else c.width = 0
    }
    this.coverage.clear()
    this.pendingTiles.clear()
    this.touched.clear()
  }
}
