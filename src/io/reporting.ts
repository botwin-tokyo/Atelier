import { useSettings } from '../core/preferences/settings'
const dsn = import.meta.env.VITE_SENTRY_DSN
export const reportingAvailable = Boolean(dsn)

export function configureReporting() {
  if (!dsn) return
  let generation = 0
  let stop = () => {}
  async function update(enabled: boolean) {
    const request = ++generation
    stop()
    if (!enabled) return
    const { BrowserClient, defaultStackParser, makeFetchTransport } =
      await import('@sentry/browser')
    if (request !== generation) return
    const client = new BrowserClient({
      dsn,
      transport: makeFetchTransport,
      stackParser: defaultStackParser,
      integrations: [],
      release: __ATELIER_VERSION__,
      sendClientReports: false,
    })
    client.init()
    const error = (event: ErrorEvent) =>
      client.captureEvent({
        level: 'error',
        message: 'Uncaught application error',
        tags: { line: event.lineno, column: event.colno },
      })
    const rejection = () =>
      client.captureEvent({ level: 'error', message: 'Unhandled application rejection' })
    window.addEventListener('error', error)
    window.addEventListener('unhandledrejection', rejection)
    stop = () => {
      window.removeEventListener('error', error)
      window.removeEventListener('unhandledrejection', rejection)
      void client.close()
      stop = () => {}
    }
  }
  void update(useSettings.getState().reportCrashes)
  useSettings.subscribe((s, prev) => {
    if (s.reportCrashes !== prev.reportCrashes) void update(s.reportCrashes)
  })
}
