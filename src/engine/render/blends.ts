export const blends = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'lighter',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
] as const
export type Blend = (typeof blends)[number]
export function compositeMode(mode: Blend = 'normal'): GlobalCompositeOperation {
  return mode === 'normal' ? 'source-over' : mode
}
