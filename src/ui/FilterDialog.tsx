import { t } from '../i18n/locale'
import { useEffect, useState } from 'react'
import { parameters, type Effect } from '../engine/filters/catalog'
import { filterPixels } from '../engine/filters/apply'
import type { Editor } from '../engine/editor'
import type { Raster } from '../engine/render/raster'
export function FilterDialog({
  editor,
  effect,
  initial,
  close,
  applied,
}: {
  editor: Editor
  effect: Effect
  initial?: number[]
  close: () => void
  applied: (v: number[]) => void
}) {
  const [doc] = useState(() => editor.getSnapshot()),
    layer = doc.layers.find((l) => l.id === doc.active)!,
    params = parameters(effect)
  const [values, set] = useState(initial ?? params.map((p) => p.initial)),
    [result, ready] = useState<Raster>(),
    [preview, show] = useState(true),
    [error, fail] = useState('')
  useEffect(() => {
    const abort = new AbortController()
    ready(undefined)
    fail('')
    const timer = setTimeout(() => {
      void filterPixels(doc, layer, effect, values, abort.signal)
        .then((r) => {
          if (!abort.signal.aborted) ready(r)
        })
        .catch((e) => {
          if (!abort.signal.aborted) fail(String(e))
        })
    }, 80)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [doc, layer, effect, values])
  useEffect(() => {
    editor.previewPixels(layer.id, preview ? result : undefined)
    return () => editor.previewPixels(layer.id)
  }, [editor, layer.id, preview, result])
  return (
    <section className="filter-dialog dialog" role="dialog" aria-label={effect}>
      <h2>{t(effect)}</h2>
      {params.map((p, i) => (
        <label key={p.name}>
          {t(p.name)}
          <input
            type="range"
            min={p.min}
            max={p.max}
            value={values[i]}
            onChange={(e) => set(values.map((v, k) => (k === i ? Number(e.target.value) : v)))}
          />
          <output>{values[i]}</output>
        </label>
      ))}
      <label>
        <input type="checkbox" checked={preview} onChange={(e) => show(e.target.checked)} />
        {t('Preview')}{' '}
      </label>
      {error && <p role="alert">{error}</p>}
      <button autoFocus onClick={close}>
        {t('Cancel')}{' '}
      </button>
      <button
        disabled={!result}
        onClick={() => {
          if (!result) return
          editor.edit(effect, (d) => ({
            ...d,
            layers: d.layers.map((l) => (l.id === layer.id ? { ...l, pixels: result } : l)),
          }))
          applied(values)
          close()
        }}
      >
        {t('Apply')}{' '}
      </button>
    </section>
  )
}
