import { RotateCcw, RotateCw } from 'lucide-react'
import { useRef, type PointerEvent } from 'react'
import { t } from '../../i18n/locale'
import type { View } from '../../engine/render/view'

const degrees = (r: number) => (r * 180) / Math.PI
const wrap = (v: number) => ((((v + 180) % 360) + 360) % 360) - 180
export function RotationHandles({
  view,
  scale,
  change,
}: {
  view: View
  scale: number
  change: (v: View) => void
}) {
  const drag = useRef<{
    id: number
    x: number
    y: number
    angle: number
    total: number
    view: View
  } | null>(null)
  function start(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || drag.current) return
    const rect = e.currentTarget
      .closest('.viewport-frame')!
      .querySelector('.viewport')!
      .getBoundingClientRect()
    const x = rect.left + rect.width / 2 + view.panX,
      y = rect.top + rect.height / 2 + view.panY
    drag.current = {
      id: e.pointerId,
      x,
      y,
      angle: Math.atan2(e.clientY - y, e.clientX - x),
      total: view.rotation,
      view: { ...view, zoom: view.zoom ?? scale },
    }
    if (e.nativeEvent.isTrusted) e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const angle = Math.atan2(e.clientY - d.y, e.clientX - d.x)
    d.total += wrap(degrees(angle - d.angle))
    d.angle = angle
    change({ ...d.view, rotation: wrap(e.shiftKey ? Math.round(d.total / 15) * 15 : d.total) })
  }
  return (
    <div className="rotation-handles">
      {(['left', 'right'] as const).map((side) => {
        const Icon = side === 'left' ? RotateCcw : RotateCw
        const label =
          side === 'left' ? t('Rotate view from left corner') : t('Rotate view from right corner')
        return (
          <button
            key={side}
            className="rotation-handle"
            data-pen-drag=""
            type="button"
            aria-label={label}
            title={label + ' · ' + t('Drag to rotate, double-click to reset')}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={() => {
              drag.current = null
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
            onPointerCancel={() => {
              drag.current = null
            }}
            onDoubleClick={() => change({ ...view, rotation: 0 })}
            onKeyDown={(e) => {
              if (!['Home', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(e.key)) return
              e.preventDefault()
              const direction =
                e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : side === 'left' ? -1 : 1
              change({
                ...view,
                rotation:
                  e.key === 'Home' ? 0 : wrap(view.rotation + direction * (e.shiftKey ? 1 : 15)),
              })
            }}
          >
            <Icon size={17} />
          </button>
        )
      })}
    </div>
  )
}
