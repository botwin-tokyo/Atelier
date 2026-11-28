import { invoke, isTauri } from '@tauri-apps/api/core'

import { useSettings } from '../core/preferences/settings'
import { penButtonEdges } from './penButtons'
import { penPointerFallback } from './penPointerFallback'
import { penControls } from './penControls'

export type NativeSample = [
  number,
  number,
  boolean,
  number,
  boolean,
  number?,
  number?,
  boolean?,
  number?,
  number?,
  boolean?,
  boolean?,
  boolean?,
  number?,
]
declare global {
  interface Window {
    atelierPenBatch?: (samples: NativeSample[]) => void
  }
}

// Feed both browser and native samples through the viewport's existing stroke lifecycle.
export function connectPen(surface: HTMLElement, straight: (held: boolean) => void) {
  const controls = penControls()
  let handlingControl = false
  let pressed = false
  let drawing = false
  let enabled = false
  let mounted = true
  const fallback = penPointerFallback(surface, () => drawing || blockTip)
  const id = 0x4154
  let motion: PointerEvent[] = []
  const flush = () => {
    const events = motion
    if (!events.length) return
    motion = []
    const last = events[events.length - 1]
    Object.defineProperty(last, 'getCoalescedEvents', { value: () => events })
    surface.dispatchEvent(last)
  }
  const send = (
    type: string,
    x: number,
    y: number,
    pressure: number,
    tablet: boolean,
    shiftKey = false,
    tiltX = 0,
    tiltY = 0,
    eraser = false,
    ctrlKey = false,
    altKey = false,
  ) => {
    const ev = new PointerEvent(type, {
      bubbles: true,
      pointerId: id,
      pointerType: tablet ? 'pen' : 'mouse',
      isPrimary: true,
      clientX: x,
      clientY: y,
      pressure,
      shiftKey,
      tiltX,
      tiltY,
      ctrlKey,
      altKey,
      buttons: type === 'pointerup' ? 0 : eraser ? 32 : 1,
      button: eraser ? 5 : 0,
    })
    if (type === 'pointermove') motion.push(ev)
    else {
      flush()
      surface.dispatchEvent(ev)
    }
  }
  let blockTip = false
  let allowSwitch = false
  let straightMask = 0
  let nativeX = 0,
    nativeY = 0
  function switchChanged(index: 1 | 2, down: boolean, native: boolean) {
    const bit = 1 << (index - 1)
    if (!down) {
      if (straightMask & bit) {
        flush()
        straightMask &= ~bit
        straight(!!straightMask)
      }
      return
    }
    if (!allowSwitch || surface.closest('[inert]')) return
    const prefs = useSettings.getState()
    const action = index === 1 ? prefs.penButton1 : prefs.penButton2
    if (action === 'none') return
    if (action === 'straight') {
      flush()
      straightMask |= bit
      straight(true)
      return
    }
    if (native && drawing) {
      send('pointerup', nativeX, nativeY, 0, true)
      drawing = false
    }
    blockTip = native
    window.dispatchEvent(new CustomEvent('atelier:pen-button', { detail: index }))
  }
  const updateSwitches = penButtonEdges((index, down) => switchChanged(index, down, true))
  const webSwitches = penButtonEdges((index, down) => switchChanged(index, down, false))
  let webTip = false
  const cancel = () => {
    blockTip = false
    webTip = false
    if (drawing) send('pointercancel', 0, 0, 0, true)
    updateSwitches(0)
    webSwitches(0)
    fallback.reset()
    controls.cancel()
    handlingControl = false
    pressed = false
    drawing = false
  }
  const consume = (batch: NativeSample[]) => {
    for (const [
      nx,
      ny,
      contact,
      p,
      tablet,
      raw,
      ,
      shift,
      tx,
      ty,
      eraser,
      ctrl,
      alt,
      buttons = 0,
    ] of batch) {
      const x = nx * innerWidth,
        y = ny * innerHeight
      allowSwitch = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight
      nativeX = x
      nativeY = y
      // Deliver the last contact coordinates before releasing a held line modifier.
      updateSwitches(drawing ? buttons | straightMask : buttons)
      if (!buttons && !contact) blockTip = false
      if (blockTip) {
        updateSwitches(buttons)
        pressed = contact
        continue
      }
      if (contact && !pressed) {
        const hit = document.elementFromPoint(x, y)
        drawing = !!hit && surface.contains(hit) && !surface.closest('[inert]')
        handlingControl = !drawing && raw !== undefined && raw >= 0
        if (drawing) drawing = fallback.acceptNative()
        if (handlingControl) controls.start(x, y)
        if (drawing) send('pointerdown', x, y, p, tablet, shift, tx, ty, eraser, ctrl, alt)
      } else if (handlingControl) {
        if (contact) controls.move(x, y)
        else {
          controls.end(x, y)
          handlingControl = false
        }
      } else if (contact && drawing) {
        send('pointermove', x, y, p, tablet, shift, tx, ty, eraser, ctrl, alt)
      } else if (!contact && drawing) {
        send('pointerup', x, y, 0, tablet, shift, tx, ty, eraser, ctrl, alt)
        drawing = false
      }
      updateSwitches(buttons)
      pressed = contact
    }
    flush()
    if (enabled && (drawing || batch.some((sample) => sample[2])))
      surface.dispatchEvent(new Event('atelier:pen-flush', { bubbles: true }))
  }
  // WebKit may deliver mouse compatibility events for a native pen sample.
  const ignoreDuplicate = (e: Event) => {
    if (enabled) fallback.handle(e)
  }
  const onWebPen = (event: Event) => {
    const e = event as PointerEvent
    if (enabled || !e.isTrusted || e.pointerType !== 'pen') return
    allowSwitch = !surface.closest('[inert]')
    const mask = e.type === 'pointercancel' ? 0 : (e.buttons & 2 ? 1 : 0) | (e.buttons & 4 ? 2 : 0)
    webSwitches(mask)
    const tip = !!(e.buttons & 33)
    // A barrel button already down makes the browser report tip contact as a move.
    if (e.type === 'pointermove' && tip !== webTip) {
      surface.dispatchEvent(
        new PointerEvent(tip ? 'pointerdown' : 'pointerup', {
          bubbles: true,
          pointerType: 'pen',
          pointerId: e.pointerId,
          clientX: e.clientX,
          clientY: e.clientY,
          pressure: e.pressure,
          tiltX: e.tiltX,
          tiltY: e.tiltY,
          twist: e.twist,
          button: e.buttons & 32 ? 5 : 0,
          buttons: e.buttons,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          ctrlKey: e.ctrlKey,
        }),
      )
    }
    webTip = e.type !== 'pointercancel' && tip
    if (mask && !tip) {
      if (e.type === 'pointerdown') surface.setPointerCapture(e.pointerId)
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }
  const webEvents = ['pointerdown', 'pointerup', 'pointermove', 'pointercancel']
  webEvents.forEach((type) => surface.addEventListener(type, onWebPen, true))
  window.atelierPenBatch = consume
  const events = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']
  events.forEach((type) => surface.addEventListener(type, ignoreDuplicate, true))
  if (isTauri())
    void invoke<boolean>('enable_pen_input')
      .then((ok) => {
        if (mounted) enabled = ok
      })
      .catch(() => {})
  window.addEventListener('blur', cancel)
  return () => {
    mounted = false
    cancel()
    controls.destroy()
    webEvents.forEach((type) => surface.removeEventListener(type, onWebPen, true))
    if (window.atelierPenBatch === consume) delete window.atelierPenBatch
    events.forEach((type) => surface.removeEventListener(type, ignoreDuplicate, true))
    window.removeEventListener('blur', cancel)
  }
}
