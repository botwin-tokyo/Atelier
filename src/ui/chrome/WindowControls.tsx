import { t } from '../../i18n/locale'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Minus, Square, X } from 'lucide-react'

export function WindowControls() {
  if (!isTauri()) return null
  const win = getCurrentWindow()
  return (
    <div className="window-controls">
      <button title={t('Minimize window')} onClick={() => void win.minimize()}>
        <Minus />
      </button>
      <button title={t('Maximize or restore window')} onClick={() => void win.toggleMaximize()}>
        <Square />
      </button>
      <button title={t('Close window')} onClick={() => void win.close()}>
        <X />
      </button>
    </div>
  )
}
