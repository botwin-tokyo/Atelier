import { t } from '../../i18n/locale'
import { useRef, useState } from 'react'
import type { Editor } from '../../engine/editor'
import type { Registry } from '../../core/commands/registry'
import { FilterDialog } from '../FilterDialog'
import type { Effect } from '../../engine/filters/catalog'
import { filterPixels } from '../../engine/filters/apply'
import { KeymapDialog, type Bindings } from './KeymapDialog'
import readme from '../../../README.md?raw'

const userGuide = readme.split('\n## Drawing guide\n')[1]?.trim() || readme
type Dialog = 'history' | 'shortcuts' | 'info' | 'guide'
export function useCommandDialogs(editor: Editor, title: string) {
  const [dialog, open] = useState<Dialog | null>(null),
    [effect, filter] = useState<Effect | null>(null),
    [last, saveLast] = useState<{ effect: Effect; values: number[] } | null>(null)
  const [question, ask] = useState<{ label: string; initial: string } | null>(null),
    resolver = useRef<(s: string | null) => void>(() => {})
  const [bindings, save] = useState<Bindings>(() => {
    try {
      return JSON.parse(localStorage.getItem('atelier:keymap') ?? '{}')
    } catch {
      return {}
    }
  })
  const prompt = (label: string, initial: string) =>
    new Promise<string | null>((resolve) => {
      resolver.current = resolve
      ask({ label, initial })
    })
  const answer = (s: string | null) => {
    resolver.current(s)
    ask(null)
  }
  const close = () => {
    if (question) answer(null)
    else {
      open(null)
      filter(null)
    }
  }
  async function repeat() {
    if (!last) return
    const doc = editor.getSnapshot(),
      l = doc.layers.find((l) => l.id === doc.active)!
    const pixels = await filterPixels(doc, l, last.effect, last.values)
    if (editor.getSnapshot().revision !== doc.revision)
      throw Error('The layer changed while filtering.')
    editor.edit(last.effect, (d) => ({
      ...d,
      layers: d.layers.map((i) => (i.id === l.id ? { ...i, pixels } : i)),
    }))
  }
  async function jump(index: number) {
    while (editor.history.cursor > index && editor.canUndo) await editor.undo()
    while (editor.history.cursor < index && editor.canRedo) await editor.redo()
  }
  function render(registry: Registry) {
    const doc = editor.getSnapshot()
    return (
      <>
        {question && (
          <div className="scrim">
            <form
              className="dialog"
              role="dialog"
              aria-label={question.label}
              onSubmit={(e) => {
                e.preventDefault()
                answer(String(new FormData(e.currentTarget).get('value')))
              }}
            >
              <label>
                {question.label}
                <input autoFocus name="value" defaultValue={question.initial} />
              </label>
              <button type="button" onClick={() => answer(null)}>
                {t('Cancel')}{' '}
              </button>
              <button>{t('Apply')}</button>
            </form>
          </div>
        )}
        {effect && (
          <FilterDialog
            key={effect}
            editor={editor}
            effect={effect}
            close={close}
            applied={(values) => saveLast({ effect, values })}
          />
        )}
        {dialog === 'shortcuts' && (
          <KeymapDialog
            registry={registry}
            bindings={bindings}
            save={(map) => {
              save(map)
              localStorage.setItem('atelier:keymap', JSON.stringify(map))
            }}
            close={close}
          />
        )}
        {dialog === 'guide' && (
          <div className="scrim">
            <section className="dialog" role="dialog" aria-label={t('User guide')}>
              <h2>{t('User guide')}</h2>
              <pre className="offline-guide">{userGuide}</pre>
              <button autoFocus onClick={close}>
                {t('Close')}
              </button>
            </section>
          </div>
        )}
        {dialog === 'history' && (
          <div className="scrim">
            <section className="dialog" role="dialog" aria-label={t('History')}>
              <h2>{t('History')}</h2>
              <div className="shortcut-list">
                {['Initial state', ...editor.history.labels].map((label, index) => (
                  <button
                    key={index}
                    aria-pressed={editor.history.cursor === index}
                    onClick={() => void jump(index)}
                  >
                    {index}. {label}
                  </button>
                ))}
              </div>
              <button autoFocus onClick={close}>
                {t('Close')}{' '}
              </button>
            </section>
          </div>
        )}
        {dialog === 'info' && (
          <div className="scrim">
            <section className="dialog" role="dialog" aria-label={t('Document info')}>
              <h2>{title}</h2>
              <p>
                {doc.width} × {doc.height} {t('px ·')} {doc.dpi ?? 300} {t('dpi · RGB 8-bit')}{' '}
              </p>
              <p>
                {doc.layers.length} {t('layers ·')} {editor.history.cursor} {t('edits')}{' '}
              </p>
              <button autoFocus onClick={close}>
                {t('Close')}{' '}
              </button>
            </section>
          </div>
        )}
      </>
    )
  }
  return {
    bindings,
    prompt,
    filter,
    dialog: open,
    repeat,
    hasFilter: !!last,
    active: !!dialog || !!effect || !!question,
    close,
    render,
  }
}
