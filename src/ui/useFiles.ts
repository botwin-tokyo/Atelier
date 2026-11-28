import { useEffect, useRef, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { isDirty, type Session, type Workspace } from '../core/documents/workspace'
import { newDrawing, type Drawing } from '../engine/document'
import {
  pickFile,
  output,
  type Picked,
  reopenPath,
  rememberFile,
  recentFiles,
} from '../io/platform'
import { decodeImage, pack, unpack } from '../io/project'
import { snapshots } from '../io/recovery'
import { useRecovery } from './RecoveryChip'
import { defaultExport, exportDocument, type ExportSettings } from '../io/export'

type Choice = 'save' | 'discard' | 'cancel'
export function useFiles(workspace: Workspace, notify: (message: string) => void) {
  const [busy, setBusy] = useState(true)
  const [question, setQuestion] = useState<'unsaved' | 'recover' | null>(null)
  const [subject, setSubject] = useState('')
  const answer = useRef<(c: Choice) => void>(() => {})
  const gate = useRef(false),
    ready = useRef(false)
  const recovery = useRecovery(workspace, ready)
  const [dialog, setDialog] = useState<'new' | 'export' | null>(null),
    [report, setReport] = useState<string[]>([]),
    [progress, setProgress] = useState('')
  const lastExport = useRef<ExportSettings>(defaultExport)
  useEffect(() => {
    try {
      lastExport.current = {
        ...defaultExport,
        ...JSON.parse(localStorage.getItem('atelier:export') ?? '{}'),
      }
    } catch {
      /* Factory settings */
    }
  }, [])
  const run = async (fn: () => Promise<void>) => {
    if (gate.current || workspace.active.editor.painting) return
    gate.current = true
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e))
    } finally {
      gate.current = false
      setBusy(false)
      setProgress('')
    }
  }
  const ask = (kind: 'unsaved' | 'recover', name: string) =>
    new Promise<Choice>((resolve) => {
      setSubject(name)
      answer.current = (choice) => {
        setQuestion(null)
        resolve(choice)
      }
      setQuestion(kind)
    })
  const clear = recovery.clear
  const basename = (name: string) => name.replace(/\.(atelier|psd|webp|png|jpe?g)$/i, '')
  async function save(session: Session, as = false) {
    const doc = session.editor.getSnapshot(),
      blob = await pack(doc)
    const path = await output(
      blob,
      basename(session.name) + '.atelier',
      'atelier',
      as ? undefined : session.projectPath,
    )
    if (!path) return false
    session.editor.history.savePoint()
    workspace.update(session.id, {
      projectPath: isTauri() || path.startsWith('handle:') ? path : undefined,
      name: path.split(/[\\/]/).pop()!,
      saved: doc.revision,
    })
    await rememberFile({
      name: path.split(/[\\/]/).pop()!,
      file: blob,
      path: isTauri() || path.startsWith('handle:') ? path : undefined,
    })
    await clear(session.id)
    notify('Project saved.')
    return true
  }
  async function mayClose(session: Session) {
    if (!isDirty(session)) return true
    workspace.activate(session.id)
    const choice = await ask('unsaved', session.name)
    return choice === 'discard' || (choice === 'save' && (await save(session)))
  }
  async function close(id = workspace.active.id) {
    const session = workspace.find(id)
    if (!session || !(await mayClose(session))) return false
    await clear(id)
    workspace.close(id)
    return true
  }
  async function openFile(asLayer = false, picked?: Picked) {
    const file = picked ?? (await pickFile(asLayer))
    if (!file) return
    const project = /\.atelier$/i.test(file.name)
    if (asLayer && project) throw new Error('Choose a PNG or JPEG to import.')
    const existing =
      project && file.path
        ? workspace.store.getState().tabs.find((t) => t.projectPath === file.path)
        : undefined
    if (existing) {
      workspace.activate(existing.id)
      return
    }
    const psd = /\.psd$/i.test(file.name)
    if (asLayer && psd) throw Error('Open the PSD as a document to preserve its layers.')
    setProgress(psd ? 'Reading PSD…' : 'Opening…')
    const decoded = psd ? await (await import('../io/psd')).openPsd(file.file) : undefined
    const img = project || psd ? undefined : await decodeImage(file.file)
    if (asLayer && img) {
      workspace.active.editor.add(img, [img.width, img.height], file.name)
      return
    }
    const doc =
      decoded?.doc ??
      (img ? newDrawing(img.naturalWidth, img.naturalHeight, img) : await unpack(file.file))
    const old = workspace.active
    const opened = workspace.open(doc, file.name, project, project ? file.path : undefined)
    workspace.update(opened.id, { sourcePath: file.path ?? 'local:' + file.name })
    await rememberFile(file)
    if (decoded?.warnings.length) setReport(decoded.warnings)
    if (old.name === 'Untitled' && !isDirty(old) && !old.projectPath && !old.editor.canUndo)
      workspace.close(old.id)
  }
  async function recover() {
    for (const { key, value } of await snapshots()) {
      if ((await ask('recover', value.name)) === 'save') {
        // Keep the existing snapshot until the recovered project is explicitly saved or discarded.
        const first = workspace.active
        workspace.open(await unpack(value.blob), value.name, false, undefined, key)
        if (first.name === 'Untitled' && !isDirty(first) && !first.editor.canUndo)
          workspace.close(first.id)
      } else await clear(key)
    }
    workspace.restoreOrder()
  }
  useEffect(() => {
    void run(async () => {
      try {
        await recover()
      } finally {
        ready.current = true
      }
    })
  }, [])
  const closeWindow = useRef(async () => {})
  closeWindow.current = () =>
    run(async () => {
      const tabs = workspace.store.getState().tabs
      for (const session of tabs) if (!(await mayClose(session))) return
      for (const session of tabs) await clear(session.id)
      await getCurrentWindow().destroy()
    })
  useEffect(() => {
    if (isTauri()) {
      const unlisten = getCurrentWindow().onCloseRequested((e) => {
        e.preventDefault()
        void closeWindow.current()
      })
      return () => {
        void unlisten.then((fn) => fn())
      }
    }
    const unload = (e: BeforeUnloadEvent) => {
      if (workspace.store.getState().tabs.some(isDirty)) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', unload)
    return () => window.removeEventListener('beforeunload', unload)
  }, [workspace])
  const session = workspace.active
  async function exportAs(settings: ExportSettings, remember = true) {
    setProgress('Exporting ' + settings.format.toUpperCase() + '…')
    const blob = await exportDocument(session.editor.getSnapshot(), settings)
    if (await output(blob, basename(session.name) + '.' + settings.format, settings.format)) {
      if (remember) {
        lastExport.current = settings
        localStorage.setItem('atelier:export', JSON.stringify(settings))
      }
      notify(settings.format.toUpperCase() + ' exported.')
    }
  }
  async function closeMany(keep?: string) {
    for (const tab of [...workspace.store.getState().tabs])
      if (tab.id !== keep && !(await close(tab.id))) break
  }
  return {
    hasUnsaved: () => workspace.store.getState().tabs.some(isDirty),
    dialog,
    setDialog,
    report,
    clearReport: () => setReport([]),
    progress,
    recovery,
    lastExport: lastExport.current,
    canRevert: !!(session.projectPath ?? session.sourcePath),
    recent: recentFiles(),
    openRecent: (id: string) =>
      run(async () => {
        const f = await reopenPath(id)
        await openFile(false, f)
      }),
    newDocument: (doc: Drawing) => {
      setDialog(null)
      workspace.open(doc, 'Untitled', true)
    },
    drop: (files: File[], asLayer: boolean) =>
      run(async () => {
        for (const file of files) await openFile(asLayer, { name: file.name, file })
      }),
    closeMany: (keep?: string) => run(() => closeMany(keep)),
    exportAs: (settings: ExportSettings) => {
      setDialog(null)
      return run(() => exportAs(settings))
    },
    quickExport: () => run(() => exportAs(lastExport.current)),
    name: session.name,
    subject,
    question,
    busy,
    dirty: isDirty(session),
    answer: (c: Choice) => answer.current(c),
    open: () => run(() => openFile()),
    importLayer: () => run(() => openFile(true)),
    save: (as = false) =>
      run(async () => {
        await save(session, as)
      }),
    saveCopy: () =>
      run(async () => {
        await output(
          await pack(session.editor.getSnapshot()),
          basename(session.name) + ' copy.atelier',
          'atelier',
        )
      }),
    revert: () =>
      run(async () => {
        const path = session.projectPath ?? session.sourcePath
        if (!path) return
        const f = await reopenPath(path)
        if (isDirty(session) && !(await mayClose(session))) return
        if (/\.atelier$/i.test(f.name)) {
          const d = await unpack(f.file)
          session.editor.reset(d)
          workspace.update(session.id, { saved: d.revision })
          await clear(session.id)
        } else {
          await openFile(false, f)
          await clear(session.id)
          workspace.close(session.id)
        }
      }),
    create: () => setDialog('new'),
    close: (id?: string) =>
      run(async () => {
        await close(id)
      }),
    exportImage: (format: 'png' | 'jpg') =>
      run(() => exportAs({ ...defaultExport, format }, false)),
  }
}
