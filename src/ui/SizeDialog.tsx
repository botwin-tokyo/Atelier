import { t } from '../i18n/locale'
import { useState } from 'react'
import type { Editor } from '../engine/editor'
import { reframe, resample } from '../engine/tools/geometry'
export function SizeDialog({
  editor,
  initial,
  close,
}: {
  editor: Editor
  initial: 'canvas' | 'image'
  close: () => void
}) {
  const doc = editor.getSnapshot(),
    [mode, setMode] = useState(initial),
    [unit, setUnit] = useState('px'),
    [relative, setRelative] = useState(false),
    [anchor, setAnchor] = useState(4),
    [method, setMethod] = useState('Bicubic'),
    [error, setError] = useState('')
  const [width, setW] = useState(doc.width),
    [height, setH] = useState(doc.height)
  const factor = (u: string, axis: number) =>
    u === '%'
      ? axis / 100
      : u === 'in'
        ? (doc.dpi ?? 300)
        : u === 'cm'
          ? (doc.dpi ?? 300) / 2.54
          : 1
  const changeUnit = (u: string) => {
    setW(Number(((width * factor(unit, doc.width)) / factor(u, doc.width)).toFixed(3)))
    setH(Number(((height * factor(unit, doc.height)) / factor(u, doc.height)).toFixed(3)))
    setUnit(u)
  }
  return (
    <div className="scrim">
      <form
        className="dialog"
        role="dialog"
        aria-label={t(mode === 'canvas' ? 'Canvas size' : 'Image size')}
        onSubmit={(e) => {
          e.preventDefault()
          try {
            const w = Math.round(width * factor(unit, doc.width)) + (relative ? doc.width : 0),
              h = Math.round(height * factor(unit, doc.height)) + (relative ? doc.height : 0)
            if (![w, h].every((n) => Number.isInteger(n) && n > 0 && n <= 8192))
              throw Error('Choose dimensions between 1 and 8192 pixels.')
            editor.edit(mode === 'canvas' ? 'Canvas size' : 'Image size', (d) =>
              mode === 'canvas'
                ? reframe(d, {
                    w,
                    h,
                    x: Math.round(((doc.width - w) * (anchor % 3)) / 2),
                    y: Math.round(((doc.height - h) * Math.floor(anchor / 3)) / 2),
                  })
                : resample(d, w, h, method !== 'Nearest', method === 'Bicubic' ? 'high' : 'low'),
            )
            close()
          } catch (e) {
            setError(String(e))
          }
        }}
      >
        <h2>{t(mode === 'canvas' ? 'Canvas size' : 'Image size')}</h2>
        <label>
          {t('Operation')}{' '}
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="canvas">{t('Resize canvas')}</option>
            <option value="image">{t('Resample image')}</option>
          </select>
        </label>
        <label>
          {t('Width')}{' '}
          <input
            autoFocus
            type="number"
            step="any"
            value={width}
            onChange={(e) => setW(Number(e.target.value))}
          />
        </label>
        <label>
          {t('Height')}{' '}
          <input
            type="number"
            step="any"
            value={height}
            onChange={(e) => setH(Number(e.target.value))}
          />
        </label>
        <label>
          {t('Units')}{' '}
          <select value={unit} onChange={(e) => changeUnit(e.target.value)}>
            {['px', '%', 'in', 'cm'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={relative}
            onChange={(e) => {
              setRelative(e.target.checked)
              const sign = e.target.checked ? -1 : 1
              setW(width + (sign * doc.width) / factor(unit, doc.width))
              setH(height + (sign * doc.height) / factor(unit, doc.height))
            }}
          />
          {t('Relative')}{' '}
        </label>
        {mode === 'canvas' ? (
          <fieldset className="anchor-grid">
            <legend>{t('Anchor')}</legend>
            {['↖', '↑', '↗', '←', '•', '→', '↙', '↓', '↘'].map((arrow, i) => (
              <button
                type="button"
                key={i}
                aria-label={
                  'Anchor ' +
                  [
                    'top left',
                    'top center',
                    'top right',
                    'middle left',
                    'center',
                    'middle right',
                    'bottom left',
                    'bottom center',
                    'bottom right',
                  ][i]
                }
                aria-pressed={anchor === i}
                onClick={() => setAnchor(i)}
              >
                {arrow}
              </button>
            ))}
          </fieldset>
        ) : (
          <label>
            {t('Interpolation')}{' '}
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              {['Nearest', 'Bilinear', 'Bicubic'].map((n) => (
                <option key={n} value={n}>
                  {t(n)}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button type="button" onClick={close}>
          {t('Cancel')}{' '}
        </button>
        <button>{t('Apply')}</button>
      </form>
    </div>
  )
}
