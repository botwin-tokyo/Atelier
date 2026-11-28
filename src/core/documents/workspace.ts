import { fitted, type View } from '../../engine/render/view'
import { createStore } from 'zustand/vanilla'
import { Editor } from '../../engine/editor'
import { newDrawing, type Drawing } from '../../engine/document'

export interface Session {
  id: string
  name: string
  editor: Editor
  projectPath?: string
  sourcePath?: string
  saved: string | null
  view: View
}
interface WorkspaceState {
  tabs: Session[]
  active: string
}
export function isDirty(s: Session) {
  return s.editor.getSnapshot().revision !== s.saved
}
export class Workspace {
  readonly store = createStore<WorkspaceState>(() => ({ tabs: [], active: '' }))
  constructor() {
    this.open(newDrawing(), 'Untitled', true)
  }
  get active() {
    return this.store.getState().tabs.find((t) => t.id === this.store.getState().active)!
  }
  find(id: string) {
    return this.store.getState().tabs.find((t) => t.id === id)
  }
  open(
    doc: Drawing,
    name: string,
    clean: boolean,
    projectPath?: string,
    id = crypto.randomUUID() as string,
  ) {
    const session: Session = {
      id,
      name,
      editor: new Editor(doc),
      saved: clean ? doc.revision : null,
      projectPath,
      view: fitted(),
    }
    this.store.setState(({ tabs }) => ({ tabs: [...tabs, session], active: id }))
    return session
  }
  update(
    id: string,
    patch: Partial<Pick<Session, 'name' | 'saved' | 'projectPath' | 'view' | 'sourcePath'>>,
  ) {
    this.store.setState(({ tabs }) => ({
      tabs: tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }))
  }
  activate(id: string) {
    if (this.active.editor.painting || !this.find(id)) return
    this.store.setState({ active: id })
  }
  restoreOrder() {
    try {
      const ids: string[] = JSON.parse(localStorage.getItem('atelier:tab-order') ?? '[]')
      const rank = (t: Session) => {
        const i = ids.indexOf(t.id)
        return i < 0 ? ids.length : i
      }
      this.store.setState((s) => ({ tabs: [...s.tabs].sort((a, b) => rank(a) - rank(b)) }))
    } catch {
      /* Older workspace profiles have no tab order. */
    }
  }
  move(from: string, to: string) {
    const tabs = [...this.store.getState().tabs],
      i = tabs.findIndex((t) => t.id === from),
      j = tabs.findIndex((t) => t.id === to)
    if (i < 0 || j < 0 || i === j) return
    tabs.splice(j, 0, tabs.splice(i, 1)[0])
    localStorage.setItem('atelier:tab-order', JSON.stringify(tabs.map((t) => t.id)))
    this.store.setState({ tabs })
  }
  close(id: string) {
    const state = this.store.getState(),
      index = state.tabs.findIndex((t) => t.id === id)
    if (index < 0) return
    state.tabs[index].editor.history.dispose()
    const tabs = state.tabs.filter((t) => t.id !== id)
    if (!tabs.length) {
      const doc = newDrawing(),
        fresh: Session = {
          id: crypto.randomUUID(),
          editor: new Editor(doc),
          name: 'Untitled',
          saved: doc.revision,
          view: fitted(),
        }
      this.store.setState({ tabs: [fresh], active: fresh.id })
    } else
      this.store.setState({
        tabs,
        active: state.active === id ? tabs[Math.min(index, tabs.length - 1)].id : state.active,
      })
  }
}
