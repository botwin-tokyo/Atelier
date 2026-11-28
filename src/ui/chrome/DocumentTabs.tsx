import { t } from '../../i18n/locale'
import { isTauri, invoke } from '@tauri-apps/api/core'
import { useState } from 'react'
import { File, FolderOpen, X } from 'lucide-react'
import { isDirty, type Session, type Workspace } from '../../core/documents/workspace'
export function DocumentTabs({
  tabs,
  active,
  workspace,
  progress,
  closeMany,
  notify,
  open,
  close,
}: {
  tabs: Session[]
  active: string
  workspace: Workspace
  progress: string
  closeMany: (keep?: string) => void
  notify: (s: string) => void
  open: () => void
  close: (id: string) => void
}) {
  const [menu, show] = useState<Session | null>(null)
  const path = menu?.projectPath ?? menu?.sourcePath
  return (
    <div className="tabbar" role="navigation" aria-label={t('Documents')}>
      <div role="tablist" aria-label={t('Documents')} className="tabs">
        {tabs.map((tab) => (
          <div
            role="presentation"
            className={'document-tab ' + (tab.id === active ? 'current' : '')}
            key={tab.id}
            onContextMenu={(e) => {
              e.preventDefault()
              show(tab)
            }}
            draggable
            onDragStart={(e) => e.dataTransfer.setData('application/atelier-tab', tab.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              workspace.move(e.dataTransfer.getData('application/atelier-tab'), tab.id)
            }}
            onAuxClick={(e) => {
              if (e.button === 1) close(tab.id)
            }}
          >
            <button
              role="tab"
              onKeyDown={(e) => {
                if (e.key === 'Delete') {
                  e.preventDefault()
                  close(tab.id)
                }
              }}
              aria-selected={active === tab.id}
              onClick={() => workspace.activate(tab.id)}
              className={tab.id === active ? 'doc-tab' : 'inactive-tab'}
            >
              <File size={14} />
              {tab.name}
              {tab.id === active && progress && <progress aria-label={progress} title={progress} />}
              {isDirty(tab) && <span aria-label={t('Unsaved changes')}>●</span>}
            </button>
            <button
              aria-hidden="true"
              tabIndex={-1}
              className="close-tab"
              title={'Close ' + tab.name}
              onClick={() => close(tab.id)}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
      {menu && (
        <div
          className="tab-menu"
          role="menu"
          onKeyDown={(e) => {
            if (e.key === 'Escape') show(null)
          }}
        >
          <button
            role="menuitem"
            onClick={() => {
              close(menu.id)
              show(null)
            }}
          >
            {t('Close')}{' '}
          </button>
          <button
            role="menuitem"
            onClick={() => {
              closeMany(menu.id)
              show(null)
            }}
          >
            {t('Close others')}{' '}
          </button>
          <button
            role="menuitem"
            onClick={() => {
              closeMany()
              show(null)
            }}
          >
            {t('Close all')}{' '}
          </button>
          <button
            role="menuitem"
            disabled={!path}
            onClick={() => {
              if (path) void navigator.clipboard.writeText(path).catch((e) => notify(String(e)))
              show(null)
            }}
          >
            {t('Copy path')}{' '}
          </button>
          <button
            role="menuitem"
            disabled={!isTauri() || !path}
            onClick={() => {
              void invoke('reveal_document', { path }).catch((e) => notify(String(e)))
              show(null)
            }}
          >
            {t('Reveal in folder')}{' '}
          </button>
          <button onClick={() => show(null)}>{t('Cancel')}</button>
        </div>
      )}
      <button title={t('Open image or project')} onClick={open}>
        <FolderOpen size={16} />
      </button>
    </div>
  )
}
