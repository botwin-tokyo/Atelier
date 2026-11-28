import { penActions, type PenAction } from '../input/penButtons'
import { brushPressure } from '../input/pressure'
import { t } from '../i18n/locale'
import { reportingAvailable } from '../io/reporting'
import { useState } from 'react'
import { configure, useSettings, type Settings } from '../core/preferences/settings'
export function Preferences({ close, shortcuts }: { close: () => void; shortcuts: () => void }) {
  const s = useSettings(),
    [tab, select] = useState('General')
  function number(k: keyof Settings, name: string, min: number, max: number, step = 1) {
    return (
      <label>
        {t(name)}
        <input
          aria-label={t(name)}
          type="number"
          min={min}
          max={max}
          step={step}
          value={Number(s[k])}
          onChange={(e) => {
            if (e.target.value !== '')
              configure({ [k]: Math.max(min, Math.min(max, Number(e.target.value))) })
          }}
        />
      </label>
    )
  }
  function flag(k: keyof Settings, name: string) {
    return (
      <label>
        <input
          type="checkbox"
          checked={Boolean(s[k])}
          onChange={(e) => configure({ [k]: e.target.checked })}
        />
        {t(name)}
      </label>
    )
  }
  function color(k: keyof Settings, name: string) {
    return (
      <label>
        {t(name)}
        <input
          type="color"
          value={String(s[k])}
          onChange={(e) => configure({ [k]: e.target.value })}
        />
      </label>
    )
  }
  const renderer = document.querySelector<HTMLCanvasElement>('.projection')?.getContext('webgl2'),
    extension = renderer?.getExtension('WEBGL_debug_renderer_info')
  return (
    <div className="scrim">
      <section className="dialog preferences" role="dialog" aria-label={t('Preferences')}>
        <h2>{t('Preferences')}</h2>
        <div role="tablist">
          {['General', 'Canvas', 'Input', 'Performance', 'Shortcuts'].map((v) => (
            <button role="tab" key={v} aria-selected={tab === v} onClick={() => select(v)}>
              {t(v)}
            </button>
          ))}
        </div>
        <div role="tabpanel">
          {tab === 'General' && (
            <>
              <label>
                {t('Language')}
                <select
                  aria-label={t('Language')}
                  value={s.language}
                  onChange={(e) => configure({ language: e.target.value as Settings['language'] })}
                >
                  <option value="bilingual">{t('English / 日本語')}</option>
                  <option value="en">{t('English')}</option>
                  <option value="ja">日本語</option>
                </select>
              </label>
              {number('scale', 'UI scale (%)', 90, 150, 5)}
              {number('recoveryMinutes', 'Recovery interval (minutes, 0 = off)', 0, 60)}
              {number('historySteps', 'History steps', 1, 500)}
              {number('historyMB', 'History memory (MB)', 32, 2048, 16)}
              {reportingAvailable && flag('reportCrashes', 'Send anonymous crash reports')}
              {flag('dockLeft', 'Dock on left')}
              {flag('globalTools', 'Share tool options across tabs')}
            </>
          )}
          {tab === 'Canvas' && (
            <>
              {color('pasteboard', 'Pasteboard')}
              {number('checkerSize', 'Checker size', 2, 64)}
              {color('checkerLight', 'Light checker')}
              {color('checkerDark', 'Dark checker')}
              <label>
                {t('Brush cursor')}
                <select
                  value={s.cursor}
                  onChange={(e) => configure({ cursor: e.target.value as Settings['cursor'] })}
                >
                  {['outline', 'crosshair', 'both'].map((v) => (
                    <option value={v} key={v}>
                      {t(v)}
                    </option>
                  ))}
                </select>
              </label>
              {number('gridThreshold', 'Pixel grid zoom threshold', 2, 64)}
            </>
          )}
          {tab === 'Input' && (
            <>
              {(['penButton1', 'penButton2'] as const).map((key, i) => (
                <label key={key}>
                  {i === 0 ? t('Pen button 1') : t('Pen button 2')}
                  <select
                    value={s[key]}
                    onChange={(e) => configure({ [key]: e.target.value as PenAction })}
                  >
                    {Object.entries(penActions).map(([id, name]) => (
                      <option key={id} value={id}>
                        {t(name)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <label>
                {t('ViewSonic tip pressure response')}
                <input
                  type="range"
                  min=".2"
                  max="2.5"
                  step=".05"
                  value={s.pressure}
                  onChange={(e) => configure({ pressure: Number(e.target.value) })}
                />
              </label>
              <svg width="180" height="56" aria-label={t('Pressure response curve')}>
                <path
                  fill="none"
                  stroke="currentColor"
                  d={
                    'M' +
                    Array.from(
                      { length: 51 },
                      (_, i) =>
                        i * 3.5 +
                        ' ' +
                        (54 - 52 * brushPressure(i / 50, s.pressure, s.fullForce, s.minimumWidth)),
                    ).join('L')
                  }
                />
              </svg>
              <label>
                {t('Mouse pressure')}
                <select
                  value={s.mousePressure}
                  onChange={(e) => configure({ mousePressure: Number(e.target.value) })}
                >
                  <option value={1}>100%</option>
                  <option value={0.5}>50%</option>
                </select>
              </label>
              {flag('wheelZoom', 'Wheel zooms canvas')}
              {flag('palm', 'Reject touch while drawing')}
              {flag('eraser', 'Use pen eraser end')}
            </>
          )}
          {tab === 'Performance' && (
            <>
              <p>
                {extension
                  ? String(renderer?.getParameter(extension.UNMASKED_RENDERER_WEBGL))
                  : renderer
                    ? 'WebGL2'
                    : 'Canvas2D'}
              </p>
              {number('tileCache', 'GPU tile cache', 32, 1024, 16)}
              {flag('reducedMotion', 'Reduce motion')}
            </>
          )}
          {tab === 'Shortcuts' && <button onClick={shortcuts}>{t('Keyboard shortcuts…')}</button>}
        </div>
        <button onClick={close}>{t('Done')}</button>
      </section>
    </div>
  )
}
