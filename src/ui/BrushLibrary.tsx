import { t, label } from '../i18n/locale'
import { useEffect, useRef, useState } from 'react'
import { legacyPresets, readLibrary, storeBrushes } from '../io/brushes/library'
import { importBrushFile, brushExtensions } from '../io/brushes/import'
import { BrushStroke } from '../engine/brushes/stroke'
import { type Preset } from '../engine/brushes/presets'
import type { Brush } from '../engine/brush'
import { surface } from '../engine/document'

export function useBrushLibrary() {
  const [presets, set] = useState<Preset[]>(legacyPresets)
  const [libraryError, setError] = useState('')
  useEffect(() => {
    let mounted = true
    readLibrary()
      .then((data) => {
        if (mounted) set(data)
      })
      .catch(() => {
        if (mounted) setError('Could not load the saved brush library.')
      })
    return () => {
      mounted = false
    }
  }, [])
  async function add(brushes: Preset[], replace = false) {
    const written = await storeBrushes(brushes, replace)
    set((existing) => {
      const merged = new Map(existing.map((p) => [p.name, p]))
      written.forEach((p) => merged.set(p.name, p))
      return [...merged.values()]
    })
    setError('')
    return written
  }
  async function save(name: string, brush: Brush, original: Preset) {
    const next = {
      ...original,
      stamp: brush.stamp,
      name,
      size: brush.size,
      pressure: brush.pressure,
      opacity: brush.opacity ?? 1,
      flow: brush.flow ?? 1,
      spacing: brush.spacing ?? 0.08,
      stabilizer: brush.stabilizer ?? 0,
      stabilizerMode: brush.stabilizerMode ?? 'average',
    }
    await add([next], true)
  }
  return { presets, save, add, libraryError }
}
function preview(preset: Preset) {
  const c = surface(224, 44),
    g = c.getContext('2d')!
  const brush = {
    ...preset,
    tool: 'brush' as const,
    color: '#efe5d4',
    size: Math.min(21, Math.max(4, preset.size * 0.6)),
  }
  const stroke = new BrushStroke(brush, (_, paint) => paint(g))
  for (let x = 0; x <= 200; x += 3) {
    const t = x / 200
    stroke.add({
      x: x + 12,
      y: 23 - Math.sin(t * Math.PI * 2) * 6,
      pressure: 0.07 + 0.93 * Math.sin(t * Math.PI),
    })
  }
  stroke.finish()
  return c.toDataURL()
}
function BrushSample({ p }: { p: Preset }) {
  const [src, setSrc] = useState<string>()
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    setSrc(undefined)
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSrc(preview(p))
        observer.disconnect()
      }
    })
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [p])
  return <img ref={ref} alt="" src={src} style={{ opacity: p.opacity }} />
}
export interface BrushImportActions {
  add: (brushes: Preset[]) => Promise<Preset[]>
  selectBrush: (p: Preset) => void
  libraryError: string
}
export function BrushLibrary({
  presets,
  selected,
  modified,
  selectBrush,
  save,
  add,
  libraryError,
}: BrushImportActions & {
  presets: Preset[]
  selected: string
  modified: boolean
  save: (name: string) => void
}) {
  const [name, setName] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const filtered = presets.filter((p) =>
    (p.name + ' ' + p.ja).toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()),
  )
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<{ summary: string; details: string[] }>()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  async function importFiles(files: File[]) {
    if (!files.length || busy) return
    setBusy(true)
    setReport(undefined)
    const details: string[] = []
    let count = 0,
      first: Preset | undefined
    try {
      for (const file of files) {
        try {
          const batch = await importBrushFile(file)
          const written = await add(batch.brushes)
          count += written.length
          first ??= written[0]
          details.push(...batch.notes.map((n) => file.name + ' — ' + n))
        } catch (e) {
          details.push(file.name + ' — ' + (e instanceof Error ? e.message : String(e)))
        }
      }
      if (first) {
        setQuery('')
        selectBrush(first)
        requestAnimationFrame(() => {
          const el = list.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
          if (el) list.current!.scrollTop = el.offsetTop - list.current!.offsetTop
        })
      }
      setReport({
        summary: count === 1 ? 'Imported 1 brush.' : 'Imported ' + count + ' brushes.',
        details,
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {presets.length > 15 && (
        <input
          className="brush-search"
          aria-label={t('Find brush')}
          placeholder={t('Find brush')}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div className="preset-list" ref={list}>
        {filtered.map((p) => (
          <button
            key={p.name}
            className={'preset ' + (p.name === selected ? 'selected' : '')}
            aria-pressed={p.name === selected}
            onClick={() => selectBrush(p)}
          >
            <BrushSample p={p} />
            {p.ja ? label(p.name, p.ja) : p.name}
            {p.name === selected && modified ? ' •' : ''}
          </button>
        ))}
      </div>
      {name !== null ? (
        <form
          className="brush-save"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) {
              save(name.trim())
              setName(null)
            }
          }}
        >
          <input
            autoFocus
            aria-label={t('Preset name')}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button>{t('Save')}</button>
          <button type="button" onClick={() => setName(null)}>
            {t('Cancel')}{' '}
          </button>
        </form>
      ) : (
        <div className="brush-save">
          <input
            type="file"
            ref={input}
            hidden
            multiple
            accept={brushExtensions}
            aria-label={t('Brush files')}
            onChange={(e) => {
              const files = Array.from(e.currentTarget.files ?? [])
              e.currentTarget.value = ''
              void importFiles(files)
            }}
          />
          <button disabled={busy} onClick={() => input.current?.click()}>
            {t(busy ? 'Importing…' : 'Import brushes…')}
          </button>
          <button disabled={!modified} onClick={() => save(selected)}>
            {t('Update preset')}{' '}
          </button>
          <button onClick={() => setName(selected + ' copy')}>{t('Save as…')}</button>
        </div>
      )}
      {libraryError && <div role="alert">{libraryError}</div>}
      {report && (
        <div className="brush-report" role="status">
          {report.summary}
          {report.details.length > 0 && (
            <details>
              <summary>{t('Import details')}</summary>
              <ul>
                {report.details.map((detail, i) => (
                  <li key={i}>{detail}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </>
  )
}
