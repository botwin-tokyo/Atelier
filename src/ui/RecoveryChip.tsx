import { t } from '../i18n/locale'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isDirty, type Workspace, type Session } from '../core/documents/workspace'
import { writeSnapshot, setSnapshot } from '../io/recovery'
export interface RecoveryStatus {
  revision?: string
  last?: number
  next: number
  writing?: boolean
  error?: string
}
export function recoveryInterval() {
  const setting = localStorage.getItem('atelier:recoveryMinutes')
  return Math.max(0, Number(setting ?? 5)) * 60000
}
export function useRecovery(workspace: Workspace, ready: { current: boolean }) {
  const records = useRef(new Map<string, RecoveryStatus>()),
    epochs = useRef(new Map<string, number>()),
    writing = useRef(new Set<string>()),
    mounted = useRef(true)
  const [, update] = useState(0),
    refresh = () => {
      if (mounted.current) update((n) => n + 1)
    }
  const clear = useCallback(async (id: string) => {
    epochs.current.set(id, (epochs.current.get(id) ?? 0) + 1)
    records.current.delete(id)
    await setSnapshot(id)
    refresh()
  }, [])
  function status(s: Session) {
    let row = records.current.get(s.id)
    if (!row) {
      row = { next: Date.now() + recoveryInterval() }
      records.current.set(s.id, row)
    }
    return row
  }
  const save = useCallback(
    async (s: Session) => {
      if (writing.current.has(s.id) || s.editor.painting || !ready.current) return
      const row = status(s),
        d = s.editor.getSnapshot(),
        epoch = epochs.current.get(s.id)
      const valid = () => !!workspace.find(s.id) && epochs.current.get(s.id) === epoch
      row.writing = true
      row.error = undefined
      writing.current.add(s.id)
      refresh()
      try {
        if ((await writeSnapshot(s.id, s.name, d, valid)) && valid()) {
          row.revision = d.revision
          row.last = Date.now()
        }
      } catch (e) {
        row.error = String(e)
      } finally {
        row.writing = false
        row.next = Date.now() + recoveryInterval()
        writing.current.delete(s.id)
        refresh()
      }
    },
    [workspace, ready],
  )
  useEffect(() => {
    mounted.current = true
    let interval = recoveryInterval()
    const timer = setInterval(() => {
      const ms = recoveryInterval(),
        now = Date.now()
      for (const s of workspace.store.getState().tabs) {
        const row = status(s)
        if (interval !== ms) row.next = now + ms
        if (!isDirty(s)) {
          if (row.revision && !row.writing) void clear(s.id).catch(() => {})
          else row.next = now + ms
          continue
        }
        if (
          ms &&
          ready.current &&
          !s.editor.painting &&
          row.revision !== s.editor.getSnapshot().revision &&
          now >= row.next
        )
          void save(s)
      }
      interval = ms
    }, 1000)
    return () => {
      mounted.current = false
      clearInterval(timer)
    }
  }, [workspace, ready, save, clear])
  return { clear, save, status }
}
export function RecoveryChip({
  row,
  session,
  retry,
}: {
  row: RecoveryStatus
  session: Session
  retry: () => void
}) {
  const [, tick] = useState(0)
  const pending = isDirty(session) && row.revision !== session.editor.getSnapshot().revision
  useEffect(() => {
    if (!pending) return
    const t = setInterval(() => tick((v) => v + 1), 1000)
    return () => clearInterval(t)
  }, [pending])
  const left = Math.max(0, Math.ceil((row.next - Date.now()) / 1000)),
    off = !recoveryInterval()
  const text = row.writing
    ? 'Saving…'
    : row.error
      ? 'Recovery failed'
      : off
        ? 'Auto Save Off'
        : pending
          ? t('Auto Save') + ' ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
          : 'Recovery current'
  return (
    <button
      className={'recovery-chip ' + (row.error ? 'error' : pending && !off ? 'pending' : '')}
      title={
        row.error ??
        (row.last
          ? 'Last recovery ' + new Date(row.last).toLocaleTimeString()
          : 'Write recovery snapshot')
      }
      onClick={retry}
    >
      {t(text)}
    </button>
  )
}
