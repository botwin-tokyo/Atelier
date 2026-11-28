import { useSettings } from '../core/preferences/settings'
import { BrushLibrary, type BrushImportActions } from './BrushLibrary'
import type { Preset } from '../engine/brushes/presets'
import { DockPanel } from './primitives/DockPanel'
import { Fragment, type ReactNode } from 'react'
import { LayerPanel } from './LayerPanel'
import { ColorPanel } from './ColorPanel'

import type { Drawing } from '../engine/document'
import type { Editor } from '../engine/editor'

export function Dock({
  doc,
  editor,
  preset,
  selectBrush,
  add,
  libraryError,
  presets,
  modified,
  save,
  navigator,
}: BrushImportActions & {
  doc: Drawing
  editor: Editor
  preset: string
  presets: Preset[]
  modified: boolean
  save: (name: string) => void
  navigator: ReactNode
}) {
  const settings = useSettings()
  const sections: Record<string, ReactNode> = {
    Color: (
      <DockPanel title="Color" ja="カラー">
        <ColorPanel />
      </DockPanel>
    ),
    'Brush presets': (
      <DockPanel title="Brush presets" ja="ブラシプリセット">
        <BrushLibrary
          presets={presets}
          selected={preset}
          modified={modified}
          selectBrush={selectBrush}
          add={add}
          libraryError={libraryError}
          save={save}
        />
      </DockPanel>
    ),
    Layers: (
      <DockPanel title="Layers" ja="レイヤー" className="layers">
        <LayerPanel key={editor.getSnapshot().layers[0]?.id} doc={doc} editor={editor} />
      </DockPanel>
    ),
    Navigator: (
      <DockPanel title="Navigator" ja="ナビゲーター">
        {navigator}
      </DockPanel>
    ),
  }
  return (
    <aside className="dock">
      {settings.order
        .filter((p) => settings.visible.includes(p))
        .map((p) => (
          <Fragment key={p}>{sections[p]}</Fragment>
        ))}
    </aside>
  )
}
