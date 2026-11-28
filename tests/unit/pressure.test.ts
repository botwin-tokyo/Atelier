import { expect, it } from 'vitest'
import { penPoint } from '../../src/engine/brush'
it('maps a normalized light nib sample to document coordinates and brush pressure', () => {
  const event = { clientX: 15, clientY: 30, pressure: 0.25, pointerType: 'pen' } as PointerEvent
  expect(penPoint(event, { left: 5, top: 10, width: 40, height: 80 } as DOMRect, 400, 800)).toEqual(
    { x: 100, y: 200, pressure: 0.5 },
  )
})

import { brushPressure, comfortableForce } from '../../src/input/pressure'
it('gives light contact a visible width and calibrates against normal writing with an outlier', () => {
  const normal = Array.from({ length: 48 }, () => 0.12)
  const max = comfortableForce([...normal, 1])!
  expect(brushPressure(0.001, 0.5, max, 0.35)).toBeGreaterThan(0.35)
  expect(brushPressure(0.12, 0.5, max, 0.35)).toBeGreaterThan(0.85)
  expect(brushPressure(0.8, 0.5, max, 0.35)).toBe(1)
  expect(comfortableForce([0.2])).toBeUndefined()
})
