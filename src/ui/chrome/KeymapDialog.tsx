import { t } from '../../i18n/locale'
import { useState } from 'react'
import { keyChord, type Registry } from '../../core/commands/registry'
import { output, pickExtensions } from '../../io/platform'
export type Bindings = Record<string, string>
export function KeymapDialog({
  registry,
  bindings,
  save,
  close,
}: {
  registry: Registry
  bindings: Bindings
  save: (v: Bindings) => void
  close: () => void
}) {
  const [query, search] = useState(''),
    [capture, setCapture] = useState(''),
    [warning, warn] = useState(''),
    [draft, setDraft] = useState(bindings)
  const [twoStep, double] = useState(false),
    [first, part] = useState('')
  const commands = registry.list()
  function validate(map: Bindings) {
    const used = new Map<string, string>()
    for (const c of commands) {
      const k = map[c.id] ?? c.defaultShortcut
      if (!k) continue
      if (used.has(k)) throw Error(k + ' is also bound to ' + used.get(k))
      used.set(k, c.label)
    }
  }
  return (
    <div className="scrim">
      <section
        className="dialog keymap"
        role="dialog"
        aria-label={t('Keyboard shortcuts')}
        onKeyDown={(e) => {
          if (!capture) return
          e.stopPropagation()
          e.preventDefault()
          if (['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) return
          if (e.key === 'Escape') {
            setCapture('')
            return
          }
          const current = keyChord(e.nativeEvent)
          if (twoStep && !first && e.key !== 'Backspace') {
            part(current)
            return
          }
          const k = e.key === 'Backspace' ? '' : first ? first + ' ' + current : current
          part('')
          const next = { ...draft, [capture]: k }
          try {
            validate(next)
            setDraft(next)
            warn('')
            setCapture('')
          } catch (err) {
            warn(String(err))
          }
        }}
      >
        <h2>{t('Keyboard shortcuts')}</h2>
        <input
          autoFocus
          aria-label={t('Search shortcuts')}
          placeholder={t('Search commands')}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={twoStep}
            onChange={(e) => {
              double(e.target.checked)
              part('')
            }}
          />
          {t('Two-key sequence')}{' '}
        </label>
        <div className="shortcut-list">
          {commands
            .filter((c) => c.label.toLowerCase().includes(query.toLowerCase()))
            .map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  part('')
                  setCapture(c.id)
                }}
              >
                {c.label}{' '}
                <kbd>
                  {capture === c.id
                    ? first
                      ? first + ' …'
                      : 'Press keys…'
                    : (draft[c.id] ?? c.defaultShortcut ?? 'Unbound')}
                </kbd>
              </button>
            ))}
        </div>
        {warning && <p role="alert">{warning}</p>}
        <button
          onClick={() => {
            setDraft({})
            warn('')
          }}
        >
          {t('Reset defaults')}{' '}
        </button>
        <button
          onClick={async () => {
            try {
              const f = await pickExtensions(['json'])
              if (!f) return
              const data = JSON.parse(await f.file.text())
              if (
                !data ||
                Array.isArray(data) ||
                typeof data !== 'object' ||
                Object.values(data).some((v) => typeof v !== 'string')
              )
                throw Error('Invalid shortcut file.')
              validate(data)
              setDraft(data)
              warn('')
            } catch (e) {
              warn(String(e))
            }
          }}
        >
          {t('Import…')}{' '}
        </button>
        <button
          onClick={() =>
            void output(
              new Blob([JSON.stringify(draft, null, 2)]),
              'Atelier shortcuts.json',
              'json',
            ).catch((e) => warn(String(e)))
          }
        >
          {t('Export…')}{' '}
        </button>
        <button onClick={close}>{t('Cancel')}</button>
        <button
          onClick={() => {
            save(draft)
            close()
          }}
        >
          {t('Save')}{' '}
        </button>
      </section>
    </div>
  )
}
