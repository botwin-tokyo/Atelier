import { invoke, isTauri } from '@tauri-apps/api/core'
const repository = __ATELIER_PUBLIC_REPOSITORY__
export const hasPublicRepository = Boolean(repository)
export async function openHelp(kind: 'guide' | 'issue' | 'releases') {
  if (!repository) return
  if (isTauri()) {
    await invoke('open_help', { kind })
    return
  }
  window.open(
    `https://github.com/${repository}` +
      { guide: '/blob/HEAD/README.md#drawing-guide', issue: '/issues/new', releases: '/releases' }[kind],
    '_blank',
    'noopener,noreferrer',
  )
}
export async function checkRelease(notify: (s: string) => void, hasUnsaved: () => boolean) {
  if (isTauri() && (await invoke<boolean>('update_configured'))) {
    const { check } = await import('@tauri-apps/plugin-updater')
    const { confirm } = await import('@tauri-apps/plugin-dialog')
    const update = await check()
    if (!update) {
      notify('Atelier is up to date.')
      return
    }
    try {
      if (hasUnsaved()) {
        notify('Save your open drawings before installing ' + update.version + '.')
        return
      }
      if (
        !(await confirm('Download and install Atelier ' + update.version + '?', {
          title: 'Atelier update',
        }))
      )
        return
      await update.download()
      if (hasUnsaved()) {
        notify('Save your open drawings and check again to install.')
        return
      }
      await update.install()
      notify('Update installed. Reopen Atelier to use it.')
    } finally {
      await update.close()
    }
    return
  }
  if (!repository) {
    notify('Updates are unconfigured for this build.')
    return
  }
  const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  if (response.status === 404) {
    notify('No public release is available.')
    return
  }
  if (!response.ok) throw Error('Release check failed (' + response.status + ').')
  const { tag_name: tag } = await response.json()
  notify('Installed ' + __ATELIER_VERSION__ + ' · Latest release ' + tag)
}
