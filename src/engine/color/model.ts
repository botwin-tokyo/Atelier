export interface HSV {
  h: number
  s: number
  v: number
  a: number
}
export const hexRGB = (rgb: number[]) =>
  '#' +
  rgb
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
export const rgb = (hex: string) =>
  hex
    .slice(1, 7)
    .match(/../g)!
    .map((v) => parseInt(v, 16))
export function toHex({ h, s, v }: HSV) {
  const hue = ((h % 360) + 360) % 360,
    c = v * s,
    x = c * (1 - Math.abs(((hue / 60) % 2) - 1)),
    m = v - c
  const primaries = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][Math.floor(hue / 60)]
  return hexRGB(primaries.map((n) => (n + m) * 255))
}
export function fromHex(hex: string, retained = 0): HSV {
  const [r, g, b] = rgb(hex).map((n) => n / 255),
    v = Math.max(r, g, b),
    c = v - Math.min(r, g, b)
  const hue =
    c === 0
      ? retained
      : (360 + 60 * (v === r ? (g - b) / c : v === g ? 2 + (b - r) / c : 4 + (r - g) / c)) % 360
  return { h: hue, s: v ? c / v : 0, v, a: hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1 }
}
