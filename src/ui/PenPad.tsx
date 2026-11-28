import { t } from '../i18n/locale'
import { useEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { draw, type Point } from '../engine/brush'

import { configure, useSettings } from '../core/preferences/settings'
import { brushPressure, comfortableForce } from '../input/pressure'
import { penControls } from '../input/penControls'
import '../input/nativePen'

const initial = {
  route: 'Web input',
  display: '',
  hover: 0,
  nativeContacts: 0,
  webContacts: 0,
  raw: 0,
  rawMax: 0,
  peak: 0,
  minContact: 0,
  pressureSamples: 0,
  strokes: 0,
  samples: 0,
  low: 1,
  high: 0,
  source: 'Waiting for input',
}

export function PenPad() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const collecting = useRef(true),
    samples = useRef<number[]>([])
  const [calibrated, setCalibrated] = useState(false)
  const [reading, setReading] = useState(initial)
  useEffect(() => {
    const el = canvas.current!
    const stats = { ...initial }
    const controls = penControls()
    let outside = false
    function finishCalibration() {
      if (!collecting.current) return
      const fullForce = comfortableForce(samples.current)
      if (fullForce === undefined) return
      configure({ fullForce })
      collecting.current = false
      setCalibrated(true)
    }
    let last: Point | undefined
    let pointer: number | undefined
    let native = false
    let live = true
    let nativeDown = false
    let lastReport = ''
    let lastWrite = 0
    function resize() {
      const box = el.getBoundingClientRect()
      const width = Math.max(1, Math.round(box.width * devicePixelRatio))
      const height = Math.max(1, Math.round(box.height * devicePixelRatio))
      if (el.width === width && el.height === height) return
      const tmp = document.createElement('canvas')
      tmp.width = el.width
      tmp.height = el.height
      tmp.getContext('2d')!.drawImage(el, 0, 0)
      el.width = width
      el.height = height
      el.getContext('2d')!.drawImage(tmp, 0, 0, width, height)
      last = undefined
    }
    function sample(x: number, y: number, down: boolean, pressure: number, pressurePen: boolean) {
      const box = el.getBoundingClientRect()
      if (!down || x < box.left || x >= box.right || y < box.top || y >= box.bottom) {
        last = undefined
        return
      }
      if (
        pressurePen &&
        down &&
        pressure > 0 &&
        collecting.current &&
        samples.current.length < 4096
      )
        samples.current.push(pressure)
      const prefs = useSettings.getState()
      const pt = {
        x: ((x - box.left) * el.width) / box.width,
        y: ((y - box.top) * el.height) / box.height,
        pressure: pressurePen
          ? brushPressure(pressure, prefs.pressure, prefs.fullForce, prefs.minimumWidth)
          : 1,
      }
      if (!last) stats.strokes++
      draw(
        el.getContext('2d')!,
        { tool: 'brush', color: '#222222', pressure: true, size: (30 * el.width) / box.width },
        last ?? pt,
        pt,
      )
      stats.samples++
      if (pressurePen) {
        stats.low = Math.min(stats.low, pressure)
        stats.high = Math.max(stats.high, pressure)
      }
      last = pt
    }
    const consume: NonNullable<typeof window.atelierPenBatch> = (batch) => {
      native = true
      stats.route = 'Mac native input'
      for (const [x, y, down, p, tablet, raw = -1, maximum = 0] of batch) {
        const box = el.getBoundingClientRect(),
          cx = x * innerWidth,
          cy = y * innerHeight
        if (!down && cx >= box.left && cx < box.right && cy >= box.top && cy < box.bottom)
          stats.hover++
        if (down && !nativeDown) {
          outside = cx < box.left || cx >= box.right || cy < box.top || cy >= box.bottom
          if (outside && raw >= 0) controls.start(cx, cy)
        } else if (outside && raw >= 0) {
          if (down) controls.move(cx, cy)
          else controls.end(cx, cy)
        }
        if (!down && nativeDown && !outside) finishCalibration()
        if (down && !nativeDown) stats.nativeContacts++
        nativeDown = down
        if (raw >= 0 && maximum > 0) {
          stats.raw = raw
          stats.rawMax = maximum
          if (down && cx >= box.left && cx < box.right && cy >= box.top && cy < box.bottom) {
            stats.peak = Math.max(stats.peak, raw)
            stats.minContact = stats.pressureSamples ? Math.min(stats.minContact, raw) : raw
            stats.pressureSamples++
          }
        }
        stats.source = raw >= 0 ? 'USB pen' : tablet ? 'Tablet' : 'Mouse-compatible'
        sample(cx, cy, down, p, tablet)
      }
    }
    window.atelierPenBatch = consume
    const press = (e: PointerEvent) => {
      if (e.button !== 0 || pointer !== undefined) return
      stats.webContacts++
      pointer = e.pointerId
      if (!native) {
        try {
          el.setPointerCapture(e.pointerId)
        } catch {
          /* Window release still ends the stroke. */
        }
        sample(e.clientX, e.clientY, true, e.pressure, e.pointerType === 'pen')
      }
    }
    const move = (e: PointerEvent) => {
      if (native) return
      if (pointer !== e.pointerId && !(e.buttons & 1)) {
        stats.hover++
        return
      }
      stats.source = e.pointerType
      for (const ev of e.getCoalescedEvents?.()?.length ? e.getCoalescedEvents() : [e])
        sample(ev.clientX, ev.clientY, true, ev.pressure, ev.pointerType === 'pen')
    }
    const release = () => {
      pointer = undefined
      if (!native) {
        last = undefined
        finishCalibration()
      }
    }
    const blur = () => {
      pointer = undefined
      last = undefined
      nativeDown = false
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    el.addEventListener('pointerdown', press)
    el.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', blur)
    if (isTauri())
      void invoke<boolean>('enable_pen_input')
        .then((enabled) => {
          if (live && enabled) {
            native = true
            stats.route = 'Mac native input'
          }
        })
        .catch(() => {
          stats.route = 'Web input (native unavailable)'
        })
    const timer = setInterval(() => {
      stats.display = screen.width + ' × ' + screen.height
      const report = JSON.stringify(stats)
      if (report === lastReport) return
      lastReport = report
      setReading({ ...stats })
      if (isTauri() && Date.now() - lastWrite >= 500) {
        lastWrite = Date.now()
        void invoke('record_pen_check', { report }).catch(() => {})
      }
    }, 100)
    return () => {
      controls.destroy()
      live = false
      if (window.atelierPenBatch === consume) delete window.atelierPenBatch
      clearInterval(timer)
      observer.disconnect()
      el.removeEventListener('pointerdown', press)
      el.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', blur)
    }
  }, [])
  return (
    <main
      style={{
        height: '100dvh',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: 20,
        color: '#eeeeee',
        background: 'var(--chrome-title)',
        fontFamily: 'system-ui',
      }}
    >
      <header>
        <strong style={{ letterSpacing: 4, color: '#d4d4d4' }}>ATELIER</strong>{' '}
        {t('Pen input / 入力')}{' '}
      </header>
      <p style={{ margin: 0 }}>
        {calibrated
          ? t('Pressure calibrated. Return to sketch to try it.')
          : t('Write a word at your normal pressure, then lift the pen.')}{' '}
      </p>
      <canvas
        ref={canvas}
        aria-label={t('Draw here')}
        style={{
          flex: '1 1 0',
          minHeight: 0,
          width: '100%',
          touchAction: 'none',
          backgroundColor: '#faf1df',
          backgroundImage: 'radial-gradient(#bcb5a7 1px, transparent 1px)',
          backgroundSize: '24px 24px',
          borderRadius: 3,
        }}
      />
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        {calibrated && (
          <button
            onClick={() => {
              samples.current = []
              collecting.current = true
              setCalibrated(false)
            }}
          >
            {t('Recalibrate')}
          </button>
        )}
        <label>
          {t('Tip pressure')}{' '}
          <meter
            aria-label={t('Measured tip pressure')}
            min={0}
            max={reading.rawMax || 1}
            value={reading.raw}
          />
        </label>
        <output>
          {reading.rawMax ? reading.raw + ' / ' + reading.rawMax : 'Waiting for a USB pen sample'}
        </output>
        {reading.pressureSamples > 0 && (
          <span>
            {t('Contact range')} {reading.minContact}–{reading.peak}
          </span>
        )}
      </div>
      <output>
        {reading.route} · {reading.source} {t('· Hover samples')} {reading.hover}{' '}
        {t('· Mac presses')} {reading.nativeContacts} {t('· Web presses')} {reading.webContacts}{' '}
        {t('· Ink strokes')} {reading.strokes}
      </output>
    </main>
  )
}
