import { invoke, isTauri } from '@tauri-apps/api/core'
import { flushSync } from 'react-dom'
import { penActions } from '../input/penButtons'
import { CanvasOnlyControls } from './chrome/CanvasOnlyControls'
import { StudioDiagnostics } from './chrome/StudioDiagnostics'
import { Preferences } from './Preferences'
import { useSettings, configure, stored } from '../core/preferences/settings'
import { label, t } from '../i18n/locale'
import { workspaceCommands } from './chrome/workspaceCommands'
import { useCommandDialogs } from './chrome/useCommandDialogs'
import { NewDocument, ExportDialog } from './FileDialogs'
import { RecoveryChip } from './RecoveryChip'
import { SizeDialog } from './SizeDialog'
import { Navigator, QuickModes, ZoomField } from './chrome/ViewControls'
import { ToolOptions } from './tools/ToolOptions'
import { modify, type Modify } from '../engine/selection/mask'
import { select } from '../engine/selection/commands'
import { SelectionOptions, selectionTools } from './tools/selection'
import { Toolbox, toolInfo } from './tools/Toolbox'
import { useColors, swap, reset } from '../engine/color/store'
import { toHex } from '../engine/color/model'
import { fitted, nextZoom } from '../engine/render/view'
import { studioCommands } from './chrome/studioCommands'
import { keyChord } from '../core/commands/registry'
import { MenuBar } from './chrome/MenuBar'
import { WorkspaceSplit } from './chrome/WorkspaceSplit'
import { NumberStepper } from './primitives/NumberStepper'
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Save, Plus, Minus, Undo2, Redo2, ChevronDown } from 'lucide-react'
import { Workspace } from '../core/documents/workspace'
import { useStore } from 'zustand'
import { DocumentTabs } from './chrome/DocumentTabs'
import type { Brush, Tool } from '../engine/brush'
import { WindowControls } from './chrome/WindowControls'
import { Viewport } from './Viewport'
import { Dock } from './Dock'
import type { Preset } from '../engine/brushes/presets'
import { useBrushLibrary } from './BrushLibrary'
import { PenPad } from './PenPad'
import { useFiles } from './useFiles'

