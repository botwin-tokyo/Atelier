import { useLayoutEffect, useRef } from 'react'
import type { Editor } from '../engine/editor'
import { TileRenderer } from '../engine/render/gpu'
import { recordFrame } from '../engine/render/metrics'
import { isTauri } from '@tauri-apps/api/core'
import { drawStack, structured } from '../engine/render/stack'
interface Props {
  editor: Editor
  m: DOMMatrix
  width: number
  height: number
}
export function Projection({ editor, m, width, height }: Props) {
  const gpu = useRef<HTMLCanvasElement>(null),
    cpu = useRef<HTMLCanvasElement>(null)
  const scene = useRef({ m, width, height }),
    redraw = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    scene.current = { m, width, height }
    redraw.current()
  }, [m, width, height])
  useLayoutEffect(() => {
    const target = gpu.current!,
      fallback = cpu.current!
    const gl = target.getContext('webgl2', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    })
    let renderer: TileRenderer | undefined,
      raf = 0
    const directOnMac = isTauri() && /Mac/.test(navigator.platform)
    let layers = editor.getSnapshot().layers
    function paint() {
      raf = 0
      const { width: w, height: h, m } = scene.current,
        dpr = devicePixelRatio
      if (w <= 0 || h <= 0) return
      const doc = editor.projection()
      const useGpu = !!renderer && !(directOnMac && !structured(doc.layers))
      target.hidden = !useGpu
      fallback.hidden = useGpu
      target.parentElement!.dataset.renderer = useGpu ? 'webgl2' : 'canvas2d'
      const canvas = useGpu ? target : fallback,
        px = Math.round(w * dpr),
        py = Math.round(h * dpr)
      if (canvas.width !== px || canvas.height !== py) {
        canvas.width = px
        canvas.height = py
      }
      const start = performance.now()
      if (useGpu && renderer) {
        renderer.render(doc, m, w, h, dpr)
        recordFrame(start, renderer.cachedTiles, renderer.textureBytes)
        return
      }
      const g = fallback.getContext('2d')!
      g.resetTransform()
      g.clearRect(0, 0, px, py)
      g.save()
      g.setTransform(m.a * dpr, m.b * dpr, m.c * dpr, m.d * dpr, m.e * dpr, m.f * dpr)
      g.beginPath()
      g.rect(0, 0, doc.width, doc.height)
      g.clip()
      g.imageSmoothingEnabled = Math.hypot(m.a, m.b) < 4
      drawStack(g, doc)
      g.restore()
      recordFrame(start, 0, 0)
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint)
    }
    let lastFlush = 0
    function flushInput() {
      const now = performance.now()
      if (directOnMac && raf && now - lastFlush >= 8 && !structured(editor.projection().layers)) {
        cancelAnimationFrame(raf)
        lastFlush = now
        paint()
      }
    }
    window.addEventListener('atelier:pen-flush', flushInput)
    function rebuild() {
      if (gl && !gl.isContextLost())
        try {
          renderer = new TileRenderer(gl)
        } catch (error) {
          console.warn('Atelier renderer fallback', error)
        }
      target.hidden = !renderer
      fallback.hidden = !!renderer
      target.parentElement!.dataset.renderer = renderer ? 'webgl2' : 'canvas2d'
      schedule()
    }
    function lose(e: Event) {
      e.preventDefault()
      renderer = undefined
      rebuild()
    }
    const dirty = editor.events.on('pixels:dirty', (bounds) => {
      renderer?.invalidate(bounds.x, bounds.y, bounds.right, bounds.bottom)
      schedule()
    })
    const change = editor.subscribe(() => {
      const next = editor.getSnapshot().layers
      if (next !== layers) {
        renderer?.invalidate()
        layers = next
      }
      schedule()
    })
    target.addEventListener('webglcontextlost', lose)
    target.addEventListener('webglcontextrestored', rebuild)
    window.addEventListener('resize', schedule)
    redraw.current = schedule
    rebuild()
    return () => {
      cancelAnimationFrame(raf)
      redraw.current = () => {}
      dirty()
      change()
      renderer?.dispose()
      window.removeEventListener('atelier:pen-flush', flushInput)
      window.removeEventListener('resize', schedule)
      target.removeEventListener('webglcontextlost', lose)
      target.removeEventListener('webglcontextrestored', rebuild)
    }
  }, [editor])
  return (
    <>
      <canvas className="projection" ref={gpu} aria-hidden="true" />
      <canvas className="projection" ref={cpu} aria-hidden="true" hidden />
    </>
  )
}
