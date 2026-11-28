// With the Vite development server running, pass its URL as the first argument.
import { chromium } from '@playwright/test'
const browser = await chromium.launch({ executablePath: process.env.ATELIER_CHROMIUM })
try {
  const page = await browser.newPage({ viewport: { width: 1586, height: 992 } })
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173')
  await page.waitForSelector('.artboard')
  const metrics = await page.evaluate(async () => {
    const { Editor } = await import('/src/engine/editor.ts')
    const { layer, newDrawing } = await import('/src/engine/document.ts')
    const { openPsd, exportPsd } = await import('/src/io/psd.ts')
    const { BrushStroke } = await import('/src/engine/brushes/stroke.ts')
    const { TileRenderer } = await import('/src/engine/render/gpu.ts')
    const doc = newDrawing()
    doc.layers = Array.from({ length: 10 }, (_, i) =>
      layer('Paint ' + i, 3000, 2000, i === 0 ? '#f9f2e4' : undefined),
    )
    for (const [i, l] of doc.layers.entries()) {
      const stamp = document.createElement('canvas')
      stamp.width = 320
      stamp.height = 220
      const ctx = stamp.getContext('2d')
      ctx.fillStyle = 'rgb(' + i * 20 + ',80,100)'
      ctx.fillRect(5, 8, 300, 190)
      l.pixels.importImage(stamp, i * 250, i * 160)
    }
    doc.active = doc.layers.at(-1).id
    const blob = await exportPsd(doc),
      start = performance.now()
    const loaded = await openPsd(blob)
    const openMs = performance.now() - start
    const editor = new Editor(loaded.doc),
      times = []
    for (let row = 0; row < 100; row++) {
      editor.startStroke()
      const brush = new BrushStroke(
        { color: '#272727', tool: 'brush', pressure: true, size: 22, flow: 0.86 },
        (b, paint) => editor.brushDab(b, paint),
      )
      for (let i = 0; i < 60; i++) {
        const tick = performance.now()
        brush.add({
          x: 120 + i * 30,
          y: 180 + row * 14 + 30 * Math.sin(i / 8),
          pressure: (i + 1) / 60,
        })
        editor.flushBrush(0.9, false)
        times.push(performance.now() - tick)
      }
      brush.finish()
      editor.endStroke(true)
    }
    const undoStart = performance.now()
    await editor.undo()
    const undoMs = performance.now() - undoStart
    const redoStart = performance.now()
    await editor.redo()
    const redoMs = performance.now() - redoStart
    const canvas = document.createElement('canvas')
    canvas.width = 1160
    canvas.height = 780
    const gl = canvas.getContext('webgl2'),
      renderer = new TileRenderer(gl),
      intervals = []
    let last
    for (let i = 0; i < 121; i++) {
      const timestamp = await new Promise((resolve) => requestAnimationFrame(resolve))
      if (last !== undefined) intervals.push(timestamp - last)
      last = timestamp
      const m = new DOMMatrix()
        .translate(150 + i, 75)
        .scale(0.34 + i * 0.0007)
        .rotate(i * 0.08)
      renderer.render(editor.getSnapshot(), m, 1160, 780, 1)
      gl.flush()
    }
    renderer.dispose()
    const percentile = (a, p) => a.sort((x, y) => x - y)[Math.ceil(a.length * p) - 1]
    const fps = (frames) => (1000 * frames.length) / frames.reduce((total, ms) => total + ms, 0)
    return {
      coldBrowserMountMs: performance.getEntriesByName('atelier:interactive')[0]?.startTime,
      openMs,
      psdBytes: blob.size,
      layers: loaded.doc.layers.length,
      undoMs,
      redoMs,
      strokeProcessingP95Ms: percentile(times, 0.95),
      meanRedrawFps: fps(intervals),
      cachedRedrawFps: fps(intervals.slice(1)),
      firstFrameMs: intervals[0],
      frameP95Ms: percentile(intervals, 0.95),
      historySteps: editor.history.cursor,
      residentHistoryMiB: editor.history.residentBytes / 1048576,
      jsHeapMiB: performance.memory?.usedJSHeapSize / 1048576,
    }
  })
  console.log(JSON.stringify(metrics, null, 2))
} finally {
  await browser.close()
}
