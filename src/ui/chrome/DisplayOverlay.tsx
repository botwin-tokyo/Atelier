import { useSettings } from '../../core/preferences/settings'
import { create } from 'zustand'
import type { Drawing } from '../../engine/document'
export const displayDefaults = {
  grid: true,
  rulers: false,
  guides: true,
  edges: true,
  cursor: true,
  snap: false,
  readout: false,
}
export type DisplayKey = keyof typeof displayDefaults
export const useDisplay = create<typeof displayDefaults>(() => ({ ...displayDefaults }))
export function toggleDisplay(k: DisplayKey) {
  useDisplay.setState((s) => ({ [k]: !s[k] }))
}
export function DisplayOverlay({
  doc,
  m,
  w,
  h,
}: {
  doc: Drawing
  m: DOMMatrix
  w: number
  h: number
}) {
  const threshold = useSettings((s) => s.gridThreshold)
  const state = useDisplay(),
    scale = Math.hypot(m.a, m.b),
    step = 10 ** Math.floor(Math.log10(110 / scale)),
    interval = step * scale < 35 ? step * 5 : step
  return (
    <svg className="tool-overlay" aria-hidden="true">
      <defs>
        <pattern id="pixel-grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path
            d="M0 1V0H1"
            fill="none"
            stroke="#888"
            strokeOpacity=".55"
            strokeWidth={1 / scale}
          />
        </pattern>
      </defs>
      <g transform={m.toString()}>
        {state.grid && scale >= threshold && (
          <rect width={doc.width} height={doc.height} fill="url(#pixel-grid)" />
        )}
        {state.guides &&
          doc.guides?.map((g, i) => (
            <path
              key={i}
              d={
                g.axis === 'x'
                  ? 'M' + g.value + ' 0V' + doc.height
                  : 'M0 ' + g.value + 'H' + doc.width
              }
              stroke="#7eb0db"
              vectorEffect="non-scaling-stroke"
            />
          ))}
      </g>
      {state.rulers && (
        <g fontSize={10} fill="#dedede">
          <path d={'M0 0H' + w + 'v16H16V' + h + 'H0Z'} fill="#202020" />
          {Array.from({ length: Math.min(500, Math.ceil(doc.width / interval)) }, (_, i) => {
            const p = m.transformPoint({ x: i * interval, y: 0 })
            return (
              <text key={i} x={p.x} y="12">
                {i * interval}
              </text>
            )
          })}
          {Array.from({ length: Math.min(500, Math.ceil(doc.height / interval)) }, (_, i) => {
            const p = m.transformPoint({ x: 0, y: i * interval })
            return (
              <text key={i} x="3" y={p.y} transform={'rotate(-90 3 ' + p.y + ')'}>
                {i * interval}
              </text>
            )
          })}
        </g>
      )}
    </svg>
  )
}
