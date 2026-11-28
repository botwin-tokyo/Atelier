import { t } from '../../i18n/locale'
import { useEffect, useState } from 'react'
import type { Brush } from '../../engine/brush'
import type { TextStyle } from '../../engine/tools/text'
import { NumberStepper } from '../primitives/NumberStepper'
import { FloodOptions } from './selection'
import { toolAction } from './canvasTools'
import { blends } from '../../engine/render/blends'
export function ToolOptions({
  brush: b,
  update,
  fit,
  actual,
  fill,
  rotate,
  flip,
}: {
  brush: Brush
  update: (p: Partial<Brush>) => void
  fit: () => void
  actual: () => void
  fill: () => void
  rotate: () => void
  flip: () => void
}) {
  const [fonts, setFonts] = useState([
    'Barlow Condensed',
    'Helvetica',
    'Times New Roman',
    'Georgia',
    'Courier New',
    'Hiragino Sans',
  ])
  useEffect(() => {
    if (b.tool !== 'text') return
    const lookup = (window as Window & { queryLocalFonts?: () => Promise<{ family: string }[]> })
      .queryLocalFonts
    if (lookup)
      void lookup()
        .then((list) =>
          setFonts((v) => Array.from(new Set([...v, ...list.map((f) => f.family)])).sort()),
        )
        .catch(() => {})
  }, [b.tool])
  const text = (patch: Partial<TextStyle>) => update({ textStyle: { ...b.textStyle, ...patch } })
  const flag = (label: string, checked: boolean, change: (v: boolean) => void) => (
    <label>
      <input type="checkbox" checked={checked} onChange={(e) => change(e.target.checked)} />
      {t(label)}
    </label>
  )
  const number = (
    label: string,
    value: number,
    max: number,
    change: (v: number) => void,
    min = 0,
  ) => <NumberStepper label={label} value={value} min={min} max={max} change={change} />
  const opacity = number(
    'Opacity',
    Math.round((b.opacity ?? 1) * 100),
    100,
    (n) => update({ opacity: n / 100 }),
    1,
  )
  const finish = (
    <>
      <button onClick={() => toolAction('commit')}>{t('Apply')}</button>
      <button onClick={() => toolAction('cancel')}>{t('Cancel')}</button>
    </>
  )
  switch (b.tool) {
    case 'rectangle':
    case 'ellipse':
      return (
        <>
          {flag('Filled', b.solid ?? false, (solid) => update({ solid }))}
          {number('Stroke width', b.size, 2000, (size) => update({ size }), 1)}
          {opacity}
        </>
      )
    case 'fill':
      return (
        <>
          <FloodOptions brush={b} update={update} />
          {number('Gap close', b.gap ?? 0, 10, (gap) => update({ gap }))}
          {number('Expand', b.expand ?? 0, 64, (expand) => update({ expand }))}
          {flag('Anti-alias', b.antialias ?? true, (antialias) => update({ antialias }))}
          {opacity}
        </>
      )
    case 'gradient':
      return (
        <>
          <label>
            {t('Gradient')}{' '}
            <select
              value={b.gradient ?? 'linear'}
              onChange={(e) => update({ gradient: e.target.value as Brush['gradient'] })}
            >
              {['linear', 'radial', 'angle', 'reflected', 'diamond'].map((n) => (
                <option key={n} value={n}>
                  {t(n)}
                </option>
              ))}
            </select>
          </label>
          {flag('To transparent', b.transparent ?? false, (transparent) => update({ transparent }))}
          {flag('Reverse', b.reverse ?? false, (reverse) => update({ reverse }))}
          {flag('Dither', b.dither ?? true, (dither) => update({ dither }))}
          {opacity}
          <label>
            {t('Blend')}{' '}
            <select
              value={b.blend ?? 'normal'}
              onChange={(e) => update({ blend: e.target.value as Brush['blend'] })}
            >
              {blends.map((v) => (
                <option key={v} value={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
        </>
      )
    case 'crop':
      return (
        <>
          <label>
            {t('Ratio')}{' '}
            <select
              value={
                b.marqueeStyle === 'ratio'
                  ? (b.shapeWidth ?? 1) + ':' + (b.shapeHeight ?? 1)
                  : 'Free'
              }
              onChange={(e) => {
                const [w, h] = e.target.value.split(':').map(Number)
                update({
                  marqueeStyle: w ? 'ratio' : 'normal',
                  shapeWidth: w || undefined,
                  shapeHeight: h || undefined,
                })
              }}
            >
              {['Free', '1:1', '4:3', '3:2', '16:9', '9:16'].map((v) => (
                <option key={v} value={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
          {number('Straighten', b.angle ?? 0, 180, (angle) => update({ angle }), -180)}
          {flag('Delete cropped pixels', b.trim ?? false, (trim) => update({ trim }))}
          {finish}
        </>
      )
    case 'move':
      return (
        <>
          {flag('Auto-select', b.autoSelect ?? false, (autoSelect) => update({ autoSelect }))}
          {flag('Show bounds', b.showBounds ?? false, (showBounds) => update({ showBounds }))}
          {(['left', 'center', 'right'] as const).map((n) => (
            <button
              key={n}
              onClick={() =>
                toolAction(('align-' + n) as 'align-left' | 'align-center' | 'align-right')
              }
            >
              {t('Align')} {n}
            </button>
          ))}
        </>
      )
    case 'transform':
      return finish
    case 'text':
      return (
        <>
          <label>
            {t('Font')}{' '}
            <select
              value={b.textStyle?.font ?? 'Barlow Condensed'}
              onChange={(e) => text({ font: e.target.value })}
            >
              {fonts.map((v) => (
                <option key={v} value={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
          {number('Type size', b.textStyle?.size ?? 48, 1000, (n) => text({ size: n }), 1)}
          {flag('Bold', b.textStyle?.bold ?? false, (bold) => text({ bold }))}
          {flag('Italic', b.textStyle?.italic ?? false, (italic) => text({ italic }))}
          {flag('Vertical', b.textStyle?.vertical ?? false, (vertical) => text({ vertical }))}
          <label>
            {t('Align')}{' '}
            <select
              value={b.textStyle?.align ?? 'left'}
              onChange={(e) => text({ align: e.target.value as TextStyle['align'] })}
            >
              {['left', 'center', 'right'].map((n) => (
                <option key={n} value={n}>
                  {t(n)}
                </option>
              ))}
            </select>
          </label>
          {number(
            'Leading %',
            Math.round((b.textStyle?.leading ?? 1.2) * 100),
            400,
            (n) => text({ leading: n / 100 }),
            20,
          )}
          {number('Tracking', b.textStyle?.tracking ?? 0, 100, (n) => text({ tracking: n }), -20)}
          <button onClick={() => toolAction('commit')}>{t('Apply')}</button>
        </>
      )
    case 'rotate':
      return (
        <>
          <button onClick={rotate}>{t('Reset rotation')}</button>
          <button onClick={flip}>{t('Flip horizontally')}</button>
        </>
      )
    case 'hand':
    case 'zoom':
      return (
        <>
          <button onClick={fit}>{t('Fit')}</button>
          <button onClick={fill}>{t('Fill')}</button>
          <button onClick={actual}>100%</button>
        </>
      )
    default:
      return null
  }
}
