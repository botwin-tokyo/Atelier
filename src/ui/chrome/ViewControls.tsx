import { t } from '../../i18n/locale'
import { useEffect, useRef, useState } from 'react'
import { Hand, ZoomIn, RotateCw, Scan } from 'lucide-react'
import type { Editor } from '../../engine/editor'
import type { Drawing } from '../../engine/document'
import type { Tool } from '../../engine/brush'
import { matrix, visibleBounds, nextZoom, type Frame, type View } from '../../engine/render/view'
import { Preview } from '../Preview'
export function ZoomField({
  scale,
  change,
  label = 'Zoom percent',
}: {
  scale: number
  change: (n: number) => void
  label?: string
}) {
  const format = () => Math.round(scale * 1000) / 10 + '%',
    [value, setValue] = useState(format)
  useEffect(() => setValue(Math.round(scale * 1000) / 10 + '%'), [scale])
  return (
    <input
      className="zoom-field"
      aria-label={label}
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        const raw = value.trim(),
          n = Number(raw.replace(/%$/, ''))
        if (raw && Number.isFinite(n) && n > 0) {
          change(Math.max(0.01, Math.min(64, raw.includes('%') || n >= 1 ? n / 100 : n)))
        }
        setValue(format())
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          change(nextZoom(scale, e.key === 'ArrowUp'))
        }
      }}
    />
  )
}
export function Navigator({
  doc,
  editor,
  view,
  frame,
  change,
  fit,
  zoom,
}: {
  doc: Drawing
  editor: Editor
  view: View
  frame: Frame
  change: (v: View) => void
  fit: () => void
  zoom: (v: number) => void
}) {
  const { m, inverse, scale } = matrix(view, frame),
    quad = visibleBounds(inverse, frame.width, frame.height).corners
  const drag = useRef<{ x: number; y: number; view: View } | null>(null)
  const [tick, refresh] = useState(0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = editor.events.on('pixels:dirty', () => {
      if (!timer)
        timer = setTimeout(() => {
          timer = undefined
          refresh((v) => v + 1)
        }, 250)
    })
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [editor])
  function local(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) * doc.width) / r.width,
      y: ((e.clientY - r.top) * doc.height) / r.height,
    }
  }
  return (
    <div className="navigator">
      <div
        className="nav-thumb"
        style={{
          aspectRatio: doc.width + '/' + doc.height,
          width: Math.min(165, (115 * doc.width) / doc.height),
        }}
      >
        <Preview doc={doc} tick={tick} />
        <svg
          viewBox={'0 0 ' + doc.width + ' ' + doc.height}
          preserveAspectRatio="none"
          aria-label={t('Navigator canvas')}
          onWheel={(e) => zoom(nextZoom(scale, e.deltaY < 0))}
          onPointerDown={(e) => {
            const p = local(e)
            if (e.nativeEvent.isTrusted) e.currentTarget.setPointerCapture(e.pointerId)
            const projected = m.transformPoint(p)
            let next = view
            if (
              projected.x < 0 ||
              projected.y < 0 ||
              projected.x > frame.width ||
              projected.y > frame.height
            ) {
              next = {
                ...view,
                panX: view.panX + frame.width / 2 - projected.x,
                panY: view.panY + frame.height / 2 - projected.y,
              }
              change(next)
            }
            drag.current = { ...p, view: next }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d) return
            const p = local(e),
              dx = p.x - d.x,
              dy = p.y - d.y
            change({
              ...d.view,
              panX: d.view.panX - m.a * dx - m.c * dy,
              panY: d.view.panY - m.b * dx - m.d * dy,
            })
          }}
          onPointerUp={() => {
            drag.current = null
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
        >
          <polygon
            points={quad.map((p) => p.x + ',' + p.y).join(' ')}
            fill="none"
            stroke="#e16e68"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <ZoomField scale={scale} change={zoom} label={t('Navigator zoom')} />
      <button title={t('Fit canvas')} onClick={fit}>
        <Scan />
      </button>
    </div>
  )
}
export function QuickModes({ tool, pick }: { tool: Tool; pick: (t: Tool) => void }) {
  const press = useRef<{ previous: Tool; time: number } | null>(null),
    suppress = useRef(false)
  return (
    <div className="quick-modes">
      {(
        [
          { id: 'hand', Icon: Hand },
          { id: 'zoom', Icon: ZoomIn },
          { id: 'rotate', Icon: RotateCw },
        ] as const
      ).map(({ id, Icon }) => (
        <button
          key={id}
          title={'Quick ' + id}
          aria-pressed={tool === id}
          onPointerDown={(e) => {
            if (e.nativeEvent.isTrusted) e.currentTarget.setPointerCapture(e.pointerId)
            press.current = { previous: tool, time: performance.now() }
            pick(id)
          }}
          onPointerUp={() => {
            if (press.current && performance.now() - press.current.time > 350) {
              pick(press.current.previous)
              suppress.current = true
            }
            press.current = null
          }}
          onPointerCancel={() => {
            if (press.current) pick(press.current.previous)
            press.current = null
          }}
          onClick={() => {
            if (!suppress.current) pick(id)
            suppress.current = false
          }}
        >
          <Icon />
          {id}
        </button>
      ))}
    </div>
  )
}
