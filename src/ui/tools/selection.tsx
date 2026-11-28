import { t } from '../../i18n/locale'
import { useEffect, useRef, useState } from 'react'
import type { Brush, Point, Tool } from '../../engine/brush'
import type { Drawing } from '../../engine/document'
import type { Editor } from '../../engine/editor'
import { modify, outline, shape, type XY, type Combine } from '../../engine/selection/mask'
import { select } from '../../engine/selection/commands'
import { flood } from '../../engine/selection/flood'
import { NumberStepper } from '../primitives/NumberStepper'
export const selectionTools: Tool[] = ['marquee', 'ellipse-select', 'lasso', 'polygon', 'wand']
export function SelectionOptions({
  brush,
  update,
}: {
  brush: Brush
  update: (b: Partial<Brush>) => void
}) {
  const marquee = brush.tool === 'marquee' || brush.tool === 'ellipse-select'
  return (
    <>
      <label>
        {t('Mode')}{' '}
        <select
          value={brush.selectionMode ?? 'new'}
          onChange={(e) => update({ selectionMode: e.target.value as Combine })}
        >
          {['new', 'add', 'subtract', 'intersect'].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <NumberStepper
        label={t('Feather')}
        min={0}
        max={256}
        value={brush.feather ?? 0}
        unit="px"
        change={(feather) => update({ feather })}
      />
      <label>
        <input
          type="checkbox"
          checked={brush.antialias ?? true}
          onChange={(e) => update({ antialias: e.target.checked })}
        />
        {t('Anti-alias')}{' '}
      </label>
      {marquee && (
        <>
          <label>
            {t('Style')}{' '}
            <select
              value={brush.marqueeStyle ?? 'normal'}
              onChange={(e) => update({ marqueeStyle: e.target.value as Brush['marqueeStyle'] })}
            >
              <option value="normal">{t('Normal')}</option>
              <option value="ratio">{t('Fixed ratio')}</option>
              <option value="fixed">{t('Fixed size')}</option>
            </select>
          </label>
          {brush.marqueeStyle && brush.marqueeStyle !== 'normal' && (
            <>
              <NumberStepper
                label={t('Width')}
                value={brush.shapeWidth ?? 100}
                min={1}
                max={8192}
                change={(shapeWidth) => update({ shapeWidth })}
              />
              <NumberStepper
                label={t('Height')}
                value={brush.shapeHeight ?? 100}
                min={1}
                max={8192}
                change={(shapeHeight) => update({ shapeHeight })}
              />
            </>
          )}
        </>
      )}
      {brush.tool === 'wand' && <FloodOptions brush={brush} update={update} />}
    </>
  )
}
export function FloodOptions({
  brush,
  update,
}: {
  brush: Brush
  update: (b: Partial<Brush>) => void
}) {
  return (
    <>
      <NumberStepper
        label={t('Tolerance')}
        value={brush.tolerance ?? 16}
        min={0}
        max={255}
        change={(tolerance) => update({ tolerance })}
      />
      <label>
        <input
          type="checkbox"
          checked={brush.contiguous ?? true}
          onChange={(e) => update({ contiguous: e.target.checked })}
        />
        {t('Contiguous')}{' '}
      </label>
      <label>
        <input
          type="checkbox"
          checked={brush.sampleAll ?? true}
          onChange={(e) => update({ sampleAll: e.target.checked })}
        />
        {t('All layers')}{' '}
      </label>
    </>
  )
}
interface Trace {
  id: number
  kind: Tool
  points: XY[]
  pointer: XY
  mode: Combine
  start: XY
}
export function useSelection(
  editor: Editor,
  doc: Drawing,
  brush: Brush,
  message: (s: string) => void,
) {
  const trace = useRef<Trace | null>(null),
    token = useRef(0),
    [path, display] = useState(''),
    lastTap = useRef(0),
    [working, setWorking] = useState(false)
  const actions = useRef<{ key: (e: KeyboardEvent) => void; cancel: () => void }>({
    key: () => {},
    cancel: () => {},
  })
  function cancel() {
    trace.current = null
    display('')
    token.current++
    setWorking(false)
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => actions.current.key(e),
      blur = () => actions.current.cancel()
    window.addEventListener('keydown', keys)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('blur', blur)
      token.current++
      trace.current = null
    }
  }, [editor])
  useEffect(() => {
    actions.current.cancel()
  }, [brush.tool, editor])
  function vector(t: Trace) {
    const a = t.points[0],
      b = t.pointer
    if (t.kind === 'marquee') return 'M' + a.x + ' ' + a.y + 'H' + b.x + 'V' + b.y + 'H' + a.x + 'Z'
    if (t.kind === 'ellipse-select') {
      const rx = Math.abs(a.x - b.x) / 2,
        ry = Math.abs(a.y - b.y) / 2,
        mid = (a.y + b.y) / 2
      return (
        'M' +
        a.x +
        ' ' +
        mid +
        'a' +
        rx +
        ' ' +
        ry +
        ' 0 1 0 ' +
        (b.x - a.x) +
        ' 0a' +
        rx +
        ' ' +
        ry +
        ' 0 1 0 ' +
        (a.x - b.x) +
        ' 0'
      )
    }
    return 'M' + [...t.points, b].map((p) => p.x + ' ' + p.y).join('L') + 'Z'
  }
  function commit(t: Trace) {
    const points =
      t.kind === 'marquee' || t.kind === 'ellipse-select' ? [t.points[0], t.pointer] : t.points
    const m = shape(doc, t.kind, points, brush.antialias ?? true)
    select(editor, modify(doc, m, 'feather', brush.feather ?? 0), t.mode)
    cancel()
  }
  actions.current = {
    cancel,
    key: (e) => {
      if (
        !trace.current ||
        (e.target instanceof HTMLElement && e.target.matches('input,textarea,select'))
      )
        return
      if (e.key === 'Escape') {
        cancel()
        e.preventDefault()
      } else if (trace.current.kind === 'polygon') {
        if (e.key === 'Enter') {
          commit(trace.current)
          e.preventDefault()
        }
        if (e.key === 'Backspace') {
          trace.current.points.pop()
          if (!trace.current.points.length) cancel()
          else display(vector(trace.current))
          e.preventDefault()
        }
      }
    },
  }
  function down(e: PointerEvent, p: Point) {
    if (!selectionTools.includes(brush.tool)) return false
    const mode =
      e.shiftKey && e.altKey
        ? 'intersect'
        : e.shiftKey
          ? 'add'
          : e.altKey
            ? 'subtract'
            : (brush.selectionMode ?? 'new')
    if (brush.tool === 'wand') {
      const seq = ++token.current
      setWorking(true)
      void flood(doc, p.x, p.y, brush.sampleAll ?? true, {
        tolerance: brush.tolerance ?? 16,
        contiguous: brush.contiguous ?? true,
        gap: 0,
        expand: 0,
        antialias: brush.antialias ?? true,
      })
        .then((m) => {
          if (seq === token.current && editor.getSnapshot().revision === doc.revision)
            select(editor, modify(doc, m, 'feather', brush.feather ?? 0), mode)
        })
        .catch((e) => message(String(e)))
        .finally(() => {
          if (seq === token.current) setWorking(false)
        })
      return true
    }
    if (brush.tool === 'polygon' && trace.current) {
      const t = trace.current,
        previous = t.points.at(-1)!
      if (
        performance.now() - lastTap.current < 400 &&
        Math.hypot(p.x - previous.x, p.y - previous.y) < 8 &&
        t.points.length >= 3
      ) {
        commit(t)
        return true
      }
      t.points.push(p)
      t.pointer = p
      display(vector(t))
      lastTap.current = performance.now()
      return true
    }
    const t = { kind: brush.tool, id: e.pointerId, start: p, points: [p], pointer: p, mode }
    trace.current = t
    lastTap.current = performance.now()
    display(vector(t))
    return true
  }
  function move(e: PointerEvent, p: Point, space: boolean) {
    const t = trace.current
    if (!t || t.id !== e.pointerId) return false
    if (t.kind === 'marquee' || t.kind === 'ellipse-select') {
      if (space) {
        const dx = p.x - t.pointer.x,
          dy = p.y - t.pointer.y
        t.start = { x: t.start.x + dx, y: t.start.y + dy }
      }
      const a = t.start,
        dx = p.x - a.x,
        dy = p.y - a.y
      let w = dx,
        h = dy
      if (brush.marqueeStyle === 'fixed') {
        w = (brush.shapeWidth ?? 100) * Math.sign(dx || 1)
        h = (brush.shapeHeight ?? 100) * Math.sign(dy || 1)
      } else if (e.shiftKey || brush.marqueeStyle === 'ratio') {
        const ratio = e.shiftKey ? 1 : (brush.shapeWidth ?? 100) / (brush.shapeHeight ?? 100)
        w = Math.sign(dx || 1) * Math.max(Math.abs(dx), Math.abs(dy) * ratio)
        h = (Math.sign(dy || 1) * Math.abs(w)) / ratio
      }
      t.points[0] = e.altKey ? { x: a.x - w, y: a.y - h } : a
      t.pointer = { x: a.x + w, y: a.y + h }
    } else {
      if (t.kind === 'lasso') {
        if (!e.altKey) t.points.push(p)
        else if (!e.buttons) t.points.push(p)
      }
      t.pointer = p
    }
    display(vector(t))
    return true
  }
  function end(id: number, ok: boolean) {
    const t = trace.current
    if (!t || t.id !== id) return false
    if (!ok) cancel()
    else if (t.kind !== 'polygon') commit(t)
    return true
  }
  return { down, move, end, path, working }
}
export function SelectionOverlay({
  doc,
  m,
  path,
  painting,
}: {
  doc: Drawing
  m: DOMMatrix
  path: string
  painting: boolean
}) {
  const d = doc.selection ? outline(doc.selection) : ''
  if (!d && !path) return null
  return (
    <svg className="tool-overlay" aria-hidden="true">
      <g transform={m.toString()}>
        {[d, path].filter(Boolean).map((line, i) => (
          <g key={i} fill="none">
            <path vectorEffect="non-scaling-stroke" stroke="black" d={line} />
            <path
              className={painting ? '' : 'ants'}
              vectorEffect="non-scaling-stroke"
              stroke="white"
              strokeDasharray="4 4"
              d={line}
            />
          </g>
        ))}
      </g>
    </svg>
  )
}
