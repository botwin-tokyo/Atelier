export interface Command {
  id: string
  label: string
  run: () => unknown
  menu?: string
  shortcut?: string
  defaultShortcut?: string
  enabled?: boolean
}
export function keyChord(
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>,
) {
  return [
    event.ctrlKey || event.metaKey ? 'Mod' : '',
    event.altKey ? 'Alt' : '',
    event.shiftKey ? 'Shift' : '',
    event.key.toLowerCase(),
  ]
    .filter(Boolean)
    .join('+')
}
export class Registry {
  private items = new Map<string, Command>()
  constructor(
    private onError: (message: string) => void,
    private bindings: Record<string, string> = {},
  ) {}
  register(
    id: string,
    label: string,
    run: () => unknown,
    menu?: string,
    shortcut?: string,
    enabled = true,
  ) {
    if (this.items.has(id)) throw Error('Duplicate command ' + id)
    this.items.set(id, {
      id,
      label,
      run,
      menu,
      shortcut: this.bindings[id] ?? shortcut,
      defaultShortcut: shortcut,
      enabled,
    })
  }
  list() {
    return [...this.items.values()]
  }
  execute(id: string) {
    const command = this.items.get(id)
    if (!command || !command.enabled) return false
    try {
      Promise.resolve(command.run()).catch((e) => this.onError(String(e)))
    } catch (e) {
      this.onError(String(e))
    }
    return true
  }
  dispatch(key: string) {
    const match = this.list().find((c) => c.shortcut === key)
    return match ? this.execute(match.id) : false
  }
}
