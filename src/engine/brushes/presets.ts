export type Tip = 'pencil' | 'charcoal' | 'ink' | 'flat' | 'texture'
export interface Preset {
  stamp?: string
  name: string
  ja: string
  tip: Tip
  size: number
  pressure: boolean
  spacing: number
  flow: number
  opacity: number
  stabilizer?: number
  stabilizerMode?: 'average' | 'pulled' | 'catch-up'
}
export const presets: Preset[] = [
  {
    name: 'Pencil',
    ja: '鉛筆',
    tip: 'pencil',
    size: 8,
    pressure: true,
    spacing: 0.08,
    flow: 0.85,
    opacity: 0.96,
  },
  {
    name: 'Charcoal',
    ja: '木炭',
    tip: 'charcoal',
    size: 36,
    pressure: true,
    spacing: 0.12,
    flow: 0.65,
    opacity: 0.92,
  },
  {
    name: 'Ink',
    ja: 'インク',
    tip: 'ink',
    size: 24,
    pressure: true,
    spacing: 0.08,
    flow: 1,
    opacity: 1,
  },
  {
    name: 'Flat',
    ja: 'フラット',
    tip: 'flat',
    size: 36,
    pressure: true,
    spacing: 0.06,
    flow: 0.85,
    opacity: 1,
  },
  {
    name: 'Texture',
    ja: 'テクスチャ',
    tip: 'texture',
    size: 48,
    pressure: true,
    spacing: 0.24,
    flow: 0.7,
    opacity: 1,
  },
  {
    name: 'Fineliner',
    ja: '細線',
    tip: 'ink',
    size: 5,
    pressure: false,
    spacing: 0.1,
    flow: 1,
    opacity: 1,
  },
  {
    name: 'Marker',
    ja: 'マーカー',
    tip: 'flat',
    size: 48,
    pressure: false,
    spacing: 0.08,
    flow: 0.65,
    opacity: 0.78,
  },
]
