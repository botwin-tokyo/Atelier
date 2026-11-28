import type { Drawing } from '../../engine/document'
import { applyTiles, type Direction, type TileChange } from './tiles'
import { TileSpill } from './storage'

interface Snapshot {
  kind: 'document'
  before: Drawing
  after: Drawing
  merge?: string
}
interface Pixels {
  kind: 'pixels'
  id: string
  layer: string
  before: string
  after: string
  tiles?: TileChange[]
  bytes: number
  onDisk: boolean
}
type Step = (Snapshot | Pixels) & { label: string; time: number }

export class History {
  private steps: Step[] = []
  private position = 0
  private trimming = false
  private store = new TileSpill()
  budget = 512 * 1024 ** 2
  limit = 100
  get undoLabel() {
    return this.steps[this.position - 1]?.label
  }
  get redoLabel() {
    return this.steps[this.position]?.label
  }
  get labels() {
    return this.steps.map((s) => s.label)
  }
  get cursor() {
    return this.position
  }
  private forget(steps: Step[]) {
    for (const step of steps)
      if (step.kind === 'pixels' && step.onDisk) void this.store.remove(step.id).catch(() => {})
  }
  private push(step: Step) {
    this.forget(this.steps.splice(this.position))
    this.steps.push(step)
    this.forget(this.steps.splice(0, Math.max(0, this.steps.length - this.limit)))
    this.position = this.steps.length
    void this.trim()
  }
  get residentBytes() {
    return this.steps.reduce(
      (bytes, s) => bytes + (s.kind === 'pixels' && s.tiles ? s.bytes : 0),
      0,
    )
  }
  private async trim() {
    if (this.trimming) return
    this.trimming = true
    try {
      let resident = this.residentBytes
      for (const s of this.steps) {
        if (resident <= this.budget) break
        if (s.kind === 'pixels' && s.tiles) {
          if (!s.onDisk) await this.store.write(s.id, s.tiles)
          if (!this.steps.includes(s)) {
            await this.store.remove(s.id)
            continue
          }
          s.onDisk = true
          s.tiles = undefined
          resident -= s.bytes
        }
      }
    } catch {
      /* Retain memory copies if the storage quota or device is unavailable. */
    } finally {
      this.trimming = false
    }
  }
  document(before: Drawing, after: Drawing, label: string, merge?: string) {
    const previous = this.steps[this.position - 1],
      time = Date.now()
    if (
      merge &&
      this.position === this.steps.length &&
      previous?.kind === 'document' &&
      previous.merge === merge &&
      time - previous.time <= 500
    ) {
      previous.after = after
      previous.time = time
      return
    }
    this.push({ kind: 'document', label, before, after, time, merge })
  }
  pixels(before: Drawing, after: Drawing, tiles: TileChange[], label: string) {
    this.push({
      kind: 'pixels',
      id: crypto.randomUUID(),
      layer: after.active,
      before: before.revision,
      after: after.revision,
      tiles,
      bytes: tiles.reduce(
        (sum, t) => sum + (t.before?.data.byteLength ?? 0) + (t.after?.data.byteLength ?? 0),
        0,
      ),
      onDisk: false,
      label,
      time: Date.now(),
    })
  }
  travel(doc: Drawing, direction: Direction): Drawing | Promise<Drawing> {
    const delta = direction === 'before' ? -1 : 1
    const step = this.steps[this.position + (delta < 0 ? -1 : 0)]
    if (!step) return doc
    if (step.kind === 'document') {
      this.position += delta
      return step[direction]
    }
    const apply = (tiles: TileChange[]) => {
      const d = applyTiles(doc, step.layer, tiles, direction, step[direction])
      this.position += delta
      return d
    }
    return step.tiles ? apply(step.tiles) : this.store.read(step.id).then(apply)
  }
  savePoint() {
    const step = this.steps[this.position - 1]
    if (step?.kind === 'document') step.merge = undefined
  }
  dispose() {
    this.forget(this.steps)
    this.steps = []
    this.position = 0
    void this.store.dispose().catch(() => {})
  }
}
