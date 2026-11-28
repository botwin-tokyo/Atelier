export const categories = {
  Adjustments: [
    'Brightness / Contrast',
    'Levels',
    'Curves',
    'Hue / Saturation',
    'Color Balance',
    'Invert',
    'Desaturate',
    'Threshold',
    'Posterize',
  ],
  Blur: ['Gaussian Blur', 'Box Blur', 'Motion Blur'],
  Sharpen: ['Unsharp Mask', 'Sharpen'],
  Noise: ['Add Noise', 'Median'],
  Stylize: ['Find Edges', 'Emboss'],
  Other: ['High Pass', 'Offset'],
  'Line Art': ['Extract Lines'],
} as const
export type Effect = (typeof categories)[keyof typeof categories][number]
export interface Parameter {
  name: string
  min: number
  max: number
  initial: number
}
const knob = (name: string, min: number, max: number, initial: number): Parameter => ({
  name,
  min,
  max,
  initial,
})
const radius = knob('Radius', 1, 24, 3),
  amount = knob('Amount', 0, 200, 70)
export function parameters(name: Effect): Parameter[] {
  switch (name) {
    case 'Brightness / Contrast':
      return [knob('Brightness', -100, 100, 0), knob('Contrast', -100, 100, 0)]
    case 'Levels':
      return [
        knob('Black point', 0, 254, 0),
        knob('White point', 1, 255, 255),
        knob('Gamma %', 10, 300, 100),
      ]
    case 'Curves':
      return [
        knob('Shadows', 0, 255, 64),
        knob('Midtones', 0, 255, 128),
        knob('Highlights', 0, 255, 192),
      ]
    case 'Hue / Saturation':
      return [knob('Hue', -180, 180, 0), knob('Saturation', -100, 100, 0)]
    case 'Color Balance':
      return ['Red', 'Green', 'Blue'].map((c) => knob(c, -100, 100, 0))
    case 'Threshold':
      return [knob('Threshold', 0, 255, 128)]
    case 'Posterize':
      return [knob('Levels', 2, 32, 5)]
    case 'Gaussian Blur':
    case 'Box Blur':
    case 'High Pass':
      return [radius]
    case 'Motion Blur':
      return [radius, knob('Angle', -180, 180, 0)]
    case 'Unsharp Mask':
      return [radius, amount]
    case 'Sharpen':
    case 'Add Noise':
    case 'Emboss':
      return [amount]
    case 'Offset':
      return [knob('Horizontal', -2048, 2048, 16), knob('Vertical', -2048, 2048, 16)]
    default:
      return []
  }
}
