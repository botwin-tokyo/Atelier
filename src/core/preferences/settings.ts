import type { PenAction } from '../../input/penButtons'
import { create } from 'zustand'
export const panels = ['Color', 'Brush presets', 'Layers', 'Navigator'] as const
export type Panel = (typeof panels)[number]
export type Language = 'bilingual' | 'en' | 'ja'
export interface Settings {
  reportCrashes: boolean
  language: Language
  scale: number
  recoveryMinutes: number
  historySteps: number
  historyMB: number
  pasteboard: string
  checkerSize: number
  checkerLight: string
  checkerDark: string
  cursor: 'outline' | 'crosshair' | 'both'
  gridThreshold: number
  penButton1: PenAction
  penButton2: PenAction
  fullForce: number
  minimumWidth: number
  pressure: number
  mousePressure: number
  wheelZoom: boolean
  palm: boolean
  eraser: boolean
  tileCache: number
  reducedMotion: boolean
  dockLeft: boolean
  dockWidth: number
  dockHidden: boolean
  focus: boolean
  visible: Panel[]
  order: Panel[]
  collapsed: Panel[]
  heights: Partial<Record<Panel, number>>
  globalTools: boolean
}
export const defaults: Settings = {
  reportCrashes: false,
  language: 'bilingual',
  scale: 100,
  recoveryMinutes: 5,
  historySteps: 100,
  historyMB: 512,
  pasteboard: '#242424',
  checkerSize: 10,
  checkerLight: '#e8e8e8',
  checkerDark: '#cccccc',
  cursor: 'outline',
  gridThreshold: 8,
  penButton1: 'toggleEraser',
  penButton2: 'straight',
  fullForce: 0.4,
  minimumWidth: 0.35,
  pressure: 0.5,
  mousePressure: 1,
  wheelZoom: false,
  palm: true,
  eraser: true,
  tileCache: 256,
  reducedMotion: false,
  dockLeft: false,
  dockWidth: 360,
  dockHidden: false,
  focus: false,
  visible: [...panels],
  order: [...panels],
  collapsed: [],
  heights: {},
  globalTools: true,
}
export function stored<T>(key: string, fallback: T): T {
  try {
    const data = localStorage.getItem(key)
    return data ? JSON.parse(data) : fallback
  } catch {
    return fallback
  }
}
const initial = stored<Partial<Settings>>('atelier:settings', {})
// Upgrade the original Undo/Redo pair once. Keep customized bindings and future reassignments.
if (!localStorage.getItem('atelier:pen-bindings-v2')) {
  if ((initial.penButton1 ?? 'undo') === 'undo' && (initial.penButton2 ?? 'redo') === 'redo') {
    initial.penButton1 = defaults.penButton1
    initial.penButton2 = defaults.penButton2
    localStorage.setItem('atelier:settings', JSON.stringify(initial))
  }
  localStorage.setItem('atelier:pen-bindings-v2', '1')
}
export const useSettings = create<Settings>(() => ({ ...defaults, ...initial }))
export function configure(p: Partial<Settings>) {
  useSettings.setState(p)
  localStorage.setItem('atelier:settings', JSON.stringify(useSettings.getState()))
  if (p.recoveryMinutes !== undefined)
    localStorage.setItem('atelier:recoveryMinutes', String(p.recoveryMinutes))
}
export function togglePanel(name: Panel) {
  const { visible } = useSettings.getState()
  configure({
    visible: visible.includes(name) ? visible.filter((n) => n !== name) : [...visible, name],
  })
}
export const workspaces = () => stored<Record<string, Partial<Settings>>>('atelier:workspaces', {})
export function saveWorkspace(name: string) {
  const s = useSettings.getState()
  const layout = {
    dockLeft: s.dockLeft,
    dockWidth: s.dockWidth,
    dockHidden: s.dockHidden,
    focus: s.focus,
    visible: s.visible,
    order: s.order,
    collapsed: s.collapsed,
    heights: s.heights,
  }
  localStorage.setItem('atelier:workspaces', JSON.stringify({ ...workspaces(), [name]: layout }))
  configure({})
}
export function defaultLayout(minimal = false) {
  configure({
    dockLeft: false,
    dockWidth: 360,
    dockHidden: false,
    focus: false,
    visible: minimal ? ['Color', 'Layers'] : [...panels],
    order: [...panels],
    collapsed: [],
    heights: {},
  })
}
