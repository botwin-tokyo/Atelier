import { t } from '../../i18n/locale'
import { useState } from 'react'
import { DockPanel } from './DockPanel'
import { NumberStepper } from './NumberStepper'
import { MenuBar } from '../chrome/MenuBar'
import { ColorPanel } from '../ColorPanel'

export function Playground() {
  const [size, setSize] = useState(24)
  return (
    <main style={{ maxWidth: 520, padding: 24 }}>
      <h1>{t('Studio controls')}</h1>
      <MenuBar model={{ Brush: [['Reset size', () => setSize(24)]] }} />
      <NumberStepper
        label={t('Brush size')}
        value={size}
        min={1}
        max={2000}
        unit="px"
        change={setSize}
      />
      <div className="dock">
        <DockPanel title="Color" ja="カラー">
          <ColorPanel />
        </DockPanel>
      </div>
    </main>
  )
}
