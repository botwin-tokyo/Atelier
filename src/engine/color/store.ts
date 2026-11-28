import { create } from 'zustand'
import { fromHex, type HSV } from './model'
export const defaults = ['#222222', '#666666', '#bcbcbc', '#ddd2b4', '#f8ecd7']
type Target = 'fg' | 'bg'
interface Colors {
  fg: HSV
  bg: HSV
  palette: string[]
  recent: string[]
}
function saved(key: string, fallback: string[]) {
  try {
    const list = JSON.parse(localStorage.getItem('atelier:' + key) ?? 'null')
    if (Array.isArray(list) && list.every((v) => /^#[0-9a-f]{6}$/i.test(v)))
      return list.slice(0, 4096)
  } catch {
    /* Local defaults remain available. */
  }
  return fallback
}
export const useColors = create<Colors>(() => ({
  fg: fromHex('#222222'),
  bg: fromHex('#ffffff'),
  palette: saved('palette', defaults),
  recent: saved('recent', []),
}))
export function setColor(color: string | HSV, target: Target = 'fg') {
  const value = typeof color === 'string' ? fromHex(color, useColors.getState()[target].h) : color
  useColors.setState({ [target]: value })
  window.dispatchEvent(new CustomEvent('color:changed', { detail: { target, value } }))
}
export function swap() {
  const { fg, bg } = useColors.getState()
  useColors.setState({ fg: bg, bg: fg })
}
export function reset() {
  useColors.setState({ fg: fromHex('#000000'), bg: fromHex('#ffffff') })
}
export function palette(list: string[]) {
  localStorage.setItem('atelier:palette', JSON.stringify(list))
  useColors.setState({ palette: list })
}
export function remember(color: string) {
  const recent = [color, ...useColors.getState().recent.filter((c) => c !== color)].slice(0, 10)
  useColors.setState({ recent })
  localStorage.setItem('atelier:recent', JSON.stringify(recent))
}
