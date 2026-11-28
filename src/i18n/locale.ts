import { useSettings } from '../core/preferences/settings'
import { japanese } from './ja'
export function t(english: string): string {
  if (useSettings.getState().language !== 'ja') return english
  if (english.startsWith('✓ ')) return '✓ ' + t(english.slice(2))
  if (japanese[english]) return japanese[english]
  const lower = english.toLowerCase()
  if (japanese[lower]) return japanese[lower]
  const suffix = english.endsWith('…') ? '…' : '',
    base = suffix ? english.slice(0, -1) : english
  if (japanese[base]) return japanese[base] + suffix
  return english
}
export const label = (en: string, ja: string) => {
  const language = useSettings.getState().language
  return language === 'en' ? en : language === 'ja' ? ja : en + ' / ' + ja
}
