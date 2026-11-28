import { RotationHandles } from './chrome/RotationHandles'
import { t } from '../i18n/locale'
import { brushPressure } from '../input/pressure'
import { useSettings } from '../core/preferences/settings'
import { DisplayOverlay, useDisplay } from './chrome/DisplayOverlay'
import { useCanvasTools } from './tools/canvasTools'
import { useSelection, SelectionOverlay } from './tools/selection'
import { sampleColor } from '../engine/color/sample'
import { setColor, remember } from '../engine/color/store'
import { GuidedStroke } from '../engine/brushes/guidedStroke'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, PointerEvent as ReactPointer } from 'react'
import { connectPen } from '../input/nativePen'
import type { Editor } from '../engine/editor'
import type { Drawing } from '../engine/document'
import { type Brush, type Point } from '../engine/brush'
import { matrix, zoomAt, type View } from '../engine/render/view'
import { Projection } from './Projection'

interface Props {
  canvasOnly: boolean
  viewControls: ReactNode
  editor: Editor
  doc: Drawing
  brush: Brush
  view: View
  setView: (v: View) => void
  reportFrame: (frame: import('../engine/render/view').Frame) => void
  reportScale: (n: number) => void
  resizeBrush: (size: number) => void
  message: (s: string) => void
}
export function Viewport({
  canvasOnly,
  viewControls,
  editor,
  doc,
  brush,
  view,
  setView,
  reportScale,
  reportFrame,
  resizeBrush,
  message,
}: Props) {
  const prefs = useSettings()
  const display = useDisplay()
  const readout = useRef<HTMLOutputElement>(null)
  const board = useRef<HTMLDivElement>(null),
    viewport = useRef<HTMLDivElement>(null),
    cursor = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 1, height: 1 })
  const selection = useSelection(editor, doc, brush, message)
  const sampling = useRef<{ id: number; old: string; color?: string } | null>(null)
  function sample(e: PointerEvent) {
    const s = sampling.current
    if (!s) return
    const p = point(e),
      c = sampleColor(doc, p.x, p.y, brush.sampleSize ?? 1, brush.sampleAll ?? true)
    s.color = c
    const ring = cursor.current!,
      r = viewport.current!.getBoundingClientRect()
    ring.hidden = false
    ring.style.left = e.clientX - r.left + 'px'
    ring.style.top = e.clientY - r.top + 'px'
    ring.style.setProperty('--sample-color', c ?? 'transparent')
    ring.style.setProperty('--old-color', s.old)
    ring.classList.add('sampling')
  }
  const frame = useMemo(
    () => ({
      ...size,
      documentWidth: doc.width,
      documentHeight: doc.height,
      fitInset: canvasOnly ? 0 : undefined,
    }),
    [size, doc.width, doc.height, canvasOnly],
  )
  const transform = useMemo(() => matrix(view, frame), [view, frame])
  const extras = useCanvasTools(editor, doc, brush, transform.m, message, (factor, p) => {
    const screen = transform.m.transformPoint(p)
    setView(zoomAt(view, frame, transform.scale * factor, screen.x, screen.y))
  })
  const lineGuide = useRef<SVGLineElement>(null)
  const straightHeld = useRef(false)
  const stroke = useRef<{ id: number; brush: Brush; path: GuidedStroke } | null>(null)
  function guide(start?: Point, end?: Point) {
    const line = lineGuide.current
    if (!line) return
    line.style.visibility = start && end ? 'visible' : 'hidden'
    if (start && end) {
      line.setAttribute('x1', String(start.x))
      line.setAttribute('y1', String(start.y))
      line.setAttribute('x2', String(end.x))
      line.setAttribute('y2', String(end.y))
    }
  }
  const resize = useRef<{ id: number; x: number; size: number } | null>(null)
  const anchor = useRef<{ point: Point; active: string; revision: string } | null>(null)
  const drag = useRef<{ id: number; x: number; y: number; view: View; rotate: boolean } | null>(
    null,
  )
  const momentum = useRef({ raf: 0, x: 0, y: 0, t: 0, vx: 0, vy: 0 })
  const held = useRef({ space: false, rotate: false })
  type Gesture = Event & { clientX: number; clientY: number; scale: number; rotation: number }
  const gesture = useRef<{ view: View; scale: number; x: number; y: number } | null>(null)
  const gestureEvent = useRef<(event: Gesture) => void>(() => {})
  gestureEvent.current = (e) => {
    e.preventDefault()
    if (e.type === 'gestureend') {
      gesture.current = null
      return
    }
    const r = viewport.current!.getBoundingClientRect()
    if (e.type === 'gesturestart') {
      gesture.current = {
        view,
        scale: transform.scale,
        x: e.clientX - r.left,
        y: e.clientY - r.top,
      }
      return
    }
    const base = gesture.current
    if (!base) return
    const anchor = matrix(base.view, frame).inverse.transformPoint({ x: base.x, y: base.y })
    const next = {
      ...base.view,
      zoom: Math.min(64, Math.max(0.01, base.scale * e.scale)),
      rotation: base.view.rotation + e.rotation,
    }
    const pos = matrix(next, frame).m.transformPoint(anchor)
    setView({
      ...next,
      panX: next.panX + e.clientX - r.left - pos.x,
      panY: next.panY + e.clientY - r.top - pos.y,
    })
  }
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    e.preventDefault()
    const r = viewport.current!.getBoundingClientRect()
    if (e.ctrlKey || e.metaKey || prefs.wheelZoom)
      setView(
        zoomAt(
          view,
          frame,
          transform.scale * Math.exp(-e.deltaY * 0.012),
          e.clientX - r.left,
          e.clientY - r.top,
        ),
      )
    else
      setView({
        ...view,
        panX: view.panX - (e.shiftKey ? e.deltaY : e.deltaX),
        panY: view.panY - (e.shiftKey ? 0 : e.deltaY),
      })
  }
  useLayoutEffect(() => {
    reportFrame(frame)
    reportScale(transform.scale)
  }, [frame, reportFrame, transform.scale, reportScale])
  useLayoutEffect(() => {
    const node = viewport.current!,
      el = board.current!
    const ro = new ResizeObserver(() =>
      setSize({ width: node.clientWidth, height: node.clientHeight }),
    )
    ro.observe(node)
    const handler = (e: WheelEvent) => {
      if (!gesture.current) wheel.current(e)
      else e.preventDefault()
    }
    const gestures = ['gesturestart', 'gesturechange', 'gestureend']
    const onGesture = (e: Event) => gestureEvent.current(e as Gesture)
    gestures.forEach((t) => node.addEventListener(t, onGesture, { passive: false }))
    const keys = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        e.target.matches('input,textarea,[contenteditable=true]')
      )
        return
      if (e.code === 'Space') {
        held.current.space = e.type === 'keydown'
        e.preventDefault()
      }
      if (e.code === 'KeyR') held.current.rotate = e.type === 'keydown'
    }
    const blur = () => {
      cancelAnimationFrame(momentum.current.raf)
      held.current = { space: false, rotate: false }
      sampling.current = null
      cursor.current?.classList.remove('sampling')
      resize.current = null
      drag.current = null
      stroke.current = null
      straightHeld.current = false
      guide()
      editor.endStroke(false)
    }
    const disconnect = connectPen(el, (held) => {
      straightHeld.current = held
      const current = stroke.current
      if (!current) return
      current.path.constrain(held)
      editor.flushBrush(
        current.brush.opacity ?? 1,
        current.brush.tool === 'eraser',
        current.brush.color,
      )
    })
    node.addEventListener('wheel', handler, { passive: false })
    window.addEventListener('keydown', keys)
    window.addEventListener('keyup', keys)
    window.addEventListener('blur', blur)
    return () => {
      gestures.forEach((t) => node.removeEventListener(t, onGesture))
      disconnect()
      ro.disconnect()
      blur()
      node.removeEventListener('wheel', handler)
      window.removeEventListener('keydown', keys)
      window.removeEventListener('keyup', keys)
      window.removeEventListener('blur', blur)
    }
  }, [editor])
  function point(e: PointerEvent, r = viewport.current!.getBoundingClientRect()): Point {
    const p = transform.inverse.transformPoint({ x: e.clientX - r.left, y: e.clientY - r.top })
    if (display.snap && doc.guides)
      for (const g of doc.guides)
        if (Math.abs(p[g.axis] - g.value) * transform.scale < 6) p[g.axis] = g.value
    return {
      x: p.x,
      y: p.y,
      tiltX: e.tiltX,
      tiltY: e.tiltY,
      twist: e.twist,
      t: e.timeStamp,
      pressure:
        e.pointerType === 'pen'
          ? brushPressure(e.pressure, prefs.pressure, prefs.fullForce, prefs.minimumWidth)
          : (brush.mousePressure ?? 1),
    }
  }
  function down(e: ReactPointer<HTMLDivElement>) {
    if (
      stroke.current ||
      drag.current ||
      (e.pointerType === 'touch' && prefs.palm) ||
      ![0, 1, 5].includes(e.button)
    )
      return
    cancelAnimationFrame(momentum.current.raf)
    if (e.nativeEvent.isTrusted) e.currentTarget.setPointerCapture(e.pointerId)
    if (e.ctrlKey && e.altKey) {
      resize.current = { id: e.pointerId, x: e.clientX, size: brush.size }
      return
    }
    if (held.current.space && (e.ctrlKey || e.metaKey)) {
      const p = viewport.current!.getBoundingClientRect()
      setView(
        zoomAt(
          view,
          frame,
          transform.scale * (e.altKey ? 0.5 : 2),
          e.clientX - p.left,
          e.clientY - p.top,
        ),
      )
      return
    }
    if (
      brush.tool === 'rotate' ||
      brush.tool === 'hand' ||
      held.current.space ||
      held.current.rotate ||
      e.button === 1
    ) {
      momentum.current = { raf: 0, x: e.clientX, y: e.clientY, t: performance.now(), vx: 0, vy: 0 }
      drag.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        view,
        rotate: held.current.rotate || brush.tool === 'rotate',
      }
      return
    }
    if (brush.tool === 'eyedropper' || (e.altKey && brush.tool === 'brush')) {
      sampling.current = { id: e.pointerId, old: brush.color }
      sample(e.nativeEvent)
      return
    }
    if (extras.down(e.nativeEvent, point(e.nativeEvent))) return
    if (selection.down(e.nativeEvent, point(e.nativeEvent))) return
    const b = { ...brush, tool: prefs.eraser && e.buttons & 32 ? ('eraser' as const) : brush.tool }
    const g = editor.startStroke(
      b.tool === 'eraser' ? 'Erase' : straightHeld.current ? 'Straight line' : 'Brush stroke',
    )
    if (!g) {
      message('Select a visible, unlocked layer to draw.')
      return
    }
    const pt = point(e.nativeEvent),
      a = anchor.current
    const from =
      !straightHeld.current && e.shiftKey && a?.active === doc.active && a.revision === doc.revision
        ? a.point
        : pt
    const path = new GuidedStroke(
      b,
      (bounds, paint) => editor.brushDab(bounds, paint),
      transform.scale,
      guide,
      from,
      straightHeld.current,
    )
    if (from !== pt) path.add(pt)
    editor.flushBrush(b.opacity ?? 1, b.tool === 'eraser', b.color)
    stroke.current = { id: e.pointerId, brush: b, path }
  }
  function move(e: ReactPointer<HTMLDivElement>) {
    const r = viewport.current!.getBoundingClientRect(),
      ring = cursor.current!
    if (!stroke.current && display.readout && readout.current) {
      const p = point(e.nativeEvent)
      readout.current.value =
        Math.floor(p.x) +
        ', ' +
        Math.floor(p.y) +
        ' px · ' +
        (sampleColor(doc, p.x, p.y, 1, true) ?? 'Transparent')
    }
    if (display.cursor && ['brush', 'eraser', 'eyedropper'].includes(brush.tool)) {
      const predicted = e.nativeEvent.getPredictedEvents?.().at(-1)
      ring.hidden = false
      ring.style.left = (predicted?.clientX ?? e.clientX) - r.left + 'px'
      ring.style.top = (predicted?.clientY ?? e.clientY) - r.top + 'px'
    }
    const s = stroke.current
    if (s && s.id === e.pointerId) {
      const events = e.nativeEvent.getCoalescedEvents?.()
      if (straightHeld.current) s.path.add(point(e.nativeEvent, r))
      else
        for (const event of events?.length ? events : [e.nativeEvent]) s.path.add(point(event, r))
      editor.flushBrush(s.brush.opacity ?? 1, s.brush.tool === 'eraser', s.brush.color)
      return
    }
    if (extras.move(e.nativeEvent, point(e.nativeEvent, r))) return
    if (selection.move(e.nativeEvent, point(e.nativeEvent), held.current.space)) return
    if (sampling.current?.id === e.pointerId) {
      sample(e.nativeEvent)
      return
    }
    if (resize.current?.id === e.pointerId) {
      resizeBrush(
        Math.max(
          1,
          Math.min(
            2000,
            Math.round(resize.current.size + (e.clientX - resize.current.x) / transform.scale),
          ),
        ),
      )
      return
    }
    const d = drag.current
    if (d?.id === e.pointerId) {
      const motion = momentum.current,
        now = performance.now(),
        dt = Math.max(4, now - motion.t)
      motion.vx = (e.clientX - motion.x) / dt
      motion.vy = (e.clientY - motion.y) / dt
      motion.x = e.clientX
      motion.y = e.clientY
      motion.t = now
      if (d.rotate) {
        const angle = d.view.rotation + (e.clientX - d.x) * 0.4
        setView({ ...d.view, rotation: e.shiftKey ? Math.round(angle / 15) * 15 : angle })
      } else
        setView({
          ...d.view,
          panX: d.view.panX + e.clientX - d.x,
          panY: d.view.panY + e.clientY - d.y,
        })
      return
    }
  }
  function end(id: number, commit: boolean, alt = false, up?: PointerEvent) {
    if (extras.end(id, commit, alt)) return
    if (selection.end(id, commit)) return
    if (sampling.current?.id === id) {
      if (commit && sampling.current.color) setColor(sampling.current.color)
      sampling.current = null
      cursor.current?.classList.remove('sampling')
      return
    }
    if (resize.current?.id === id) resize.current = null
    if (drag.current?.id === id) {
      const d = drag.current,
        motion = momentum.current
      drag.current = null
      if (
        commit &&
        !d.rotate &&
        brush.tool === 'hand' &&
        performance.now() - motion.t < 60 &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        let panX = d.view.panX + motion.x - d.x,
          panY = d.view.panY + motion.y - d.y,
          last = performance.now()
        const tick = (now: number) => {
          const dt = Math.min(32, now - last)
          last = now
          motion.vx *= Math.exp(-dt / 95)
          motion.vy *= Math.exp(-dt / 95)
          if (Math.hypot(motion.vx, motion.vy) < 0.045) return
          panX += motion.vx * dt
          panY += motion.vy * dt
          setView({ ...d.view, panX, panY })
          motion.raf = requestAnimationFrame(tick)
        }
        motion.raf = requestAnimationFrame(tick)
      }
    }
    if (stroke.current?.id !== id) return
    if (commit) {
      if (up && stroke.current.path.constrained) {
        stroke.current.path.add({ ...point(up), pressure: stroke.current.path.last.pressure })
      }
      stroke.current.path.finish()
      editor.flushBrush(
        stroke.current.brush.opacity ?? 1,
        stroke.current.brush.tool === 'eraser',
        stroke.current.brush.color,
      )
    }
    if (commit && stroke.current.brush.tool === 'brush' && !editor.maskTarget)
      remember(stroke.current.brush.color)
    guide()
    const last = stroke.current.path.last
    stroke.current = null
    editor.endStroke(commit)
    if (commit)
      anchor.current = { point: last, active: doc.active, revision: editor.getSnapshot().revision }
  }
  const diameter = Math.max(3, brush.size * transform.scale)
  return (
    <div className="viewport-frame">
      {viewControls}
      <RotationHandles view={view} scale={transform.scale} change={setView} />
      <div className="viewport" ref={viewport}>
        <div
          ref={board}
          role="region"
          tabIndex={0}
          data-testid="artboard"
          aria-label={t('Drawing canvas')}
          className={'artboard ' + brush.tool}
          style={{
            width: doc.width,
            height: doc.height,
            transformOrigin: '0 0',
            transform: transform.m.toString(),
          }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={(e) => end(e.pointerId, true, e.altKey, e.nativeEvent)}
          onPointerCancel={(e) => end(e.pointerId, false)}
          onLostPointerCapture={(e) => {
            if (brush.tool !== 'polygon') end(e.pointerId, false)
          }}
          onPointerLeave={() => {
            if (cursor.current) cursor.current.hidden = true
          }}
          onContextMenu={(e) => e.preventDefault()}
        />
        <Projection editor={editor} m={transform.m} width={size.width} height={size.height} />
        <svg className="pen-line-guide" aria-hidden="true">
          <g transform={transform.m.toString()}>
            <line
              ref={lineGuide}
              stroke={brush.tool === 'eraser' ? 'currentColor' : brush.color}
              strokeWidth={Math.max(1 / transform.scale, brush.size * 0.6)}
              strokeLinecap="round"
            />
          </g>
        </svg>
        {display.readout && <output className="tool-status" ref={readout} />}
        <DisplayOverlay doc={doc} m={transform.m} w={size.width} h={size.height} />
        {extras.overlay}
        {display.edges && (
          <SelectionOverlay
            doc={doc}
            m={transform.m}
            path={selection.path}
            painting={editor.painting}
          />
        )}
        {selection.working && (
          <div className="tool-status" role="status">
            {t('Selecting…')}{' '}
          </div>
        )}
        <div
          className={'brush-ring cursor-' + prefs.cursor}
          hidden
          ref={cursor}
          style={{ width: diameter, height: diameter }}
        />
      </div>
    </div>
  )
}
