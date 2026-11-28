import { t } from '../../i18n/locale'
import { useEffect, useRef, useState } from 'react'
import { layer, type Drawing, type Layer } from '../../engine/document'
import type { Editor } from '../../engine/editor'
import type { Brush, Point } from '../../engine/brush'
import { flood } from '../../engine/selection/flood'
import type { XY } from '../../engine/selection/mask'
import { sampleColor } from '../../engine/color/sample'
import { toHex } from '../../engine/color/model'
import { useColors } from '../../engine/color/store'
import { gradient, fillMask, geometric } from '../../engine/tools/paint'
import {
  moveLayers,
  floatSelection,
  rect,
  reframe,
  transformLayer,
  type Box,
} from '../../engine/tools/geometry'
import { renderText, type TextStyle } from '../../engine/tools/text'
import { ancestors } from '../../engine/render/stack'
import { tileOrigin, tileSize } from '../../engine/render/raster'
import { selectedTree } from '../../engine/layers'
export type ToolAction = 'commit' | 'cancel' | 'align-left' | 'align-center' | 'align-right'
export const toolAction = (action: ToolAction) =>
  window.dispatchEvent(new CustomEvent('atelier:tool-action', { detail: action }))
interface Drag {
  id: number
  a: XY
  b: XY
  kind: Brush['tool']
  handle: number
  box?: Box
  matrix?: DOMMatrix
}
interface TextEdit {
  layer?: Layer
  point: XY
  box?: Box
  value: string
}
function bounds(l: Layer): Box {
  if (l.pixels.fill || !l.pixels.tiles.size)
    return { x: l.x, y: l.y, w: l.pixels.width, h: l.pixels.height }
  let left = l.pixels.width,
    top = l.pixels.height,
    right = 0,
    bottom = 0
  for (const key of l.pixels.tiles.keys()) {
    const p = tileOrigin(key)
    left = Math.min(left, p.x)
    top = Math.min(top, p.y)
    right = Math.max(right, p.x + tileSize)
    bottom = Math.max(bottom, p.y + tileSize)
  }
  return {
    x: l.x + left,
    y: l.y + top,
    w: Math.min(l.pixels.width, right) - left,
    h: Math.min(l.pixels.height, bottom) - top,
  }
}
function handles({ x, y, w, h }: Box) {
  return [
    [0, 0],
    [0.5, 0],
    [1, 0],
    [1, 0.5],
    [1, 1],
    [0.5, 1],
    [0, 1],
    [0, 0.5],
  ].map(([u, v]) => ({ x: x + w * u, y: y + h * v }))
}
export function useCanvasTools(
  editor: Editor,
  doc: Drawing,
  brush: Brush,
  m: DOMMatrix,
  message: (s: string) => void,
  zoom: (factor: number, point: XY) => void,
) {
  const drag = useRef<Drag | null>(null),
    [preview, show] = useState<Drag | null>(null),
    [crop, setCrop] = useState<Box | null>(null),
    [matrix, setMatrix] = useState<DOMMatrix | null>(null),
    [text, editText] = useState<TextEdit | null>(null),
    [busy, setBusy] = useState(false)
  const textNode = useRef<HTMLDivElement>(null),
    revision = useRef(0)
  const live = useRef<{
    action: (s: ToolAction) => void
    key: (e: KeyboardEvent) => void
    reset: () => void
  }>({ action: () => {}, key: () => {}, reset: () => {} })
  const active = doc.layers.find((l) => l.id === doc.active)!,
    ids = editor.selectedIds.includes(doc.active) ? editor.selectedIds : [doc.active],
    scale = Math.hypot(m.a, m.b)
  const box = bounds(active)
  const style: TextStyle = {
    value: '',
    font: 'Barlow Condensed',
    size: 48,
    color: brush.color,
    bold: false,
    italic: false,
    align: 'left',
    vertical: false,
    leading: 1.2,
    tracking: 0,
    ...text?.layer?.text,
    ...brush.textStyle,
  }
  function reset() {
    editor.previewTransform([])
    drag.current = null
    show(null)
    setCrop(null)
    setMatrix(null)
    editText(null)
    revision.current++
    setBusy(false)
  }
  function commitText() {
    if (!text) return
    const value = textNode.current?.innerText ?? text.value
    if (value.trim()) {
      const settings = {
        ...style,
        value,
        boxWidth: text.box?.w ?? text.layer?.text?.boxWidth,
        boxHeight: text.box?.h ?? text.layer?.text?.boxHeight,
      }
      const pixels = renderText(settings),
        prev = text.layer
      if (prev)
        editor.changeLayer(prev.id, {
          text: settings,
          pixels,
          name: value.split('\n')[0].slice(0, 40),
        })
      else {
        const next = {
          ...layer(value.split('\n')[0].slice(0, 40), pixels.width, pixels.height),
          pixels,
          text: settings,
          x: Math.round(text.point.x),
          y: Math.round(text.point.y),
          parent: active.group ? active.id : active.parent,
        }
        editor.edit('Add text layer', (d) => {
          const layers = [...d.layers]
          layers.splice(layers.findIndex((l) => l.id === d.active) + 1, 0, next)
          return { ...d, layers, active: next.id }
        })
      }
    }
    editText(null)
  }
  function action(kind: ToolAction) {
    if (kind === 'cancel') {
      reset()
      return
    }
    if (kind.startsWith('align-')) {
      const target =
        kind === 'align-left'
          ? 0
          : kind === 'align-right'
            ? doc.width - box.w
            : (doc.width - box.w) / 2
      editor.edit('Align layers', (d) => moveLayers(d, ids, target - box.x, 0))
      return
    }
    if (text) {
      commitText()
      return
    }
    if (crop) {
      editor.edit('Crop canvas', (d) => reframe(d, crop, brush.trim ?? false, brush.angle ?? 0))
      setCrop(null)
    }
    if (matrix) {
      editor.edit('Free transform', (d) => {
        const selected = selectedTree(d, ids)
        return {
          ...d,
          layers: d.layers.map((l) =>
            selected.includes(l) && !l.locked ? transformLayer(l, matrix) : l,
          ),
        }
      })
      setMatrix(null)
    }
  }
  function safe(fn: () => void) {
    try {
      fn()
    } catch (e) {
      message(String(e))
    }
  }
  live.current = {
    action: (s) => safe(() => action(s)),
    reset,
    key: (e) => {
      if (
        e.target instanceof HTMLElement &&
        e.target.matches('input,select,textarea,[contenteditable=true]')
      )
        return
      if (e.key === 'Escape' && (crop || matrix || drag.current)) {
        e.preventDefault()
        reset()
        return
      }
      if (e.key === 'Enter' && (crop || matrix)) {
        e.preventDefault()
        safe(() => action('commit'))
        return
      }
      if (brush.tool === 'move' && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const n = e.shiftKey ? 10 : 1,
          x = e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0,
          y = e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0
        editor.edit('Nudge layers', (d) => moveLayers(d, ids, x, y), 'nudge:' + ids.join(','))
      }
    },
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => live.current.key(e),
      cmd = (e: Event) => live.current.action((e as CustomEvent<ToolAction>).detail)
    window.addEventListener('keydown', key)
    window.addEventListener('atelier:tool-action', cmd)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('atelier:tool-action', cmd)
      revision.current++
    }
  }, [editor])
  useEffect(() => {
    live.current.reset()
  }, [editor, brush.tool])
  useEffect(() => {
    if (textNode.current && text) {
      textNode.current.textContent = text.value
      textNode.current.focus()
    }
  }, [text])
  function down(e: PointerEvent, p: Point) {
    if (
      ![
        'rectangle',
        'ellipse',
        'move',
        'crop',
        'zoom',
        'transform',
        'fill',
        'gradient',
        'text',
      ].includes(brush.tool)
    )
      return false
    if (text) {
      safe(commitText)
      return true
    }
    if (brush.tool === 'fill') {
      const seq = ++revision.current
      setBusy(true)
      void flood(doc, p.x, p.y, brush.sampleAll ?? true, {
        tolerance: brush.tolerance ?? 16,
        contiguous: brush.contiguous ?? true,
        antialias: brush.antialias ?? true,
        gap: brush.gap ?? 0,
        expand: brush.expand ?? 0,
      })
        .then((mask) => {
          if (seq === revision.current && doc.revision === editor.getSnapshot().revision)
            fillMask(editor, mask, brush)
        })
        .catch((e) => message(String(e)))
        .finally(() => {
          if (seq === revision.current) setBusy(false)
        })
      return true
    }
    if (brush.tool === 'move' && brush.autoSelect) {
      const hit = [...doc.layers]
        .reverse()
        .find(
          (l) =>
            !l.group &&
            l.visible &&
            !l.locked &&
            ancestors(doc.layers, l).every((p) => p.visible && !p.locked) &&
            sampleColor({ ...doc, active: l.id }, p.x, p.y, 1, false),
        )
      if (hit) editor.select(hit.id)
    }
    const base = brush.tool === 'transform' ? box : (crop ?? undefined)
    const points = base ? handles(base).map((q) => (matrix ? matrix.transformPoint(q) : q)) : []
    const handle = points.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) * scale < 10)
    const d = {
      id: e.pointerId,
      a: p,
      b: p,
      kind: brush.tool,
      handle,
      box: base,
      matrix: matrix ?? undefined,
    }
    drag.current = d
    show({ ...d })
    return true
  }
  function move(e: PointerEvent, p: Point) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return false
    if ((d.kind === 'rectangle' || d.kind === 'ellipse') && e.shiftKey) {
      const delta = Math.max(Math.abs(p.x - d.a.x), Math.abs(p.y - d.a.y))
      d.b = {
        x: d.a.x + Math.sign(p.x - d.a.x || 1) * delta,
        y: d.a.y + Math.sign(p.y - d.a.y || 1) * delta,
      }
    } else d.b = p
    if (d.kind === 'crop') {
      let next = rect(d.a, p)
      if (d.box && d.handle >= 0) {
        const list = handles(d.box),
          opp = list[(d.handle + 4) % 8]
        next = rect(opp, {
          x: d.handle === 1 || d.handle === 5 ? d.box.x + d.box.w : p.x,
          y: d.handle === 3 || d.handle === 7 ? d.box.y + d.box.h : p.y,
        })
        if (d.handle === 1 || d.handle === 5) {
          next.x = d.box.x
          next.w = d.box.w
        }
        if (d.handle === 3 || d.handle === 7) {
          next.y = d.box.y
          next.h = d.box.h
        }
      }
      if (d.handle < 0 && brush.shapeWidth && brush.shapeHeight && brush.marqueeStyle === 'ratio')
        next.h = Math.max(1, Math.round((next.w * brush.shapeHeight) / brush.shapeWidth))
      next.x = Math.max(0, Math.min(doc.width - 1, next.x))
      next.y = Math.max(0, Math.min(doc.height - 1, next.y))
      next.w = Math.min(next.w, doc.width - next.x)
      next.h = Math.min(next.h, doc.height - next.y)
      setCrop(next)
    }
    if (d.kind === 'transform' && d.box) {
      const cx = d.box.x + d.box.w / 2,
        cy = d.box.y + d.box.h / 2,
        base = d.matrix ?? new DOMMatrix(),
        a = base.inverse().transformPoint(d.a),
        b = base.inverse().transformPoint(p)
      let delta = new DOMMatrix()
      if (d.handle >= 0) {
        const opposite = handles(d.box)[(d.handle + 4) % 8]
        let sx =
            d.handle === 1 || d.handle === 5 ? 1 : (b.x - opposite.x) / (a.x - opposite.x || 1),
          sy = d.handle === 3 || d.handle === 7 ? 1 : (b.y - opposite.y) / (a.y - opposite.y || 1)
        if (e.shiftKey) {
          const k = Math.max(Math.abs(sx), Math.abs(sy))
          sx = Math.sign(sx || 1) * k
          sy = Math.sign(sy || 1) * k
        }
        delta = delta.translate(opposite.x, opposite.y)
        if (e.ctrlKey || e.metaKey)
          delta = delta
            .skewX((Math.atan2(b.x - a.x, d.box.h) * 180) / Math.PI)
            .skewY((Math.atan2(b.y - a.y, d.box.w) * 180) / Math.PI)
        else delta = delta.scale(Math.abs(sx) < 0.01 ? 0.01 : sx, Math.abs(sy) < 0.01 ? 0.01 : sy)
        delta = delta.translate(-opposite.x, -opposite.y)
      } else if (
        a.x < d.box.x ||
        a.y < d.box.y ||
        a.x > d.box.x + d.box.w ||
        a.y > d.box.y + d.box.h
      ) {
        const angle =
          ((Math.atan2(b.y - cy, b.x - cx) - Math.atan2(a.y - cy, a.x - cx)) * 180) / Math.PI
        delta = delta
          .translate(cx, cy)
          .rotate(e.shiftKey ? Math.round(angle / 15) * 15 : angle)
          .translate(-cx, -cy)
      } else delta = delta.translate(b.x - a.x, b.y - a.y)
      const next = base.multiply(delta)
      setMatrix(next)
      editor.previewTransform(
        selectedTree(doc, ids).map((l) => l.id),
        next,
      )
    }
    if (d.kind === 'move' && !doc.selection)
      editor.previewTransform(
        selectedTree(doc, ids).map((l) => l.id),
        new DOMMatrix().translate(p.x - d.a.x, p.y - d.a.y),
      )
    show({ ...d })
    return true
  }
  function end(id: number, ok: boolean, alt = false) {
    const d = drag.current
    if (!d || d.id !== id) return false
    drag.current = null
    show(null)
    if (d.kind === 'move') editor.previewTransform([])
    if (!ok) {
      editor.previewTransform(ids, d.matrix)
      if (d.kind === 'transform') setMatrix(d.matrix ?? null)
      if (d.kind === 'crop') setCrop(d.box ?? null)
      return true
    }
    safe(() => {
      const dx = d.b.x - d.a.x,
        dy = d.b.y - d.a.y
      if (d.kind === 'rectangle' || d.kind === 'ellipse') geometric(editor, d.a, d.b, brush)
      if (d.kind === 'gradient') gradient(editor, d.a, d.b, brush, toHex(useColors.getState().bg))
      if (d.kind === 'move' && (dx || dy))
        editor.edit('Move', (doc) =>
          doc.selection ? floatSelection(doc, dx, dy) : moveLayers(doc, ids, dx, dy),
        )
      if (d.kind === 'zoom')
        zoom(
          Math.hypot(dx, dy) * scale < 5
            ? alt
              ? 0.5
              : 2
            : Math.min(
                doc.width / Math.max(1, Math.abs(dx)),
                doc.height / Math.max(1, Math.abs(dy)),
              ),
          d.a,
        )
      if (d.kind === 'text') {
        const prev = [...doc.layers]
          .reverse()
          .find(
            (l) =>
              l.text &&
              l.visible &&
              !l.locked &&
              d.a.x >= l.x &&
              d.a.y >= l.y &&
              d.a.x < l.x + l.pixels.width &&
              d.a.y < l.y + l.pixels.height,
          )
        if (prev) editor.select(prev.id)
        const area = Math.hypot(dx, dy) * scale > 7 ? rect(d.a, d.b) : undefined
        editText({
          layer: prev,
          point: prev ? { x: prev.x, y: prev.y } : (area ?? d.a),
          value: prev?.text?.value ?? '',
          box: area,
        })
      }
    })
    return true
  }
  const b =
      crop ??
      (brush.tool === 'transform' || (brush.tool === 'move' && brush.showBounds) ? box : null),
    pending = preview ? rect(preview.a, preview.b) : null
  const textMatrix = text ? m.translate(text.point.x, text.point.y) : m
  const overlay = (
    <>
      <svg className="tool-overlay" aria-hidden="true">
        <g transform={m.toString()} stroke="#ddd" fill="none">
          {b && (
            <g
              transform={(brush.tool === 'crop' && brush.angle
                ? new DOMMatrix()
                    .translate(b.x + b.w / 2, b.y + b.h / 2)
                    .rotate(brush.angle)
                    .translate(-b.x - b.w / 2, -b.y - b.h / 2)
                : matrix
              )?.toString()}
            >
              {crop && (
                <path
                  fill="rgba(0,0,0,.5)"
                  fillRule="evenodd"
                  d={
                    'M0 0H' +
                    doc.width +
                    'V' +
                    doc.height +
                    'H0Z M' +
                    b.x +
                    ' ' +
                    b.y +
                    'h' +
                    b.w +
                    'v' +
                    b.h +
                    'h-' +
                    b.w +
                    'Z'
                  }
                />
              )}
              <rect x={b.x} y={b.y} width={b.w} height={b.h} vectorEffect="non-scaling-stroke" />
              {crop &&
                [1 / 3, 2 / 3].map((k) => (
                  <path
                    key={k}
                    vectorEffect="non-scaling-stroke"
                    d={
                      'M' +
                      (b.x + k * b.w) +
                      ' ' +
                      b.y +
                      'v' +
                      b.h +
                      ' M' +
                      b.x +
                      ' ' +
                      (b.y + k * b.h) +
                      'h' +
                      b.w
                    }
                  />
                ))}
              {handles(b).map((p, i) => (
                <rect
                  key={i}
                  x={p.x - 3 / scale}
                  y={p.y - 3 / scale}
                  width={6 / scale}
                  height={6 / scale}
                  fill="#111"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          )}
          {preview &&
            pending &&
            (preview.kind === 'ellipse' ? (
              <ellipse
                cx={pending.x + pending.w / 2}
                cy={pending.y + pending.h / 2}
                rx={pending.w / 2}
                ry={pending.h / 2}
                stroke={brush.color}
                fill={brush.solid ? brush.color : 'none'}
                strokeWidth={brush.size}
              />
            ) : preview.kind === 'rectangle' ||
              preview.kind === 'zoom' ||
              preview.kind === 'text' ? (
              <rect
                x={pending.x}
                y={pending.y}
                width={pending.w}
                height={pending.h}
                stroke={preview.kind === 'rectangle' ? brush.color : 'white'}
                fill={preview.kind === 'rectangle' && brush.solid ? brush.color : 'none'}
                strokeWidth={preview.kind === 'rectangle' ? brush.size : 1 / scale}
              />
            ) : preview.kind === 'gradient' || preview.kind === 'move' ? (
              <line
                x1={preview.a.x}
                y1={preview.a.y}
                x2={preview.b.x}
                y2={preview.b.y}
                vectorEffect="non-scaling-stroke"
              />
            ) : null)}
        </g>
      </svg>
      {text && (
        <div
          className="text-editor"
          contentEditable
          suppressContentEditableWarning
          ref={textNode}
          role="textbox"
          aria-label={t('Layer text')}
          style={{
            transform: textMatrix.toString(),
            width: text.box?.w ?? text.layer?.text?.boxWidth,
            minWidth: style.size * 2,
            minHeight: style.size * 1.2,
            color: style.color,
            fontFamily: style.font,
            fontSize: style.size,
            fontWeight: style.bold ? 'bold' : 'normal',
            fontStyle: style.italic ? 'italic' : 'normal',
            letterSpacing: style.tracking,
            textAlign: style.align,
            lineHeight: style.leading,
            writingMode: style.vertical ? 'vertical-rl' : 'horizontal-tb',
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
              e.preventDefault()
              safe(commitText)
            }
          }}
          onBlur={(e) => {
            if (!e.relatedTarget || !(e.relatedTarget as HTMLElement).closest('.options'))
              safe(commitText)
          }}
        />
      )}
      {busy && (
        <div className="tool-status" role="status">
          {t('Filling…')}{' '}
        </div>
      )}
    </>
  )
  return { down, move, end, overlay }
}
