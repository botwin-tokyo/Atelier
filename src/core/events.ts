export class Events<Signals extends Record<string, unknown>> {
  private handlers = new Map<keyof Signals, Set<(value: unknown) => void>>()
  on<K extends keyof Signals>(name: K, fn: (value: Signals[K]) => void) {
    let listeners = this.handlers.get(name)
    if (!listeners) {
      listeners = new Set()
      this.handlers.set(name, listeners)
    }
    const listener = (value: unknown) => fn(value as Signals[K])
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  emit<K extends keyof Signals>(name: K, value: Signals[K]) {
    for (const fn of this.handlers.get(name) ?? []) fn(value)
  }
}
