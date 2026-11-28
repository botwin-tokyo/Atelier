import { t } from '../i18n/locale'
import { useState } from 'react'
import { newDrawing, type Drawing } from '../engine/document'
import { Raster } from '../engine/render/raster'
import { type ExportSettings } from '../io/export'
const formats = [
  ['Illustration', 3000, 2000, 300],
  ['A4', 2480, 3508, 300],
  ['B5 Manga', 2508, 3541, 350],
  ['HD', 1920, 1080, 96],
  ['4K', 3840, 2160, 96],
  ['Square', 2048, 2048, 300],
  ['Custom', 0, 0, 300],
] as const
export function NewDocument({ done, close }: { done: (d: Drawing) => void; close: () => void }) {
  const [preset, setPreset] = useState('Illustration'),
    [w, setW] = useState(3000),
    [h, setH] = useState(2000),
    [dpi, setDpi] = useState(300),
    [unit, setUnit] = useState('px'),
    [bg, setBg] = useState('Paper'),
    [custom, setCustom] = useState('#fbf2e0'),
    [template, setTemplate] = useState(true),
    [error, setError] = useState('')
  const factor = (u: string) => (u === 'in' ? dpi : u === 'cm' ? dpi / 2.54 : 1)
  return (
    <div className="scrim">
      <form
        className="dialog"
        role="dialog"
        aria-label={t('New document')}
        onSubmit={(e) => {
          e.preventDefault()
          try {
            const width = Math.round(w * factor(unit)),
              height = Math.round(h * factor(unit))
            const d = newDrawing(width, height)
            d.dpi = dpi
            d.layers[0].pixels = new Raster(
              width,
              height,
              bg === 'Transparent'
                ? undefined
                : bg === 'Paper'
                  ? '#fbf2e0'
                  : bg === 'White'
                    ? '#ffffff'
                    : custom,
            )
            if (!template) d.layers = [d.layers[0], d.layers.at(-1)!]
            done(d)
          } catch (e) {
            setError(String(e))
          }
        }}
      >
        <h2>{t('New document')}</h2>
        <label>
          {t('Preset')}{' '}
          <select
            value={preset}
            onChange={(e) => {
              const row = formats.find((p) => p[0] === e.target.value)!
              setPreset(row[0])
              if (row[1]) {
                setW(row[1])
                setH(row[2])
                setDpi(row[3])
                setUnit('px')
              }
            }}
          >
            {formats.map((p) => (
              <option key={p[0]} value={p[0]}>
                {t(p[0])}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Width')}{' '}
          <input
            autoFocus
            type="number"
            min=".01"
            required
            step="any"
            value={w}
            onChange={(e) => {
              setW(Number(e.target.value))
              setPreset('Custom')
            }}
          />
        </label>
        <label>
          {t('Height')}{' '}
          <input
            type="number"
            required
            min=".01"
            step="any"
            value={h}
            onChange={(e) => {
              setH(Number(e.target.value))
              setPreset('Custom')
            }}
          />
        </label>
        <label>
          {t('Units')}{' '}
          <select
            value={unit}
            onChange={(e) => {
              const u = e.target.value
              setW(Number(((w * factor(unit)) / factor(u)).toFixed(3)))
              setH(Number(((h * factor(unit)) / factor(u)).toFixed(3)))
              setUnit(u)
            }}
          >
            {['px', 'cm', 'in'].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
        <label>
          {t('DPI')}{' '}
          <input
            type="number"
            value={dpi}
            min="1"
            max="2400"
            required
            onChange={(e) => setDpi(Number(e.target.value))}
          />
        </label>
        <label>
          {t('Background')}{' '}
          <select value={bg} onChange={(e) => setBg(e.target.value)}>
            {['Paper', 'White', 'Transparent', 'Custom'].map((n) => (
              <option key={n} value={n}>
                {t(n)}
              </option>
            ))}
          </select>
        </label>
        {bg === 'Custom' && (
          <input
            type="color"
            aria-label={t('Paper color')}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
        )}
        <label>
          <input
            type="checkbox"
            checked={template}
            onChange={(e) => setTemplate(e.target.checked)}
          />
          {t('Illustration layers')}{' '}
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="button" onClick={close}>
          {t('Cancel')}{' '}
        </button>
        <button>{t('Create')}</button>
      </form>
    </div>
  )
}
export function ExportDialog({
  initial,
  doc,
  done,
  close,
}: {
  initial: ExportSettings
  doc: Drawing
  done: (s: ExportSettings) => void
  close: () => void
}) {
  const [s, set] = useState({ ...initial, selection: !!doc.selection && initial.selection })
  function update(p: Partial<ExportSettings>) {
    set({ ...s, ...p })
  }
  return (
    <div className="scrim">
      <form
        className="dialog"
        role="dialog"
        aria-label={t('Export image')}
        onSubmit={(e) => {
          e.preventDefault()
          done(s)
        }}
      >
        <h2>{t('Export as')}</h2>
        <label>
          {t('Format')}{' '}
          <select
            autoFocus
            value={s.format}
            onChange={(e) => update({ format: e.target.value as ExportSettings['format'] })}
          >
            {['png', 'jpg', 'webp', 'psd'].map((f) => (
              <option key={f} value={f}>
                {f.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        {s.format !== 'psd' && (
          <>
            <label>
              {t('Scale (%)')}{' '}
              <input
                type="number"
                required
                min="25"
                max="400"
                value={s.scale}
                onChange={(e) => update({ scale: Number(e.target.value) })}
              />
            </label>
            {s.format !== 'png' && (
              <label>
                {t('Quality (%)')}{' '}
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={s.quality}
                  onChange={(e) => update({ quality: Number(e.target.value) })}
                />
              </label>
            )}
            {s.format === 'webp' && (
              <label>
                <input
                  type="checkbox"
                  checked={s.lossless}
                  onChange={(e) => update({ lossless: e.target.checked })}
                />
                {t('Lossless')}{' '}
              </label>
            )}
            {s.format === 'jpg' && (
              <label>
                {t('Background')}{' '}
                <input
                  type="color"
                  value={s.matte}
                  onChange={(e) => update({ matte: e.target.value })}
                />
              </label>
            )}
            <label>
              <input
                type="checkbox"
                disabled={!doc.selection}
                checked={s.selection}
                onChange={(e) => update({ selection: e.target.checked })}
              />
              {t('Selection only')}{' '}
            </label>
            <label>
              <input
                type="checkbox"
                checked={s.trim}
                onChange={(e) => update({ trim: e.target.checked })}
              />
              {t('Trim transparent edges')}{' '}
            </label>
          </>
        )}
        <button type="button" onClick={close}>
          {t('Cancel')}{' '}
        </button>
        <button>{t('Export')}</button>
      </form>
    </div>
  )
}
