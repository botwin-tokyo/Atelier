import { expect, it } from 'vitest'
import { History } from '../../src/core/history/history'
import { Registry } from '../../src/core/commands/registry'
import type { Drawing } from '../../src/engine/document'

const doc = (revision: string): Drawing => ({
  revision,
  width: 10,
  height: 10,
  layers: [],
  active: 'ink',
})
it('coalesces opacity adjustments and preserves a saved undo boundary', () => {
  const h = new History(),
    a = doc('a'),
    b = doc('b'),
    c = doc('c'),
    d = doc('d')
  h.document(a, b, 'Opacity', 'opacity:ink')
  h.document(b, c, 'Opacity', 'opacity:ink')
  h.savePoint()
  h.document(c, d, 'Opacity', 'opacity:ink')
  expect(h.labels).toHaveLength(2)
  expect(h.travel(d, 'before')).toBe(c)
  expect(h.travel(c, 'before')).toBe(a)
  h.document(a, b, 'Rename')
  expect(h.redoLabel).toBeUndefined()
})
it('dispatches only enabled commands and isolates registry instances', () => {
  const r = new Registry(() => {}),
    other = new Registry(() => {})
  let calls = 0
  r.register('undo', 'Undo', () => calls++, 'Edit', 'Mod+z', false)
  expect(r.dispatch('Mod+z')).toBe(false)
  r.register('paint', 'Paint', () => calls++, 'Edit', 'b')
  expect(other.dispatch('b')).toBe(false)
  expect(r.dispatch('b')).toBe(true)
  expect(calls).toBe(1)
})

it('groups document edits and rolls back a failed transaction', async () => {
  const { Editor } = await import('../../src/engine/editor')
  const start = {
    ...doc('first'),
    layers: [{ id: 'ink', visible: true, locked: false } as Drawing['layers'][number]],
  }
  const editor = new Editor(start)
  editor.transaction('Protect layer', () => {
    editor.changeLayer('ink', { visible: false })
    editor.changeLayer('ink', { locked: true })
  })
  expect(editor.history.labels).toEqual(['Protect layer'])
  await editor.undo()
  expect(editor.getSnapshot()).toBe(start)
  expect(() =>
    editor.transaction('Failed edit', () => {
      editor.changeLayer('ink', { visible: false })
      throw Error('cancelled')
    }),
  ).toThrow('cancelled')
  expect(editor.getSnapshot()).toBe(start)
})
