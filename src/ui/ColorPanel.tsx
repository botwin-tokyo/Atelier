import { t } from '../i18n/locale'
import { useState } from 'react'
import { HsvWheel } from './HsvWheel'
import { NumberStepper } from './primitives/NumberStepper'
import { setColor, useColors, palette, defaults, swap, reset } from '../engine/color/store'
import { toHex, rgb, hexRGB } from '../engine/color/model'
import { encodePalette, decodePalette, type PaletteFormat } from '../io/palette'
import { output, pickExtensions } from '../io/platform'
export function ColorPanel() {
  const { fg, palette: colors, recent } = useColors(),
    [menu, setMenu] = useState<number | null>(null),
    [format, setFormat] = useState<PaletteFormat>('gpl'),
    [error, setError] = useState('')
  async function exchange(read: boolean) {
    try {
      if (read) {
        const f = await pickExtensions(['gpl', 'ase', 'aco'])
        if (f) palette(await decodePalette(f.file, f.name.split('.').pop()!.toLowerCase()))
      } else await output(encodePalette(colors, format), 'Atelier palette.' + format, format)
      setError('')
      setMenu(null)
    } catch (e) {
      setError(String(e))
    }
  }
  return (
    <div className="colors">
      <HsvWheel color={fg} change={setColor} />
      <div className="color-values">
        {(['h', 's', 'v'] as const).map((k) => (
          <NumberStepper
            key={k}
            label={k.toUpperCase()}
            min={k === 'h' ? -1 : 0}
            max={k === 'h' ? 360 : 100}
            value={Math.round(k === 'h' ? fg.h : fg[k] * 100)}
            unit={k === 'h' ? '°' : '%'}
            change={(v) => setColor({ ...fg, [k]: k === 'h' ? (v + 360) % 360 : v / 100 })}
          />
        ))}
        <div className="swatches">
          {colors.map((c, i) => (
            <button
              key={i}
              title={c}
              aria-label={'Use ' + c}
              style={{ background: c }}
              onClick={(e) => setColor(c, e.altKey ? 'bg' : 'fg')}
              onContextMenu={(e) => {
                e.preventDefault()
                setMenu(i)
              }}
            />
          ))}
        </div>
        <div className="swatches" role="group" aria-label={t('Recent colors')}>
          {recent.map((c) => (
            <button
              key={c}
              title={c}
              style={{ background: c }}
              onClick={(e) => setColor(c, e.altKey ? 'bg' : 'fg')}
            />
          ))}
        </div>
        <button
          className="hex"
          aria-expanded={menu !== null}
          onClick={() => setMenu(menu === null ? -1 : null)}
        >
          {toHex(fg).toUpperCase()} ▾
        </button>
      </div>
      {menu !== null && (
        <div className="palette-pop">
          <button
            onClick={() => {
              palette([...colors, toHex(fg)])
              setMenu(null)
            }}
          >
            {t('Add current')}{' '}
          </button>
          {menu >= 0 && (
            <>
              <button
                onClick={() => {
                  palette(colors.map((v, i) => (i === menu ? toHex(fg) : v)))
                  setMenu(null)
                }}
              >
                {t('Replace swatch')}{' '}
              </button>
              <button
                onClick={() => {
                  palette(colors.filter((_, i) => i !== menu))
                  setMenu(null)
                }}
              >
                {t('Delete swatch')}{' '}
              </button>
            </>
          )}
          <button
            onClick={() => {
              palette(defaults)
              setMenu(null)
            }}
          >
            {t('Reset palette')}{' '}
          </button>
          <button onClick={() => void exchange(true)}>{t('Import palette…')}</button>
          <select
            aria-label={t('Palette format')}
            value={format}
            onChange={(e) => setFormat(e.target.value as PaletteFormat)}
          >
            {['gpl', 'ase', 'aco'].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <button onClick={() => void exchange(false)}>{t('Export palette…')}</button>
          <button onClick={() => setMenu(null)}>{t('Close')}</button>
          {error && <span role="alert">{error}</span>}
        </div>
      )}
    </div>
  )
}
export function ColorPair() {
  const colors = useColors(),
    [target, setTarget] = useState<'fg' | 'bg' | null>(null),
    [hex, setHex] = useState('')
  const current = target ? colors[target] : colors.fg
  const choose = (which: 'fg' | 'bg') => {
    setTarget(which)
    setHex(toHex(colors[which]))
  }
  return (
    <div className="color-pair">
      {(['fg', 'bg'] as const).map((k) => (
        <button
          key={k}
          title={k === 'fg' ? 'Foreground color' : 'Background color'}
          style={{ background: toHex(colors[k]) }}
          onClick={() => choose(k)}
        />
      ))}
      <button title={t('Swap colors (X)')} onClick={swap}>
        ⇄
      </button>
      <button title={t('Reset colors (D)')} onClick={reset}>
        ◩
      </button>
      {target && (
        <div className="scrim">
          <section
            role="dialog"
            aria-label={t('Edit color')}
            className="dialog"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setTarget(null)
            }}
          >
            <h2>
              {target === 'fg' ? 'Foreground' : 'Background'} {t('color')}
            </h2>
            <div className="colors">
              <HsvWheel
                color={current}
                change={(c) => {
                  setColor(c, target)
                  setHex(toHex(c))
                }}
              />
              <div>
                <label>
                  {t('Hex')}{' '}
                  <input
                    autoFocus
                    aria-label={t('Hex color')}
                    value={hex}
                    onChange={(e) => {
                      const v = e.target.value
                      setHex(v)
                      if (/^#[a-f0-9]{6}$/i.test(v)) setColor(v, target)
                    }}
                  />
                </label>
                {rgb(toHex(current)).map((n, i) => (
                  <NumberStepper
                    key={i}
                    label={['R', 'G', 'B'][i]}
                    min={0}
                    max={255}
                    value={n}
                    change={(v) => {
                      const values = rgb(toHex(current))
                      values[i] = v
                      const c = hexRGB(values)
                      setColor(c, target)
                      setHex(c)
                    }}
                  />
                ))}
              </div>
            </div>
            <button onClick={() => setTarget(null)}>{t('Done')}</button>
          </section>
        </div>
      )}
    </div>
  )
}
