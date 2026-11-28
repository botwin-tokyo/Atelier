import { t } from '../i18n/locale'
import { useEffect, useRef, useState } from 'react'
import type { Blend } from '../engine/render/blends'
const groups: Blend[][] = [
  ['normal'],
  ['darken', 'multiply', 'color-burn'],
  ['lighten', 'screen', 'color-dodge', 'lighter'],
  ['overlay', 'soft-light', 'hard-light'],
  ['difference', 'exclusion'],
  ['hue', 'saturation', 'color', 'luminosity'],
]
const name = (b: Blend) =>
  b === 'lighter' ? 'Add' : b[0].toUpperCase() + b.slice(1).replace('-', ' ')
export function BlendMenu({
  value,
  commit,
  preview,
}: {
  value: Blend
  commit: (b: Blend) => void
  preview: (b?: Blend) => void
}) {
  const [open, setOpen] = useState(false),
    root = useRef<HTMLDivElement>(null)
  const callback = useRef(preview)
  callback.current = preview
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      callback.current()
    }
  }, [open])
  return (
    <div
      className="blend-menu"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          if (!open) {
            setOpen(true)
            return
          }
          const items = Array.from(
            root.current!.querySelectorAll<HTMLButtonElement>('[role=option]'),
          )
          items[
            (items.indexOf(document.activeElement as HTMLButtonElement) +
              (e.key === 'ArrowDown' ? 1 : -1) +
              items.length) %
              items.length
          ]?.focus()
        }
      }}
    >
      <button
        aria-label={t('Layer blend mode') + ' · ' + name(value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {name(value)} ▾
      </button>
      {open && (
        <div className="blend-list" role="listbox" aria-label={t('Blend modes')}>
          {groups.map((group) => (
            <div role="group" key={group[0]}>
              {group.map((b) => (
                <button
                  key={b}
                  role="option"
                  aria-selected={value === b}
                  onPointerEnter={() => preview(b)}
                  onFocus={() => preview(b)}
                  onClick={() => {
                    preview()
                    commit(b)
                    setOpen(false)
                  }}
                >
                  {name(b)}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
