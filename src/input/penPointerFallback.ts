// AppKit and WebKit can both deliver one tip contact. Give the batched pressure
// stream one short delivery interval, then use the browser stream for that stroke.
export function penPointerFallback(surface: HTMLElement, nativeDrawing: () => boolean) {
  let owner: 'waiting' | 'native' | 'web' | undefined
  let pointer = -1
  let ended = false
  let pending: PointerEvent[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  function reset() {
    clearTimeout(timer)
    owner = undefined
    pointer = -1
    ended = false
    pending = []
  }
  function replayPending() {
    if (owner !== 'waiting') return
    owner = 'web'
    for (const event of pending) {
      const copy = new PointerEvent(event.type, event)
      const samples = event.getCoalescedEvents?.() ?? []
      if (samples.length)
        Object.defineProperty(copy, 'getCoalescedEvents', { value: () => samples })
      surface.dispatchEvent(copy)
    }
    pending = []
    if (ended) reset()
  }
  function handle(event: Event) {
    const e = event as PointerEvent
    if (!e.isTrusted || e.pointerType === 'touch') return
    if (e.type === 'pointerdown') {
      if (e.button !== 0 && e.button !== 5) return
      if (ended) replayPending()
      reset()
      pointer = e.pointerId
      owner = nativeDrawing() ? 'native' : 'waiting'
      surface.setPointerCapture(pointer)
      if (owner === 'waiting') timer = setTimeout(replayPending, 12)
    }
    if (e.pointerId !== pointer) return
    ended ||=
      e.type === 'pointerup' || e.type === 'pointercancel' || e.type === 'lostpointercapture'
    if (owner === 'waiting') pending.push(e)
    if (owner !== 'web') e.stopImmediatePropagation()
    if (ended && owner !== 'waiting') reset()
  }
  function acceptNative() {
    if (owner === 'web') return false
    if (owner === 'waiting') {
      clearTimeout(timer)
      pending = []
      owner = 'native'
      if (ended) reset()
    }
    return true
  }
  return { handle, acceptNative, reset }
}
