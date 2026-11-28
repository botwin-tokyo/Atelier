import { expect, it } from 'vitest'
import { fromHex, toHex } from '../../src/engine/color/model'
import { encodePalette, decodePalette } from '../../src/io/palette'
it('preserves RGB bytes on repeated HSV conversions and retains hue at zero saturation', () => {
  for (let i = 0; i < 4096; i++) {
    const hex = '#' + ((i * 16777619) & 0xffffff).toString(16).padStart(6, '0')
    expect(toHex(fromHex(toHex(fromHex(hex))))).toBe(hex)
  }
  expect(fromHex('#222222', 159).h).toBe(159)
})
it.each(['gpl', 'aco', 'ase'] as const)('round-trips an RGB palette through %s', async (format) => {
  const colors = ['#000000', '#7241f7', '#ffffff', '#bb8022']
  expect(await decodePalette(encodePalette(colors, format), format)).toEqual(colors)
})
