import './canvas-only.css'
import { Maximize, Minimize, Minus, Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { t } from '../../i18n/locale'
import { nextZoom, zoomSteps } from '../../engine/render/view'

// A logarithmic scale gives small and large magnifications equal room on the slider.
const min = zoomSteps[0] / 100
const max = zoomSteps[zoomSteps.length - 1] / 100
const span = Math.log(max / min)
export function CanvasOnlyControls({
  active,
  scale,
  zoom,
  toggle,
}: {
  active: boolean
  scale: number
  zoom: (scale: number) => void
  toggle: () => void
}) {
  const entry = useRef<HTMLButtonElement>(null)
  const previous = useRef(active)
  useEffect(() => {
    if (previous.current === active) return
    previous.current = active
    if (active) document.querySelector<HTMLElement>('.artboard')?.focus({ preventScroll: true })
    else entry.current?.focus({ preventScroll: true })
  }, [active])
  if (!active)
    return (
      <button ref={entry} className="canvas-only-entry" onClick={toggle}>
        <Maximize />
        {t('Canvas only')}
      </button>
    )
  const percent = Number((scale * 100).toFixed(1)) + '%'
  return (
    <div className="canvas-only-tools" role="group" aria-label={t('Canvas view controls')}>
      <button
        aria-label={t('Zoom out')}
        onClick={() => zoom(nextZoom(scale, false))}
        disabled={scale <= min}
      >
        <Minus />
      </button>
      <input
        type="range"
        aria-label={t('Canvas zoom')}
        aria-valuetext={percent}
        min={0}
        max={1000}
        step={1}
        value={Math.round((1000 * Math.log(scale / min)) / span)}
        onChange={(e) => {
          const value = e.currentTarget.valueAsNumber
          zoom(value === 1000 ? max : min * Math.exp((span * value) / 1000))
        }}
      />
      <button
        aria-label={t('Zoom in')}
        onClick={() => zoom(nextZoom(scale, true))}
        disabled={scale >= max}
      >
        <Plus />
      </button>
      <span className="canvas-only-percent">{percent}</span>
      <button className="canvas-only-exit" onClick={toggle}>
        <Minimize />
        {t('Show panels')}
      </button>
    </div>
  )
}
