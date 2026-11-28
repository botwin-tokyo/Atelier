import { t } from '../i18n/locale'
import { BlendMenu } from './BlendMenu'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useRef, useState, useEffect } from 'react'
import {
  Eye,
  EyeOff,
  LockKeyhole,
  LockKeyholeOpen,
  FolderPlus,
  Plus,
  Copy,
  Trash2,
  CircleDot,
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react'
import type { Drawing, Layer } from '../engine/document'
import type { Editor } from '../engine/editor'
import { selectAlpha, selectionRaster } from '../engine/selection/commands'
import { ancestors } from '../engine/render/stack'
import { blends, type Blend } from '../engine/render/blends'
import {
  applyMask,
  duplicate,
  group,
  merge,
  removeLayers,
  reorder,
  selectedTree,
} from '../engine/layers'
import { Preview } from './Preview'

export function LayerPanel({ doc, editor }: { doc: Drawing; editor: Editor }) {
  const active = doc.layers.find((l) => l.id === doc.active)!
  const [extra, setExtra] = useState<string[]>([]),
    [closed, setClosed] = useState<string[]>([])
  const [renaming, rename] = useState<string>(),
    [draft, setDraft] = useState('')
  const [menu, setMenu] = useState(false),
    [confirm, setConfirm] = useState(false),
    [drop, setDrop] = useState('')
  const [properties, setProperties] = useState(false),
    [newLayer, setNewLayer] = useState(false)
  useEffect(() => {
    const open = () => {
      setNewLayer(false)
      setProperties(true)
    }
    window.addEventListener('atelier:layer-properties', open)
    return () => window.removeEventListener('atelier:layer-properties', open)
  }, [])
  const solo = useRef<Map<string, boolean> | null>(null),
    sweep = useRef<boolean | null>(null)
  const selection = Array.from(new Set([doc.active, ...extra])).filter((id) =>
    doc.layers.some((l) => l.id === id),
  )
  editor.selectedIds = selection
  function choose(l: Layer, e: React.MouseEvent) {
    if (e.shiftKey) {
      const a = rows.indexOf(active),
        b = rows.indexOf(l)
      setExtra(rows.slice(Math.max(0, Math.min(a, b)), Math.max(a, b) + 1).map((i) => i.id))
    } else if (e.metaKey || e.ctrlKey) {
      if (selection.includes(l.id) && selection.length > 1) {
        const rest = selection.filter((id) => id !== l.id)
        editor.select(rest.at(-1)!)
        setExtra(rest)
        return
      }
      setExtra(selection)
    } else setExtra([])
    editor.select(l.id)
  }
  function change(label: string, patch: Partial<Layer>) {
    editor.edit(
      label,
      (d) => ({
        ...d,
        layers: d.layers.map((l) => (selection.includes(l.id) ? { ...l, ...patch } : l)),
      }),
      patch.opacity !== undefined ? 'opacity:' + selection.join(',') : undefined,
    )
  }
  function remove(allow = false) {
    if (!allow && selectedTree(doc, selection).some((l) => l.locked)) {
      setConfirm(true)
      return
    }
    editor.edit('Delete layers', (d) => removeLayers(d, selection, allow))
    setConfirm(false)
    setExtra([])
  }
  function visibility(l: Layer, alone: boolean) {
    if (alone) {
      const previous = solo.current
      const family = new Set(
        [...selectedTree(doc, [l.id]), ...ancestors(doc.layers, l)].map((p) => p.id),
      )
      solo.current = previous ? null : new Map(doc.layers.map((i) => [i.id, i.visible]))
      editor.edit(previous ? 'Restore visibility' : 'Solo layer', (d) => ({
        ...d,
        layers: d.layers.map((i) => ({ ...i, visible: previous?.get(i.id) ?? family.has(i.id) })),
      }))
    } else editor.changeLayer(l.id, { visible: !l.visible })
  }
  function mask(hide: boolean) {
    if (active.mask) {
      editor.select(active.id, true)
      return
    }
    editor.changeLayer(active.id, {
      mask: selectionRaster(doc, active, hide),
    })
    editor.select(active.id, true)
  }
  function tree(parent?: string): Layer[] {
    return doc.layers
      .filter((l) => l.parent === parent)
      .reverse()
      .flatMap((l) => [l, ...(l.group && !closed.includes(l.id) ? tree(l.id) : [])])
  }
  const rows = tree()
  const list = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => list.current,
    estimateSize: () => 36,
    overscan: 5,
  })
  const windowed = rows.length > 40
  const visible = windowed ? virtual.getVirtualItems().map((item) => rows[item.index]) : rows
  const first = windowed ? (virtual.getVirtualItems()[0]?.start ?? 0) : 0
  const remaining = windowed ? Math.max(0, virtual.getTotalSize() - first - visible.length * 36) : 0
  function menuAction(label: string, run: () => void, disabled = false) {
    return (
      <button
        key={label}
        role="menuitem"
        disabled={disabled}
        onClick={() => {
          setMenu(false)
          run()
        }}
      >
        {label}
      </button>
    )
  }
  const startRename = (l: Layer) => {
    rename(l.id)
    setDraft(l.name)
  }
  return (
    <>
      <div className="layer-settings">
        <BlendMenu
          value={active.blend ?? 'normal'}
          preview={(b) => editor.previewBlend(selection, b)}
          commit={(blend) => change('Blend mode', { blend })}
        />
        <label className="opacity">
          {t('Opacity')}{' '}
          <input
            type="range"
            aria-label={t('Layer opacity')}
            min="0"
            max="100"
            value={Math.round(active.opacity * 100)}
            onChange={(e) => change('Layer opacity', { opacity: Number(e.target.value) / 100 })}
          />
          <span>{Math.round(active.opacity * 100)}%</span>
        </label>
      </div>
      <div
        ref={list}
        className="layer-list"
        onKeyDown={(e) => {
          if (
            !(e.target as HTMLElement).classList.contains('layer-select') ||
            !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)
          )
            return
          e.preventDefault()
          const i =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? rows.length - 1
                : Math.max(
                    0,
                    Math.min(
                      rows.length - 1,
                      rows.indexOf(active) + (e.key === 'ArrowDown' ? 1 : -1),
                    ),
                  )
          setExtra([])
          editor.select(rows[i].id)
          if (windowed) virtual.scrollToIndex(i)
          requestAnimationFrame(() =>
            document.getElementById('layer-choice-' + rows[i].id)?.focus(),
          )
        }}
        onPointerLeave={() => {
          sweep.current = null
        }}
      >
        <span
          role="listbox"
          aria-label={t('Layers')}
          aria-multiselectable="true"
          aria-owns={visible
            .filter((l) => l.id !== renaming)
            .map((l) => 'layer-choice-' + l.id)
            .join(' ')}
          className="sr-only"
        />
        <div style={{ height: first }} />
        {visible.map((l) => (
          <div
            key={l.id}
            className={
              'layer ' + (selection.includes(l.id) ? 'active ' : '') + (drop === l.id ? 'drop' : '')
            }
            style={{ paddingLeft: ancestors(doc.layers, l).length * 11 }}
            onContextMenu={(e) => {
              e.preventDefault()
              if (!selection.includes(l.id)) {
                setExtra([])
                editor.select(l.id)
              }
              setMenu(true)
            }}
            draggable={renaming !== l.id}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/atelier-layer', l.id)
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setDrop(l.id)
            }}
            onDragEnd={() => setDrop('')}
            onDrop={(e) => {
              e.preventDefault()
              setDrop('')
              const id = e.dataTransfer.getData('application/atelier-layer')
              const rect = e.currentTarget.getBoundingClientRect(),
                ratio = (e.clientY - rect.top) / rect.height
              editor.edit('Reorder layer', (d) =>
                reorder(d, id, l.id, ratio > 0.25 && ratio < 0.75, ratio <= 0.5),
              )
            }}
          >
            <button
              title={(l.visible ? 'Hide ' : 'Show ') + l.name}
              onPointerDown={(e) => {
                if (!e.altKey) sweep.current = !l.visible
              }}
              onPointerEnter={(e) => {
                if (e.buttons === 1 && sweep.current !== null && l.visible !== sweep.current)
                  editor.changeLayer(l.id, { visible: sweep.current })
              }}
              onPointerUp={() => {
                sweep.current = null
              }}
              onClick={(e) => visibility(l, e.altKey)}
            >
              {l.visible ? <Eye /> : <EyeOff />}
            </button>
            {l.group && (
              <button
                aria-label={'Toggle ' + l.name}
                onClick={() =>
                  setClosed(
                    closed.includes(l.id) ? closed.filter((i) => i !== l.id) : [...closed, l.id],
                  )
                }
              >
                {closed.includes(l.id) ? <ChevronRight /> : <ChevronDown />}
              </button>
            )}
            {renaming === l.id ? (
              <input
                autoFocus
                aria-label={t('Layer name')}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') rename(undefined)
                  if (e.key === 'Enter' && draft.trim()) {
                    editor.changeLayer(l.id, { name: draft.trim() })
                    rename(undefined)
                  }
                }}
                onBlur={() => rename(undefined)}
              />
            ) : (
              <button
                className="layer-select"
                onClick={(e) => choose(l, e)}
                onDoubleClick={() => startRename(l)}
                role="option"
                id={'layer-choice-' + l.id}
                aria-selected={selection.includes(l.id)}
                tabIndex={doc.active === l.id ? 0 : -1}
              >
                <i
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey) {
                      e.stopPropagation()
                      selectAlpha(editor, l.id)
                    }
                  }}
                >
                  <Preview doc={doc} layer={l} />
                </i>
                {l.clipped ? '↳ ' : ''}
                {l.name}
              </button>
            )}
            {l.mask && (
              <button
                title={'Edit mask on ' + l.name}
                aria-pressed={editor.maskTarget === l.id}
                onClick={() => editor.select(l.id, true)}
              >
                <CircleDot />
              </button>
            )}
            <button
              title={(l.locked ? 'Unlock ' : 'Lock ') + l.name}
              onClick={() => editor.changeLayer(l.id, { locked: !l.locked })}
            >
              {l.locked ? <LockKeyhole /> : <LockKeyholeOpen />}
            </button>
          </div>
        ))}
        <div style={{ height: remaining }} />
      </div>
      <div className="layer-actions">
        <button
          title={t('Add layer')}
          onClick={(e) => {
            if (e.altKey) {
              setNewLayer(true)
              setProperties(true)
            } else {
              editor.add()
              setExtra([])
            }
          }}
        >
          <Plus /> {t('Layer')}{' '}
        </button>
        <button
          title={t('Group selected layers')}
          onClick={() => {
            editor.edit('Group layers', (d) => group(d, selection))
            setExtra([])
          }}
        >
          <FolderPlus />
        </button>
        <button title={t('Add layer mask')} onClick={(e) => mask(e.altKey)}>
          <CircleDot />
        </button>
        <button
          title={t('Duplicate selected layers')}
          onClick={() => {
            editor.edit('Duplicate layers', (d) => duplicate(d, selection))
            setExtra([])
          }}
        >
          <Copy />
        </button>
        <button
          title={t('Delete selected layer')}
          disabled={
            selectedTree(doc, selection).filter((l) => !l.group).length ===
            doc.layers.filter((l) => !l.group).length
          }
          onClick={() => remove()}
        >
          <Trash2 />
        </button>
        <button title={t('Layer actions')} aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <MoreHorizontal />
        </button>
      </div>
      {menu && (
        <div
          className="layer-menu"
          role="menu"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setMenu(false)
          }}
        >
          {menuAction('Layer properties…', () => {
            setNewLayer(false)
            setProperties(true)
          })}
          {menuAction('Duplicate', () =>
            editor.edit('Duplicate layers', (d) => duplicate(d, selection)),
          )}
          {menuAction('Delete', () => remove())}
          {menuAction('Merge down', () => editor.edit('Merge down', (d) => merge(d, 'down')))}
          {menuAction('Merge visible', () =>
            editor.edit('Merge visible', (d) => merge(d, 'visible')),
          )}
          {menuAction('Flatten image', () =>
            editor.edit('Flatten image', (d) => merge(d, 'flatten')),
          )}
          {menuAction(active.clipped ? 'Release clipping mask' : 'Clip to layer below', () =>
            change('Clipping mask', { clipped: !active.clipped }),
          )}
          {menuAction(active.lockAlpha ? 'Unlock transparency' : 'Lock transparency', () =>
            change('Lock transparency', { lockAlpha: !active.lockAlpha }),
          )}
          {menuAction(active.locked ? 'Unlock all' : 'Lock all', () =>
            change('Lock layers', { locked: !active.locked }),
          )}
          {menuAction(
            'Rasterize text',
            () => editor.changeLayer(active.id, { text: undefined }),
            !active.text,
          )}
          {menuAction('Create empty group', () => editor.edit('New group', (d) => group(d, [])))}
          {menuAction(
            'Apply mask',
            () => {
              editor.changeLayer(active.id, { pixels: applyMask(active), mask: undefined })
              editor.select(active.id)
            },
            !active.mask || active.group,
          )}
          {menuAction(
            active.maskDisabled ? 'Enable mask' : 'Disable mask',
            () => editor.changeLayer(active.id, { maskDisabled: !active.maskDisabled }),
            !active.mask,
          )}
          {menuAction(
            'Delete mask',
            () => {
              editor.changeLayer(active.id, { mask: undefined })
              editor.select(active.id)
            },
            !active.mask,
          )}
          {menuAction('Close', () => {})}
        </div>
      )}
      {confirm && (
        <div className="scrim">
          <section className="dialog" role="dialog" aria-label={t('Delete locked layers')}>
            <h2>{t('Delete locked layers?')}</h2>
            <button autoFocus onClick={() => setConfirm(false)}>
              {t('Cancel')}{' '}
            </button>
            <button onClick={() => remove(true)}>{t('Delete')}</button>
          </section>
        </div>
      )}
      {properties && (
        <div className="scrim">
          <form
            className="dialog"
            role="dialog"
            aria-label={t('Layer properties')}
            onSubmit={(e) => {
              e.preventDefault()
              const values = new FormData(e.currentTarget)
              editor.transaction('Layer properties', () => {
                if (newLayer) editor.add()
                editor.changeLayer(editor.getSnapshot().active, {
                  name: String(values.get('name')).trim() || 'Layer',
                  blend: values.get('blend') as Blend,
                  opacity: Number(values.get('opacity')) / 100,
                })
              })
              setProperties(false)
            }}
          >
            <h2>{newLayer ? 'New layer' : 'Layer properties'}</h2>
            <label>
              {t('Name')}{' '}
              <input
                autoFocus
                required
                name="name"
                defaultValue={newLayer ? 'Layer ' + (doc.layers.length + 1) : active.name}
              />
            </label>
            <label>
              {t('Blend')}{' '}
              <select name="blend" defaultValue={newLayer ? 'normal' : active.blend}>
                {blends.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>
            <label>
              {t('Opacity')}{' '}
              <input
                name="opacity"
                type="number"
                min="0"
                max="100"
                defaultValue={newLayer ? 100 : Math.round(active.opacity * 100)}
              />
            </label>
            <button type="button" onClick={() => setProperties(false)}>
              {t('Cancel')}{' '}
            </button>
            <button>{t('Apply')}</button>
          </form>
        </div>
      )}
    </>
  )
}