const workspace = new Workspace()
export function App() {
  const [canvasOnly, setCanvasOnly] = useState(false)
  const prefs = useSettings(),
    [preferences, showPrefs] = useState(false)
  const { tabs, active } = useStore(workspace.store)
  const session = workspace.active,
    editor = session.editor
  const doc = useSyncExternalStore(editor.subscribe, editor.getSnapshot)
  const { presets, save: savePreset, add, libraryError } = useBrushLibrary()
  const ink = presets.find((p) => p.name === 'Ink') ?? presets[0]
  const [settings, setBrush] = useState<Brush>({
    ...ink,
    mousePressure: localStorage.getItem('atelier:mouse-pressure') === 'half' ? 0.5 : 1,
    color: '#222222',

    tool: 'brush',
    ...stored<Partial<Brush>>('atelier:last-brush', {}),
  })
  const fg = useColors((s) => s.fg)
  const brush = { ...settings, mousePressure: prefs.mousePressure, color: toHex(fg) }
  const [preset, setPreset] = useState(localStorage.getItem('atelier:last-preset') ?? ink.name)
  const currentPreset = presets.find((p) => p.name === preset) ?? ink
  const modified =
    brush.size !== currentPreset.size ||
    brush.flow !== currentPreset.flow ||
    brush.opacity !== currentPreset.opacity ||
    brush.pressure !== currentPreset.pressure ||
    (brush.stabilizer ?? 0) !== (currentPreset.stabilizer ?? 0) ||
    (brush.stabilizerMode ?? 'average') !== (currentPreset.stabilizerMode ?? 'average')
  const sizeStep = brush.size < 20 ? 1 : brush.size < 50 ? 2 : brush.size < 200 ? 5 : 10
  const [sizeDialog, setSizeDialog] = useState<'canvas' | 'image' | null>(null)
  const [frame, reportFrame] = useState({
    width: 1,
    height: 1,
    documentWidth: doc.width,
    documentHeight: doc.height,
  })
  const [scale, reportScale] = useState(1)
  const view = session.view
  const dockWidth = prefs.dockWidth
  const previousTab = useRef(active)
  const perTab = useRef(new Map<string, { brush: Brush; preset: string }>())
  useEffect(() => {
    if (previousTab.current !== active && !prefs.globalTools) {
      perTab.current.set(previousTab.current, { brush: settings, preset })
      const saved = perTab.current.get(active)
      if (saved) {
        setBrush(saved.brush)
        setPreset(saved.preset)
      }
    }
    previousTab.current = active
    localStorage.setItem('atelier:last-brush', JSON.stringify(settings))
    localStorage.setItem('atelier:last-preset', preset)
  }, [active, prefs.globalTools, settings, preset])
  useEffect(() => {
    for (const tab of tabs) {
      tab.editor.history.limit = prefs.historySteps
      tab.editor.history.budget = prefs.historyMB * 1024 ** 2
    }
  }, [tabs, prefs.historySteps, prefs.historyMB])
  useEffect(() => {
    document.documentElement.lang = prefs.language === 'ja' ? 'ja' : 'en'
    document.documentElement.dataset.language = prefs.language
    document.documentElement.dataset.motion = prefs.reducedMotion ? 'reduced' : 'system'
  }, [prefs.language, prefs.reducedMotion])
  const [refinement, setRefinement] = useState<Modify | null>(null)
  const [about, setAbout] = useState(false)
  const [pad, setPad] = useState(false),
    [notice, setNotice] = useState('')
  useEffect(() => {
    if (isTauri())
      void invoke<boolean>('calibration_requested')
        .then((requested) => {
          if (requested) setPad(true)
        })
        .catch(() => {})
  }, [])

  const toast = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const message = (s: string) => {
    clearTimeout(toast.current)
    setNotice(t(s))
    toast.current = setTimeout(() => setNotice(''), 5500)
  }
  const files = useFiles(workspace, message)
  function update(b: Partial<Brush>) {
    setBrush((v) => ({ ...v, ...b }))
  }
  function choose(p: Preset) {
    setPreset(p.name)
    update({
      ...p,
      stamp: p.stamp,
      tool: 'brush',
      stabilizer: p.stabilizer ?? 0,
      stabilizerMode: p.stabilizerMode ?? 'average',
    })
  }
  const fit = () => workspace.update(active, { view: fitted() })
  const setZoom = (zoom: number) =>
    workspace.update(active, {
      view: {
        ...view,
        zoom,
        panX: (view.panX * zoom) / (view.zoom ?? scale),
        panY: (view.panY * zoom) / (view.zoom ?? scale),
      },
    })
  const magnify = (factor: number) => setZoom(nextZoom(scale, factor > 1))
  const rotate = (angle: number) => workspace.update(active, { view: { ...view, rotation: angle } })
  const drawingTool = useRef<Tool>('brush')
  function pickTool(tool: Tool) {
    if (tool === brush.tool) return
    if (
      tool === 'eraser' &&
      ['brush', 'rectangle', 'ellipse', 'fill', 'gradient'].includes(brush.tool)
    )
      drawingTool.current = brush.tool
    const { color: inkColor, tool: oldTool, ...opts } = brush
    localStorage.setItem('atelier:tool:' + oldTool, JSON.stringify(opts))
    let saved: Partial<Brush> = {}
    try {
      saved = JSON.parse(localStorage.getItem('atelier:tool:' + tool) ?? '{}')
    } catch {
      /* Defaults handle older profiles. */
    }
    setBrush({
      ...ink,
      mousePressure: brush.mousePressure,
      pressure: ink.pressure,
      ...saved,
      tool,
      color: inkColor,
    })
  }
  const dialogs = useCommandDialogs(editor, session.name)
  const buttonAction = useRef<(index: 1 | 2) => void>(() => {})
  buttonAction.current = (index) => {
    const action = index === 1 ? prefs.penButton1 : prefs.penButton2
    if (action === 'none' || action === 'straight') return
    let feedback = t(penActions[action])
    if (action === 'undo' || action === 'redo') {
      const available = action === 'undo' ? editor.canUndo : editor.canRedo
      if (available) void (action === 'undo' ? editor.undo() : editor.redo())
      else feedback = action === 'undo' ? t('Nothing to undo') : t('Nothing to redo')
    } else {
      const tool =
        action === 'toggleEraser'
          ? brush.tool === 'eraser'
            ? drawingTool.current
            : 'eraser'
          : action
      flushSync(() => pickTool(tool))
      feedback = t(toolInfo(tool)?.name ?? tool)
    }
    message((index === 1 ? t('Pen button 1') : t('Pen button 2')) + ' · ' + feedback)
  }
  useEffect(() => {
    const handler = (e: Event) => {
      const index = (e as CustomEvent).detail
      if (index === 1 || index === 2) buttonAction.current(index)
    }
    window.addEventListener('atelier:pen-button', handler)
    return () => window.removeEventListener('atelier:pen-button', handler)
  }, [])
  const { registry, menus } = studioCommands({
    files,
    bindings: dialogs.bindings,
    extended: {
      ...dialogs,
      extra: (r) =>
        workspaceCommands(
          r,
          workspace,
          () => showPrefs(true),
          () => dialogs.dialog('history'),
          dialogs.prompt,
          () => setCanvasOnly((active) => !active),
        ),
      notify: message,
      brush,
      pickTool,
      zoomTo: setZoom,
      layerProperties: () => window.dispatchEvent(new Event('atelier:layer-properties')),
      defineBrush: (name, stamp) => {
        const selected = { ...brush, stamp }
        void savePreset(name, selected, currentPreset)
          .then(() => {
            setPreset(name)
            update({ ...selected, tool: 'brush' })
          })
          .catch((e) => message(String(e)))
      },
    },
    resize: setSizeDialog,
    transform: () => pickTool('transform'),
    modifySelection: setRefinement,
    editor,
    fit,
    zoom: magnify,
    actual: () => setZoom(1),
    fill: () => {
      const rect = document.querySelector('.viewport')!.getBoundingClientRect()
      workspace.update(active, {
        view: { ...fitted(), zoom: Math.max(rect.width / doc.width, rect.height / doc.height) },
      })
    },
    rotate: (delta) => rotate(delta === 0 ? 0 : view.rotation + delta),
    flip: () => workspace.update(active, { view: { ...view, flip: !view.flip } }),
    pen: () => setPad(true),
    about: () => setAbout(true),
    notify: message,
  })
  const prefix = useRef({ key: '', until: 0 })
  const handleKey = useRef<(e: KeyboardEvent) => void>(() => {})
  handleKey.current = (e) => {
    if (e.defaultPrevented) return
    if (preferences) {
      if (e.key === 'Escape') showPrefs(false)
      return
    }
    if (
      e.key === 'Tab' &&
      e.target instanceof HTMLElement &&
      e.target.closest('button,input,select,textarea,[role=menuitem]')
    )
      return
    if (dialogs.active) {
      if (e.key === 'Escape' && !(e.target instanceof HTMLElement && e.target.closest('.keymap')))
        dialogs.close()
      return
    }
    if (files.dialog || files.report.length || sizeDialog || refinement || about) {
      if (e.key === 'Escape') {
        files.setDialog(null)
        files.clearReport()
        setSizeDialog(null)
        setRefinement(null)
        setAbout(false)
      }
      return
    }
    if (e.key === 'Escape') {
      setAbout(false)
      if (pad) setPad(false)
      else if (canvasOnly) {
        e.preventDefault()
        registry.execute('window.full')
      }
      return
    }
    if (
      files.busy ||
      pad ||
      (e.key !== 'F11' &&
        e.target instanceof HTMLElement &&
        e.target.matches('input,select,textarea,[contenteditable=true]'))
    )
      return
    const k = e.key.toLowerCase()
    const cmds: Record<string, () => void> = {
      x: swap,
      d: reset,
      '[': () => update({ size: Math.max(1, brush.size - sizeStep) }),
      ']': () => update({ size: Math.min(2000, brush.size + sizeStep) }),
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && /^Digit[0-9]$/.test(e.code)) {
      e.preventDefault()
      update({ [e.shiftKey ? 'flow' : 'opacity']: (Number(e.code.slice(-1)) || 10) / 10 })
      return
    }
    const chord = keyChord(e),
      now = performance.now()
    if (
      prefix.current.key &&
      prefix.current.until > now &&
      registry.dispatch(prefix.current.key + ' ' + chord)
    ) {
      prefix.current.key = ''
      e.preventDefault()
      return
    }
    prefix.current.key = ''
    if (registry.list().some((c) => c.shortcut?.startsWith(chord + ' '))) {
      prefix.current = { key: chord, until: now + 1000 }
      e.preventDefault()
      return
    }
    if (registry.dispatch(chord)) {
      e.preventDefault()
      return
    }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && cmds[k]) {
      e.preventDefault()
      cmds[k]()
    }
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => handleKey.current(e)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])
  return (
    <>
      <div
        className={
          'studio ' +
          (canvasOnly ? 'canvas-only ' : '') +
          (prefs.focus ? 'focus-mode ' : '') +
          (prefs.dockHidden ? 'dock-hidden ' : '') +
          (prefs.dockLeft ? 'dock-left' : '')
        }
        style={
          {
            '--ui-scale': prefs.scale / 100,
            '--chrome-pasteboard': prefs.pasteboard,
            '--checker-size': prefs.checkerSize * 2 + 'px',
            '--checker-light': prefs.checkerLight,
            '--checker-dark': prefs.checkerDark,
          } as CSSProperties
        }
        inert={
          preferences ||
          dialogs.active ||
          !!sizeDialog ||
          !!refinement ||
          about ||
          files.busy ||
          pad ||
          !!files.dialog ||
          files.report.length > 0
        }
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault()
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault()
            void files.drop(Array.from(e.dataTransfer.files), e.shiftKey)
          }
        }}
      >
        <StudioDiagnostics editor={editor} />
        <span className="sr-only" role="status">
          {t(toolInfo(brush.tool)?.name ?? brush.tool)} ·{' '}
          {doc.layers.find((l) => l.id === doc.active)?.name} · {editor.history.undoLabel}
        </span>
        <header className="mast">
          <h1 className="sr-only">Atelier</h1>
          <button className="brand" onClick={() => setAbout(true)} title={t('About Atelier')}>
            ATELIER <span>/ アトリエ</span>
          </button>
          <MenuBar model={menus} />
          <div className="version" data-tauri-drag-region>
            DRAWING SYSTEM <span> / {__ATELIER_VERSION__}</span>
          </div>
          <WindowControls />
        </header>
        <DocumentTabs
          tabs={tabs}
          active={active}
          workspace={workspace}
          progress={files.progress}
          closeMany={files.closeMany}
          notify={message}
          open={files.open}
          close={files.close}
        />
        <div className="options" role="region" aria-label={t('Tool options')}>
          <button
            className="color-access"
            title={t('Show color selector')}
            aria-label={t('Show color selector')}
            onClick={() => {
              configure({
                focus: false,
                dockHidden: false,
                visible: prefs.visible.includes('Color')
                  ? prefs.visible
                  : ['Color', ...prefs.visible],
                collapsed: prefs.collapsed.filter((p) => p !== 'Color'),
              })
              requestAnimationFrame(() => {
                const panel = document.querySelector<HTMLElement>('[data-panel="Color"]')
                panel?.scrollIntoView({ block: 'nearest' })
                panel?.querySelector('canvas')?.focus({ preventScroll: true })
              })
            }}
          >
            <i style={{ background: brush.color }} />
            {t('Color')}
          </button>
          <span className="tool-name">
            {label(toolInfo(brush.tool)?.name ?? brush.tool, toolInfo(brush.tool)?.ja ?? '')}
          </span>
          {(brush.tool === 'brush' || brush.tool === 'eraser') && (
            <>
              <NumberStepper
                label={t('Brush size')}
                value={brush.size}
                min={1}
                max={2000}
                step={sizeStep}
                unit="px"
                change={(size) => update({ size })}
              />
              <NumberStepper
                label={t('Opacity')}
                value={Math.round((brush.opacity ?? 1) * 100)}
                min={1}
                max={100}
                unit="%"
                change={(v) => update({ opacity: v / 100 })}
              />
              <NumberStepper
                label={t('Flow')}
                value={Math.round((brush.flow ?? 1) * 100)}
                min={1}
                max={100}
                unit="%"
                change={(v) => update({ flow: v / 100 })}
              />
              <label>
                {t('Stabilizer')}{' '}
                <select
                  aria-label={t('Stabilizer mode')}
                  value={brush.stabilizer ? (brush.stabilizerMode ?? 'average') : 'off'}
                  onChange={(e) =>
                    update({
                      stabilizer: e.target.value === 'off' ? 0 : brush.stabilizer || 3,
                      stabilizerMode:
                        e.target.value === 'off'
                          ? 'average'
                          : (e.target.value as Brush['stabilizerMode']),
                    })
                  }
                >
                  <option value="off">{t('Off')}</option>
                  <option value="average">{t('Average')}</option>
                  <option value="pulled">{t('Pulled string')}</option>
                  <option value="catch-up">{t('Catch-up')}</option>
                </select>
              </label>
              {!!brush.stabilizer && (
                <NumberStepper
                  label={t('Level')}
                  min={1}
                  max={10}
                  value={brush.stabilizer}
                  change={(n) => update({ stabilizer: n })}
                />
              )}
              <label>
                <input
                  type="checkbox"
                  checked={brush.pressure}
                  onChange={(e) => update({ pressure: e.target.checked })}
                />{' '}
                {t('Pen pressure')}{' '}
              </label>
              <label>
                {t('Mouse')}{' '}
                <select
                  aria-label={t('Mouse pressure')}
                  value={brush.mousePressure ?? 1}
                  onChange={(e) => {
                    const value = Number(e.target.value)
                    update({ mousePressure: value })
                    configure({ mousePressure: value })
                  }}
                >
                  <option value={1}>100%</option>
                  <option value={0.5}>50%</option>
                </select>
              </label>
            </>
          )}
          {(brush.tool === 'brush' || brush.tool === 'eraser') && (
            <button className="calibrate" onClick={() => setPad(true)}>
              {t('Calibrate pen')}
            </button>
          )}
          {brush.tool === 'eyedropper' && (
            <>
              <label>
                {t('Sample')}{' '}
                <select
                  aria-label={t('Sample size')}
                  value={brush.sampleSize ?? 1}
                  onChange={(e) => update({ sampleSize: Number(e.target.value) })}
                >
                  {[1, 3, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} × {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={brush.sampleAll ?? true}
                  onChange={(e) => update({ sampleAll: e.target.checked })}
                />
                {t('All layers')}{' '}
              </label>
            </>
          )}
          {selectionTools.includes(brush.tool) && (
            <SelectionOptions brush={brush} update={update} />
          )}
          <ToolOptions
            brush={brush}
            update={update}
            fit={fit}
            actual={() => setZoom(1)}
            fill={() => registry.execute('view.fill')}
            rotate={() => rotate(0)}
            flip={() => registry.execute('view.flip')}
          />
          <RecoveryChip
            row={files.recovery.status(session)}
            session={session}
            retry={() => void files.recovery.save(session)}
          />
          <button className="save" onClick={() => registry.execute('file.save')}>
            <Save size={15} /> {t('Save project')}{' '}
          </button>
        </div>
        <div
          role="main"
          className="workspace"
          style={{ '--dock-width': dockWidth + 'px' } as CSSProperties}
        >
          <WorkspaceSplit
            width={dockWidth}
            left={prefs.dockLeft}
            onWidth={(w) => configure({ dockWidth: w })}
          />
          <Toolbox
            tool={brush.tool}
            pick={pickTool}
            fit={fit}
            actual={() => setZoom(1)}
            importLayer={files.importLayer}
          />
          {!pad && (
            <Viewport
              key={active}
              canvasOnly={canvasOnly}
              viewControls={
                <CanvasOnlyControls
                  active={canvasOnly}
                  scale={scale}
                  zoom={setZoom}
                  toggle={() => registry.execute('window.full')}
                />
              }
              editor={editor}
              doc={doc}
              brush={brush}
              view={view}
              setView={(v) => workspace.update(active, { view: v })}
              reportScale={reportScale}
              reportFrame={reportFrame}
              resizeBrush={(size) => update({ size })}
              message={message}
            />
          )}
          <Dock
            doc={doc}
            editor={editor}
            preset={preset}
            selectBrush={choose}
            add={add}
            libraryError={libraryError}
            presets={presets}
            modified={modified}
            save={(name) => {
              void savePreset(name, brush, currentPreset)
                .then(() => setPreset(name))
                .catch((e) => message(String(e)))
            }}
            navigator={
              <Navigator
                editor={editor}
                doc={doc}
                view={view}
                frame={frame}
                change={(v) => workspace.update(active, { view: v })}
                fit={fit}
                zoom={setZoom}
              />
            }
          />
        </div>
        <footer className="studio-footer">
          <button title={t('Zoom out')} onClick={() => magnify(0.8)}>
            <Minus />
          </button>
          <ZoomField scale={scale} change={setZoom} />
          <button title={t('Zoom in')} onClick={() => magnify(1.25)}>
            <Plus />
          </button>
          <button
            className="dimensions"
            title={t('Canvas size')}
            onClick={() => setSizeDialog('canvas')}
          >
            {doc.width} × {doc.height} {t('px')}{' '}
          </button>
          <label className="angle-field">
            {t('Rotate')}{' '}
            <input
              aria-label={t('View rotation')}
              type="number"
              step=".1"
              min="-180"
              max="180"
              value={Number(view.rotation.toFixed(1))}
              onChange={(e) => rotate(Math.max(-180, Math.min(180, Number(e.target.value))))}
            />
            °
          </label>
          <button title={t('Reset view angle')} onClick={() => rotate(0)}>
            ↺
          </button>
          <button
            title={editor.history.undoLabel ? 'Undo ' + editor.history.undoLabel : undefined}
            disabled={!editor.canUndo}
            onClick={() => registry.execute('edit.undo')}
          >
            <Undo2 /> {t('Undo')}{' '}
          </button>
          <button
            title={editor.history.redoLabel ? 'Redo ' + editor.history.redoLabel : undefined}
            disabled={!editor.canRedo}
            onClick={() => registry.execute('edit.redo')}
          >
            <Redo2 /> {t('Redo')}{' '}
          </button>
          <QuickModes tool={brush.tool} pick={pickTool} />
          <button className="export" onClick={() => registry.execute('file.png')}>
            {t('Export PNG')} <ChevronDown size={14} />
          </button>
        </footer>
      </div>
      {preferences && (
        <Preferences
          close={() => showPrefs(false)}
          shortcuts={() => {
            showPrefs(false)
            dialogs.dialog('shortcuts')
          }}
        />
      )}
      {dialogs.render(registry)}
      {files.dialog === 'new' && (
        <NewDocument done={files.newDocument} close={() => files.setDialog(null)} />
      )}
      {files.dialog === 'export' && (
        <ExportDialog
          initial={files.lastExport}
          doc={doc}
          done={files.exportAs}
          close={() => files.setDialog(null)}
        />
      )}
      {files.report.length > 0 && (
        <div className="scrim">
          <section className="dialog" role="dialog" aria-label={t('PSD import report')}>
            <h2>{t('PSD import report')}</h2>
            <ul>
              {files.report.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
            <button autoFocus onClick={files.clearReport}>
              {t('Done')}{' '}
            </button>
          </section>
        </div>
      )}
      {sizeDialog && (
        <SizeDialog editor={editor} initial={sizeDialog} close={() => setSizeDialog(null)} />
      )}
      {refinement && (
        <div className="scrim">
          <form
            className="dialog"
            role="dialog"
            onSubmit={(e) => {
              e.preventDefault()
              const n = Number(new FormData(e.currentTarget).get('radius'))
              select(editor, modify(doc, doc.selection, refinement, n), 'new', 'Modify selection')
              setRefinement(null)
            }}
          >
            <h2>
              {refinement} {t('selection')}
            </h2>
            <label>
              {t('Radius (px)')}{' '}
              <input
                autoFocus
                name="radius"
                type="number"
                min="1"
                max="256"
                defaultValue={2}
                required
              />
            </label>
            <button type="button" onClick={() => setRefinement(null)}>
              {t('Cancel')}{' '}
            </button>
            <button>{t('Apply')}</button>
          </form>
        </div>
      )}
      {about && (
        <div className="scrim">
          <section
            role="dialog"
            aria-modal="true"
            aria-label={t('About Atelier')}
            className="dialog"
          >
            <h2>{t('ATELIER / アトリエ')}</h2>
            <p>
              {t('Drawing System ·')} {__ATELIER_VERSION__}
            </p>
            <button autoFocus onClick={() => setAbout(false)}>
              {t('Close')}{' '}
            </button>
          </section>
        </div>
      )}
      {pad && (
        <div className="pad-dialog" role="dialog" aria-label={t('Pen pressure test')}>
          <button onClick={() => setPad(false)}>{t('Return to sketch')}</button>
          <PenPad />
        </div>
      )}
      {files.question && (
        <div className="scrim">
          <section role="dialog" aria-modal="true" className="dialog">
            <h2>
              {files.question === 'recover'
                ? t('Recover your sketch?')
                : 'Save changes to ' + files.subject + '?'}
            </h2>
            <p>
              {files.question === 'recover'
                ? t('A local recovery copy is available.')
                : t('Save an editable project to keep your layers and drawing.')}
            </p>
            <div>
              {files.question === 'unsaved' && (
                <button autoFocus onClick={() => files.answer('cancel')}>
                  {t('Cancel')}{' '}
                </button>
              )}
              <button onClick={() => files.answer('discard')}>{t('Discard')}</button>
              <button className="primary" onClick={() => files.answer('save')}>
                {t(files.question === 'recover' ? 'Recover' : 'Save project')}
              </button>
            </div>
          </section>
        </div>
      )}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </>
  )
}
