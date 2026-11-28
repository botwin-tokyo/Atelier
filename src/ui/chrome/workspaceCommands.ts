import {
  configure,
  defaultLayout,
  panels,
  saveWorkspace,
  togglePanel,
  useSettings,
  workspaces,
  type Language,
} from '../../core/preferences/settings'
import type { Registry } from '../../core/commands/registry'
import type { Workspace } from '../../core/documents/workspace'
export function workspaceCommands(
  r: Registry,
  workspace: Workspace,
  preferences: () => void,
  history: () => void,
  prompt: (label: string, value: string) => Promise<string | null>,
  toggleCanvasOnly: () => void,
) {
  const s = useSettings.getState(),
    add = r.register.bind(r)
  add('edit.preferences', 'Preferences…', preferences, 'Edit', 'Mod+,')
  for (const p of panels)
    add(
      'window.panel.' + p,
      (s.visible.includes(p) ? '✓ ' : '') + p,
      () => togglePanel(p),
      'Window',
    )
  add('window.history', 'History…', history, 'Window')
  add('window.focus', 'Toggle panels', () => configure({ focus: !s.focus }), 'Window', 'tab')
  add(
    'window.dock',
    'Toggle dock',
    () => configure({ dockHidden: !s.dockHidden }),
    'Window',
    'Shift+tab',
  )
  add('window.default', 'Default workspace', () => defaultLayout(), 'Window/Workspace')
  add('window.minimal', 'Minimal workspace', () => defaultLayout(true), 'Window/Workspace')
  add(
    'window.save',
    'Save workspace…',
    async () => {
      const name = await prompt('Workspace name', 'My workspace')
      if (name?.trim()) saveWorkspace(name.trim())
    },
    'Window/Workspace',
  )
  add('window.reset', 'Reset workspace', () => defaultLayout(), 'Window/Workspace')
  for (const [name, layout] of Object.entries(workspaces()))
    add('window.workspace.' + name, name, () => configure(layout), 'Window/Workspace')
  for (const [id, label] of [
    ['bilingual', 'English / 日本語'],
    ['en', 'English'],
    ['ja', '日本語'],
  ] as const)
    add(
      'window.lang.' + id,
      (s.language === id ? '✓ ' : '') + label,
      () => configure({ language: id as Language }),
      'Window/Language',
    )
  add('window.full', 'Canvas only', toggleCanvasOnly, 'Window', 'f11')
  for (const tab of workspace.store.getState().tabs)
    add('window.tab.' + tab.id, tab.name, () => workspace.activate(tab.id), 'Window/Documents')
}
