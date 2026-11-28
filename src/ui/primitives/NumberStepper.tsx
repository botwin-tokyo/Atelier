import { t } from '../../i18n/locale'
import { useEffect, useRef, useState } from 'react'

interface Props {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  change: (value: number) => void
}
export function NumberStepper({ label, value, min, max, step = 1, unit, change }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(String(value))
  useEffect(() => {
    setDraft(String(value))
  }, [value])
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n)))
  function submit() {
    const parsed = Number(draft.trim())
    const next = draft.trim() && Number.isFinite(parsed) ? clamp(parsed) : value
    setDraft(String(next))
    if (next !== value) change(next)
  }
  const drag = useRef<{ x: number; value: number } | null>(null)
  return (
    <label className="number-stepper">
      <span
        onPointerDown={(e) => {
          if (e.button !== 0) return
          drag.current = { x: e.clientX, value }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (drag.current)
            change(clamp(drag.current.value + Math.trunc((e.clientX - drag.current.x) / 4) * step))
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        {t(label)}
      </span>
      <input
        ref={ref}
        aria-label={t(label)}
        type="number"
        value={draft}
        step={step}
        min={min}
        max={max}
        onBlur={submit}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            submit()
            e.currentTarget.blur()
          }
          if (e.key === 'Escape') {
            setDraft(String(value))
            e.preventDefault()
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            change(clamp(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)))
          }
        }}
        onWheel={(e) => {
          if (document.activeElement === ref.current)
            change(clamp(value - Math.sign(e.deltaY) * step))
        }}
      />
      {unit && <small>{unit}</small>}
    </label>
  )
}
