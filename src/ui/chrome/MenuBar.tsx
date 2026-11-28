import { t } from '../../i18n/locale'
import { useState } from 'react'
import * as Menu from '@radix-ui/react-menubar'
export type MenuAction = [label: string, run: () => void, shortcut?: string, enabled?: boolean]
export function MenuBar({ model }: { model: Record<string, MenuAction[]> }) {
  const [open, setOpen] = useState('')
  const order = ['File', 'Edit', 'Image', 'Layer', 'Select', 'Filter', 'View', 'Window', 'Help']
  const roots = [...new Set(Object.keys(model).map((k) => k.split('/')[0]))].sort(
    (a, b) => order.indexOf(a) - order.indexOf(b),
  )
  const actions = (items: MenuAction[]) =>
    (items ?? []).map(([name, run, key, enabled], i) => (
      <Menu.Item key={name + i} className="menu-item" disabled={enabled === false} onSelect={run}>
        {t(name)}
        <kbd>{key}</kbd>
      </Menu.Item>
    ))
  return (
    <Menu.Root
      value={open}
      onValueChange={setOpen}
      className="app-menu"
      aria-label={t('Application menu')}
    >
      {roots.map((root) => (
        <Menu.Menu key={root} value={root}>
          <Menu.Trigger
            className="menu-trigger"
            onClick={(event) => {
              // Pressure-only nib taps activate controls with a click after the nib lifts.
              if (event.button === 0 && !event.ctrlKey) setOpen(root)
            }}
          >
            {t(root)}
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content className="dropdown" align="start" sideOffset={0}>
              {actions(model[root])}
              {Object.keys(model)
                .filter((k) => k.startsWith(root + '/'))
                .map((path) => (
                  <Menu.Sub key={path}>
                    <Menu.SubTrigger className="menu-item">
                      {t(path.slice(root.length + 1))} ▸
                    </Menu.SubTrigger>
                    <Menu.Portal>
                      <Menu.SubContent className="dropdown">{actions(model[path])}</Menu.SubContent>
                    </Menu.Portal>
                  </Menu.Sub>
                ))}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Menu>
      ))}
    </Menu.Root>
  )
}
