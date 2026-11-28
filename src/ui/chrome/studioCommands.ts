import { extendedCommands, type Extended } from './extendedCommands'
import { select, selectAlpha, copy, paste } from '../../engine/selection/commands'
import { all, inverse, type Modify } from '../../engine/selection/mask'
import { Registry } from '../../core/commands/registry'
import type { Editor } from '../../engine/editor'
import type { useFiles } from '../useFiles'
import type { MenuAction } from './MenuBar'

interface Context {
  bindings: Record<string, string>
  extended: Extended
  editor: Editor
  files: ReturnType<typeof useFiles>
  fit: () => void
  zoom: (factor: number) => void
  actual: () => void
  fill: () => void
  rotate: (delta: number) => void
  flip: () => void
  pen: () => void
  about: () => void
  resize: (mode: 'image' | 'canvas') => void
  transform: () => void
  modifySelection: (op: Modify) => void
  notify: (s: string) => void
}
export function studioCommands({
  editor,
  extended,
  bindings,
  files,
  fit,
  zoom,
  actual,
  fill,
  rotate,
  flip,
  pen,
  about,
  modifySelection,
  transform,
  resize,
  notify,
}: Context) {
  const registry = new Registry(notify, bindings)
  const add = registry.register.bind(registry)
  add('file.new', 'New sketch', files.create, 'File', 'Mod+n')
  add('file.open', 'Open…', files.open, 'File', 'Mod+o')
  add('file.import', 'Import as layer…', files.importLayer, 'File')
  add('file.close', 'Close document', () => files.close(), 'File', 'Mod+w')
  add('file.save', 'Save project', () => files.save(), 'File', 'Mod+s')
  add('file.saveAs', 'Save project as…', () => files.save(true), 'File', 'Mod+Shift+s')
  add('file.export', 'Export as…', () => files.setDialog('export'), 'File')
  add('file.quick', 'Quick export', files.quickExport, 'File', 'Mod+Alt+Shift+s')
  add('file.copy', 'Save a copy…', files.saveCopy, 'File')
  add('file.closeAll', 'Close all', () => files.closeMany(), 'File')
  add('file.png', 'Export PNG…', () => files.exportImage('png'), 'File')
  add('file.jpg', 'Export JPEG…', () => files.exportImage('jpg'), 'File')
  add('edit.undo', 'Undo', () => editor.undo(), 'Edit', 'Mod+z', editor.canUndo)
  add('edit.redo', 'Redo', () => editor.redo(), 'Edit', 'Mod+Shift+z', editor.canRedo)
  add('image.canvas', 'Canvas size…', () => resize('canvas'), 'Image', 'Mod+Alt+c')
  add('image.size', 'Image size…', () => resize('image'), 'Image', 'Mod+Alt+i')
  add('layer.new', 'Add layer', () => editor.add(), 'Layer', 'Mod+Shift+n')
  add('layer.import', 'Import image…', files.importLayer, 'Layer')
  const doc = editor.getSnapshot(),
    active = doc.layers.find((l) => l.id === doc.active)
  add(
    'layer.delete',
    'Delete selected layer',
    () => editor.remove(),
    'Layer',
    undefined,
    doc.layers.length > 1 && !active?.locked,
  )
  add(
    'layer.showAll',
    'Show all layers',
    () =>
      editor.transaction('Show all layers', () => {
        for (const l of doc.layers) if (!l.visible) editor.changeLayer(l.id, { visible: true })
      }),
    'Layer',
    undefined,
    doc.layers.some((l) => !l.visible),
  )
  add('edit.transform', 'Free transform', transform, 'Edit', 'Mod+t', !active?.locked)
  add('edit.copy', 'Copy', () => copy(editor), 'Edit', 'Mod+c')
  add('edit.cut', 'Cut', () => copy(editor, true), 'Edit', 'Mod+x', !active?.locked)
  add('edit.paste', 'Paste', () => paste(editor), 'Edit', 'Mod+v')
  add('edit.pasteInPlace', 'Paste in place', () => paste(editor, true), 'Edit', 'Mod+Shift+v')
  add('select.all', 'All', () => select(editor, all(doc)), 'Select', 'Mod+a')
  add(
    'select.none',
    'Deselect',
    () => select(editor, undefined),
    'Select',
    'Mod+d',
    !!doc.selection,
  )
  add(
    'select.reselect',
    'Reselect',
    () => select(editor, doc.previousSelection),
    'Select',
    'Mod+Shift+d',
    !!doc.previousSelection,
  )
  add('select.inverse', 'Inverse', () => select(editor, inverse(doc)), 'Select', 'Mod+Shift+i')
  add('select.alpha', 'Load layer transparency', () => selectAlpha(editor, doc.active), 'Select')
  for (const op of ['expand', 'contract', 'feather', 'smooth', 'border'] as const)
    add(
      'select.' + op,
      op[0].toUpperCase() + op.slice(1) + '…',
      () => modifySelection(op),
      'Select',
      undefined,
      !!doc.selection,
    )
  add('view.fit', 'Fit to window', fit, 'View', 'Mod+0')
  add('view.actual', 'Actual pixels', actual, 'View', 'Mod+1')
  add('view.fill', 'Fill window', fill, 'View')
  add('view.rotateLeft', 'Rotate view left', () => rotate(-15), 'View')
  add('view.rotateRight', 'Rotate view right', () => rotate(15), 'View')
  add('view.resetRotation', 'Reset view rotation', () => rotate(0), 'View')
  add('view.flip', 'Flip view horizontally', flip, 'View', 'Shift+h')
  add('view.zoomIn', 'Zoom in', () => zoom(1.25), 'View', '=')
  add('view.zoomOut', 'Zoom out', () => zoom(0.8), 'View', '-')
  add('help.pen', 'Pen pressure test', pen, 'Help')
  add('help.about', 'About Atelier', about, 'Help')
  extendedCommands(registry, editor, files, extended)
  const menus: Record<string, MenuAction[]> = {}
  for (const c of registry.list()) {
    if (!c.menu) continue
    const shortcut = c.shortcut
      ?.replace('Mod+', navigator.platform.includes('Mac') ? '⌘' : 'Ctrl+')
      .replace('Shift+', '⇧')
      .toUpperCase()
    ;(menus[c.menu] ??= []).push([c.label, () => registry.execute(c.id), shortcut, c.enabled])
  }
  return { registry, menus }
}
