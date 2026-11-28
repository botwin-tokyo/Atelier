import type { Brush, Point } from '../brush'
import { BrushStroke } from './stroke'

type Paint = ConstructorParameters<typeof BrushStroke>[1]
type Guide = (start?: Point, end?: Point) => void

// Freehand and ruled portions share one editor transaction and one undo step.
export class GuidedStroke {
  private path?: BrushStroke
  private origin?: Point
  last: Point
  constructor(
    private brush: Brush,
    private paint: Paint,
    private scale: number,
    private guide: Guide,
    first: Point,
    held: boolean,
  ) {
    this.last = first
    if (held) {
      this.origin = first
      guide(first, first)
    } else {
      this.path = new BrushStroke(brush, paint, scale)
      this.path.add(first)
    }
  }
  add(pt: Point) {
    if (this.origin) this.guide(this.origin, pt)
    else {
      if (!this.path) {
        this.path = new BrushStroke(this.brush, this.paint, this.scale)
        this.path.add(this.last)
      }
      this.path.add(pt)
    }
    this.last = pt
  }
  constrain(held: boolean) {
    if (held === !!this.origin) return
    if (held) {
      this.path?.finish()
      this.path = undefined
      this.origin = this.last
      this.guide(this.last, this.last)
    } else this.commitLine()
  }
  private commitLine() {
    const path = new BrushStroke({ ...this.brush, stabilizer: 0 }, this.paint, this.scale)
    path.add(this.origin!)
    path.add(this.last)
    path.finish()
    this.origin = undefined
    this.guide()
  }
  get constrained() {
    return !!this.origin
  }
  finish() {
    if (this.origin) this.commitLine()
    else this.path?.finish()
  }
}
