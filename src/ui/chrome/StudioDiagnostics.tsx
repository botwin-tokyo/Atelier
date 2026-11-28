import { useEffect, useState } from 'react'
import type { Editor } from '../../engine/editor'
import { frameStats } from '../../engine/render/metrics'

const regions = ['.app-menu', '.options', '.rail', '.viewport', '.dock', '.studio-footer']
function cycleRegion(reverse: boolean) {
  const nodes = regions
    .map((selector) => document.querySelector<HTMLElement>(selector))
    .filter((n): n is HTMLElement => !!n?.getClientRects().length)
  const current = nodes.findIndex((n) => n.contains(document.activeElement))
  const next =
    nodes[
      (current < 0
        ? reverse
          ? nodes.length - 1
          : 0
        : current + (reverse ? nodes.length - 1 : 1)) % nodes.length
    ]
  const target =
    next?.querySelector<HTMLElement>(
      '.artboard, button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), select:not(:disabled)',
    ) ?? next?.querySelector<HTMLElement>('button')
  target?.focus()
}
export function StudioDiagnostics({ editor }: { editor: Editor }) {
  const [open, toggle] = useState(false)
  const [, refresh] = useState(0)
  useEffect(() => {
    performance.mark('atelier:interactive')
    function keyboard(e: KeyboardEvent) {
      if (document.querySelector('.studio[inert], [role="dialog"]')) return
      if (e.code === 'KeyP' && e.ctrlKey && e.shiftKey && e.altKey) toggle((v) => !v)
      else if (e.key === 'F6') cycleRegion(e.shiftKey)
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', keyboard, true)
    return () => window.removeEventListener('keydown', keyboard, true)
  }, [])
  useEffect(() => {
    if (!open) return
    const timer = setInterval(() => refresh((v) => v + 1), 350)
    return () => clearInterval(timer)
  }, [open])
  if (!open) return null
  const mb = (bytes: number) => (bytes / 1048576).toFixed(1) + ' MiB'
  return (
    <aside className="performance-panel" aria-label="Performance">
      <strong>Performance</strong>
      <div>
        {frameStats.fps.toFixed(0)} fps during redraw · {frameStats.ms.toFixed(1)} ms CPU submission
      </div>
      <div>
        {frameStats.tiles} cached tiles · {mb(frameStats.bytes)} estimated GPU textures
      </div>
      <div>{mb(editor.history.residentBytes)} resident pixel history</div>
    </aside>
  )
}
