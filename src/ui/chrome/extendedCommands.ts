import { openHelp, checkRelease, hasPublicRepository } from '../../io/help'
import type { Registry } from '../../core/commands/registry'
import type { Editor } from '../../engine/editor'
import { type Drawing, flatten, surface, encodeCanvas } from '../../engine/document'
import { applyMask, duplicate, group, merge, reorder } from '../../engine/layers'
import { blends } from '../../engine/render/blends'
import { categories, type Effect } from '../../engine/filters/catalog'
import { all, modify, maskRegion, compact } from '../../engine/selection/mask'
import { select, copy, selectionRaster } from '../../engine/selection/commands'
import { trimDoc, rotateImage, ungroup, selectMatching } from '../../engine/tools/documentOps'
import { fillMask } from '../../engine/tools/paint'
import { transformLayer } from '../../engine/tools/geometry'
import { pickExtensions, output } from '../../io/platform'
import { decodeImage } from '../../io/project'
import { useDisplay, toggleDisplay, type DisplayKey } from './DisplayOverlay'
import type { useFiles } from '../useFiles'
import { toolInfo } from '../tools/Toolbox'
import type { Brush, Tool } from '../../engine/brush'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { isTauri } from '@tauri-apps/api/core'
export interface Extended {
  notify: (s: string) => void
  brush: Brush
  prompt: (label: string, initial: string) => Promise<string | null>
  dialog: (name: 'history' | 'shortcuts' | 'info' | 'guide') => void
  filter: (effect: Effect) => void
  repeat: () => void
  hasFilter: boolean
  defineBrush: (name: string, stamp: string) => void
  layerProperties: () => void
  pickTool: (t: Tool) => void
  zoomTo: (n: number) => void
  extra?: (r: Registry) => void
}
export function extendedCommands(
  r: Registry,
  editor: Editor,
  files: ReturnType<typeof useFiles>,
  ctx: Extended,
) {
  const add = r.register.bind(r),
    doc = editor.getSnapshot(),
    l = doc.layers.find((l) => l.id === doc.active)!,
    ids = editor.selectedIds.includes(l.id) ? editor.selectedIds : [l.id]
  for (const [id, key] of Object.entries({
    brush: 'b',
    eraser: 'e',
    hand: 'h',
    eyedropper: 'i',
    marquee: 'm',
    'ellipse-select': 'Shift+m',
    lasso: 'l',
    polygon: 'Shift+l',
    wand: 'w',
    move: 'v',
    crop: 'c',
    zoom: 'z',
    fill: 'g',
    gradient: 'Shift+g',
    rectangle: 'u',
    ellipse: 'Shift+u',
    text: 't',
  }))
    add(
      'tool.' + id,
      toolInfo(id as Tool)?.name ?? id,
      () => ctx.pickTool(id as Tool),
      undefined,
      key,
    )
  const edit = (name: string, fn: (d: Drawing) => Drawing) => editor.edit(name, fn)
  const writable = !l.locked && !l.group && !l.text && l.visible
  const askNumber = async (label: string, initial: number, run: (n: number) => void) => {
    const answer = await ctx.prompt(label, String(initial))
    if (answer !== null) {
      const n = Number(answer)
      if (!answer.trim() || !Number.isFinite(n)) throw Error('Enter a number.')
      run(n)
    }
  }
  for (const recent of files.recent)
    add('recent.' + recent.id, recent.name, () => files.openRecent(recent.id), 'File/Open recent')
  add('file.revert', 'Revert…', files.revert, 'File', undefined, files.canRevert)
  add('file.info', 'Document info…', () => ctx.dialog('info'), 'File')
  add(
    'file.exit',
    'Exit',
    () => (isTauri() ? getCurrentWindow().close() : files.closeMany()),
    'File',
  )
  add('edit.back', 'Step backward', () => editor.undo(), 'Edit', undefined, editor.canUndo)
  add('edit.forward', 'Step forward', () => editor.redo(), 'Edit', undefined, editor.canRedo)
  add('edit.history', 'History…', () => ctx.dialog('history'), 'Edit')
  add('edit.copyMerged', 'Copy merged', () => copy(editor, false, true), 'Edit', 'Mod+Shift+c')
  add(
    'edit.clear',
    'Clear',
    () => {
      const m = doc.selection ?? all(doc)
      if (editor.startStroke('Clear')) {
        editor.brushDab(
          { x: m.x, y: m.y, right: m.x + m.canvas.width, bottom: m.y + m.canvas.height },
          (g) => g.fillRect(m.x, m.y, m.canvas.width, m.canvas.height),
        )
        editor.flushBrush(1, true)
        editor.endStroke(true)
      }
    },
    'Edit',
    'backspace',
    writable && !l.lockAlpha,
  )
  add(
    'edit.fill',
    'Fill with foreground',
    () => fillMask(editor, all(doc), ctx.brush),
    'Edit',
    undefined,
    writable,
  )
  add(
    'edit.stroke',
    'Stroke selection…',
    () =>
      askNumber('Stroke width (px)', ctx.brush.size, (n) => {
        const m = modify(doc, doc.selection, 'border', Math.max(1, Math.round(n / 2)))
        fillMask(editor, m, ctx.brush)
      }),
    'Edit',
    undefined,
    writable && !!doc.selection,
  )
  add('edit.shortcuts', 'Keyboard shortcuts…', () => ctx.dialog('shortcuts'), 'Edit')
  add(
    'edit.define',
    'Define brush preset…',
    async () => {
      const name = await ctx.prompt('Brush preset name', 'Sampled brush')
      if (!name?.trim() || !doc.selection) return
      const m = doc.selection,
        c = surface(96, 96),
        g = c.getContext('2d')!,
        selected = surface(m.canvas.width, m.canvas.height),
        s = selected.getContext('2d')!
      s.drawImage(flatten(doc), -m.x, -m.y)
      s.globalCompositeOperation = 'destination-in'
      s.drawImage(m.canvas, 0, 0)
      g.drawImage(selected, 0, 0, 96, 96)
      const data = g.getImageData(0, 0, 96, 96).data
      const alpha = new Uint8Array(96 * 96)
      for (let i = 0; i < alpha.length; i++)
        alpha[i] = Math.round(
          data[i * 4 + 3] *
            (1 -
              (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255),
        )
      ctx.defineBrush(name.trim(), btoa(String.fromCharCode(...alpha)))
    },
    'Edit',
    undefined,
    !!doc.selection,
  )
  const cx = l.x + l.pixels.width / 2,
    cy = l.y + l.pixels.height / 2
  for (const [id, label, sx, sy, angle] of [
    ['h', 'Flip horizontal', -1, 1, 0],
    ['v', 'Flip vertical', 1, -1, 0],
    ['90', 'Rotate 90°', 1, 1, 90],
    ['180', 'Rotate 180°', 1, 1, 180],
  ] as const)
    add(
      'edit.transform.' + id,
      label,
      () =>
        editor.changeLayer(
          l.id,
          transformLayer(
            l,
            new DOMMatrix().translate(cx, cy).rotate(angle).scale(sx, sy).translate(-cx, -cy),
          ),
        ),
      'Edit/Transform',
      undefined,
      !l.locked && !l.group,
    )
  for (const [cat, effects] of Object.entries(categories))
    for (const effect of effects)
      add(
        'effect.' + effect,
        effect + '…',
        () => ctx.filter(effect),
        (cat === 'Adjustments' ? 'Image' : 'Filter') + '/' + cat,
        undefined,
        writable,
      )
  add(
    'filter.last',
    'Repeat last filter',
    ctx.repeat,
    'Filter',
    'Mod+Alt+f',
    writable && ctx.hasFilter,
  )
  for (const angle of [90, -90, 180])
    add(
      'image.rotate' + angle,
      'Rotate ' + angle + '°',
      () => edit('Rotate canvas', (d) => rotateImage(d, angle)),
      'Image/Rotate canvas',
    )
  add(
    'image.arbitrary',
    'Arbitrary angle…',
    () =>
      askNumber('Rotate canvas (degrees)', 15, (n) =>
        edit('Rotate canvas', (d) => rotateImage(d, n)),
      ),
    'Image/Rotate canvas',
  )
  for (const axis of ['horizontal', 'vertical'] as const)
    add(
      'image.flip' + axis,
      'Flip canvas ' + axis,
      () => edit('Flip canvas', (d) => rotateImage(d, 0, axis)),
      'Image',
    )
  add(
    'image.crop',
    'Crop to selection',
    () => edit('Crop to selection', (d) => trimDoc(d, true)),
    'Image',
    undefined,
    !!doc.selection,
  )
  add(
    'image.trim',
    'Trim transparency',
    () => edit('Trim transparent pixels', (d) => trimDoc(d)),
    'Image',
  )
  add('image.mode', 'RGB 8-bit ✓', () => ctx.dialog('info'), 'Image/Mode')
  add('image.deep', '16-bit', () => {}, 'Image/Mode', undefined, false)
  add(
    'layer.duplicate',
    'Duplicate',
    () => edit('Duplicate layers', (d) => duplicate(d, ids)),
    'Layer',
    'Mod+j',
  )
  add(
    'layer.group',
    'Group layers',
    () => edit('Group layers', (d) => group(d, ids)),
    'Layer',
    'Mod+g',
  )
  add(
    'layer.ungroup',
    'Ungroup',
    () => edit('Ungroup', (d) => ungroup(d, l)),
    'Layer',
    'Mod+Shift+g',
    !!l.group,
  )
  add(
    'layer.background',
    'Layer from background',
    () => editor.changeLayer(l.id, { locked: false, name: 'Layer 1' }),
    'Layer',
    undefined,
    doc.layers.indexOf(l) === 0 && l.locked,
  )
  add('layer.properties', 'Layer properties…', ctx.layerProperties, 'Layer')
  for (const blend of blends)
    add(
      'layer.blend.' + blend,
      blend,
      () => editor.changeLayer(l.id, { blend }),
      'Layer/Blend mode',
    )
  for (const [key, name] of [
    ['reveal', 'Reveal all'],
    ['hide', 'Hide all'],
    ['selection', 'From selection'],
  ] as const)
    add(
      'layer.mask.' + key,
      name,
      () => {
        const d = key === 'selection' ? doc : { ...doc, selection: undefined }
        editor.changeLayer(l.id, { mask: selectionRaster(d, l, key === 'hide') })
        editor.select(l.id, true)
      },
      'Layer/Layer mask',
      undefined,
      key !== 'selection' || !!doc.selection,
    )
  add(
    'layer.mask.apply',
    'Apply mask',
    () => {
      editor.changeLayer(l.id, { pixels: applyMask(l), mask: undefined })
      editor.select(l.id)
    },
    'Layer/Layer mask',
    undefined,
    !!l.mask && !l.group,
  )
  add(
    'layer.mask.delete',
    'Delete mask',
    () => editor.changeLayer(l.id, { mask: undefined }),
    'Layer/Layer mask',
    undefined,
    !!l.mask,
  )
  add(
    'layer.mask.disable',
    l.maskDisabled ? 'Enable mask' : 'Disable mask',
    () => editor.changeLayer(l.id, { maskDisabled: !l.maskDisabled }),
    'Layer/Layer mask',
    undefined,
    !!l.mask,
  )
  add(
    'layer.clip',
    l.clipped ? 'Release clipping mask' : 'Create clipping mask',
    () => editor.changeLayer(l.id, { clipped: !l.clipped }),
    'Layer',
  )
  add(
    'layer.lock',
    l.locked ? 'Unlock layer' : 'Lock layer',
    () => editor.changeLayer(l.id, { locked: !l.locked }),
    'Layer/Lock',
  )
  add(
    'layer.alpha',
    l.lockAlpha ? 'Unlock transparency' : 'Lock transparency',
    () => editor.changeLayer(l.id, { lockAlpha: !l.lockAlpha }),
    'Layer/Lock',
  )
  const siblings = doc.layers.filter((i) => i.parent === l.parent),
    index = siblings.indexOf(l)
  for (const [key, name, to] of [
    ['top', 'Bring to front', siblings.length - 1],
    ['up', 'Bring forward', index + 1],
    ['down', 'Send backward', index - 1],
    ['bottom', 'Send to back', 0],
  ] as const)
    add(
      'layer.arrange.' + key,
      name,
      () => edit(name, (d) => reorder(d, l.id, siblings[to].id, false, to > index)),
      'Layer/Arrange',
      undefined,
      !!siblings[to] && to !== index,
    )
  for (const [id, label] of [
    ['down', 'Merge down'],
    ['visible', 'Merge visible'],
    ['flatten', 'Flatten image'],
  ] as const)
    add(
      'layer.merge.' + id,
      label,
      () => edit(label, (d) => merge(d, id)),
      'Layer',
      undefined,
      id !== 'down' || (index > 0 && !l.locked && !siblings[index - 1].locked),
    )
  add(
    'layer.rasterize',
    'Rasterize text',
    () => editor.changeLayer(l.id, { text: undefined }),
    'Layer',
    undefined,
    !!l.text,
  )
  for (const [key, label, contiguous] of [
    ['grow', 'Grow', true],
    ['similar', 'Similar', false],
  ] as const)
    add(
      'select.' + key,
      label,
      () => select(editor, selectMatching(doc, ctx.brush.tolerance ?? 16, contiguous)),
      'Select',
      undefined,
      !!doc.selection,
    )
  add(
    'select.range',
    'Color range…',
    () =>
      askNumber('Foreground tolerance', 16, (n) =>
        select(editor, selectMatching(doc, n, false, ctx.brush.color)),
      ),
    'Select',
  )
  add(
    'select.save',
    'Save selection…',
    async () => {
      if (doc.selection)
        await output(
          await encodeCanvas(maskRegion(doc.selection, 0, 0, doc.width, doc.height)),
          'Selection.png',
          'png',
        )
    },
    'Select',
    undefined,
    !!doc.selection,
  )
  add(
    'select.load',
    'Load selection…',
    async () => {
      const f = await pickExtensions(['png'])
      if (!f) return
      const image = await decodeImage(f.file)
      if (image.width !== doc.width || image.height !== doc.height)
        throw Error('Selection dimensions must match the document.')
      const c = surface(doc.width, doc.height)
      c.getContext('2d')!.drawImage(image, 0, 0)
      select(editor, compact(c))
    },
    'Select',
  )
  add('view.double', '200%', () => ctx.zoomTo(2), 'View')
  for (const [key, label] of Object.entries({
    grid: 'Pixel grid',
    guides: 'Guides',
    rulers: 'Rulers',
    edges: 'Selection edges',
    cursor: 'Brush cursor',
    snap: 'Snap to guides',
    readout: 'Cursor readout',
  }))
    add(
      'view.show.' + key,
      (useDisplay.getState()[key as DisplayKey] ? '✓ ' : '') + label,
      () => toggleDisplay(key as DisplayKey),
      'View/Show',
    )
  add(
    'view.guide',
    'New guide…',
    async () => {
      const answer = await ctx.prompt('Guide position (x or y, pixels)', 'x 100')
      if (!answer) return
      const match = answer.trim().match(/^([xy])\s+(-?\d+(?:\.\d+)?)$/i)
      if (!match) throw Error('Enter an axis and a position, for example x 100.')
      edit('New guide', (d) => ({
        ...d,
        guides: [
          ...(d.guides ?? []),
          { axis: match[1].toLowerCase() as 'x' | 'y', value: Number(match[2]) },
        ],
      }))
    },
    'View',
  )
  add(
    'view.guides.clear',
    'Clear guides',
    () => edit('Clear guides', (d) => ({ ...d, guides: [] })),
    'View',
    undefined,
    !!doc.guides?.length,
  )
  add('help.shortcuts', 'Keyboard shortcuts', () => ctx.dialog('shortcuts'), 'Help')
  add(
    'help.guide',
    'User guide',
    () => (hasPublicRepository ? openHelp('guide') : ctx.dialog('guide')),
    'Help',
  )
  add(
    'help.issue',
    'Report an issue…',
    () => openHelp('issue'),
    'Help',
    undefined,
    hasPublicRepository,
  )
  add('help.update', 'Check for updates', () => checkRelease(ctx.notify, files.hasUnsaved), 'Help')
  ctx.extra?.(r)
}
