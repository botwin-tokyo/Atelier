// Some tablet drivers report nib pressure without delivering a WebKit click.
// Let ordinary UI events win, and supply a tap only for an unmatched HID contact.
export function penControls() {
  let target: HTMLElement | null = null
  let downX = 0,
    downY = 0
  let trustedTarget: EventTarget | null = null
  let trustedTime = -Infinity
  let clickedTarget: EventTarget | null = null
  let clickedTime = -Infinity
  let pressTime = 0
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const trustedPress = (event: PointerEvent) => {
    if (event.isTrusted) {
      trustedTarget = event.target
      trustedTime = performance.now()
    }
  }
  const trustedClick = (event: MouseEvent) => {
    if (event.isTrusted) {
      clickedTarget = event.target
      clickedTime = performance.now()
    }
  }
  window.addEventListener('pointerdown', trustedPress, true)
  window.addEventListener('click', trustedClick, true)
  function hit(el: HTMLElement, other: EventTarget | null) {
    return other instanceof Node && el.contains(other)
  }
  function adjust(el: HTMLElement, x: number, y: number, phase: string) {
    if (el instanceof HTMLInputElement && el.type === 'range') {
      const box = el.getBoundingClientRect(),
        min = Number(el.min),
        max = Number(el.max)
      const v = Math.round(min + (max - min) * Math.min(1, Math.max(0, (x - box.left) / box.width)))
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(v))
      el.dispatchEvent(new Event('input', { bubbles: true }))
    } else if (el.hasAttribute('data-pen-drag')) {
      el.dispatchEvent(
        new PointerEvent(phase, {
          bubbles: true,
          pointerId: 0x4155,
          pointerType: 'pen',
          buttons: phase === 'pointerup' ? 0 : 1,
          clientX: x,
          clientY: y,
        }),
      )
    }
  }
  return {
    start(x: number, y: number) {
      const el = document
        .elementFromPoint(x, y)
        ?.closest<HTMLElement>('button,input,[role="menuitem"],[data-pen-drag]')
      target = null
      pressTime = performance.now()
      downX = x
      downY = y
      if (
        !el ||
        el.closest('[inert],:disabled') ||
        (pressTime - trustedTime < 100 && hit(el, trustedTarget))
      )
        return
      target = el
      adjust(el, x, y, 'pointerdown')
    },
    move(x: number, y: number) {
      if (target) adjust(target, x, y, 'pointermove')
    },
    end(x: number, y: number) {
      const el = target
      target = null
      if (!el) return
      adjust(el, x, y, 'pointerup')
      if (
        el.hasAttribute('data-pen-drag') ||
        (el instanceof HTMLInputElement && el.type === 'range')
      )
        return
      if (Math.hypot(x - downX, y - downY) > 12 || !hit(el, document.elementFromPoint(x, y))) return
      const start = pressTime
      const timer = setTimeout(() => {
        timers.delete(timer)
        if (
          !el.isConnected ||
          el.closest('[inert],:disabled') ||
          (clickedTime >= start - 100 && hit(el, clickedTarget))
        )
          return
        el.focus()
        el.click()
      }, 60)
      timers.add(timer)
    },
    cancel() {
      target = null
    },
    destroy() {
      target = null
      timers.forEach(clearTimeout)
      window.removeEventListener('pointerdown', trustedPress, true)
      window.removeEventListener('click', trustedClick, true)
    },
  }
}
