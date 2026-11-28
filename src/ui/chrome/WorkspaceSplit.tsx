import { t } from '../../i18n/locale'
import { useRef } from 'react'
export function WorkspaceSplit({
  left = false,
  width,
  onWidth,
}: {
  left?: boolean
  width: number
  onWidth: (width: number) => void
}) {
  const start = useRef<{ x: number; width: number } | null>(null)
  const move = (w: number) => onWidth(Math.min(520, Math.max(220, w)))
  return (
    <div
      className="dock-split"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('Dock width')}
      aria-valuemin={220}
      aria-valuemax={520}
      aria-valuenow={width}
      onDoubleClick={() => onWidth(360)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          move(width + (left ? -1 : 1) * (e.key === 'ArrowLeft' ? 10 : -10))
        }
      }}
      onPointerDown={(e) => {
        start.current = { x: e.clientX, width }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (start.current)
          move(start.current.width + (left ? -1 : 1) * (start.current.x - e.clientX))
      }}
      onLostPointerCapture={() => {
        start.current = null
      }}
    />
  )
}
