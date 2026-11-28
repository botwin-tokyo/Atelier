import { useId, useRef, useState, useLayoutEffect, type ReactNode } from 'react'
import { configure, useSettings, type Panel } from '../../core/preferences/settings'
import { label } from '../../i18n/locale'
export function DockPanel({
  title,
  ja,
  children,
  className = '',
}: {
  title: string
  ja: string
  children: ReactNode
  className?: string
}) {
  const settings = useSettings(),
    panel = title as Panel,
    open = !settings.collapsed.includes(panel),
    height = settings.heights[panel]
  const start = useRef<{ y: number; height: number } | null>(null)
  const setOpen = (v: boolean) =>
    configure({
      collapsed: v ? settings.collapsed.filter((p) => p !== panel) : [...settings.collapsed, panel],
    })
  const element = useRef<HTMLElement>(null)
  const [actualHeight, setActualHeight] = useState(height ?? 60)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() =>
      setActualHeight(Math.round(element.current!.getBoundingClientRect().height)),
    )
    observer.observe(element.current!)
    return () => observer.disconnect()
  }, [])
  const id = useId()
  return (
    <section
      ref={element}
      data-panel={panel}
      className={open ? className : 'collapsed'}
      style={open && height ? { height, flex: 'none', overflow: 'auto' } : undefined}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/atelier-panel')) e.preventDefault()
      }}
      onDrop={(e) => {
        const from = e.dataTransfer.getData('application/atelier-panel') as Panel
        if (!settings.order.includes(from) || from === panel) return
        e.preventDefault()
        const order = settings.order.filter((p) => p !== from)
        order.splice(order.indexOf(panel), 0, from)
        configure({ order })
      }}
    >
      <h2 draggable onDragStart={(e) => e.dataTransfer.setData('application/atelier-panel', panel)}>
        <button aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
          {label(title, ja)}
        </button>
      </h2>
      <div id={id} hidden={!open} className="panel-body">
        {children}
      </div>
      {open && (
        <div
          className="panel-resize"
          role="separator"
          aria-label={title + ' height'}
          tabIndex={0}
          aria-orientation="horizontal"
          aria-valuenow={actualHeight}
          aria-valuemin={60}
          aria-valuemax={Math.max(window.innerHeight, height ?? 0)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              configure({
                heights: {
                  ...settings.heights,
                  [panel]: Math.max(
                    60,
                    (height ?? e.currentTarget.parentElement!.offsetHeight) +
                      (e.key === 'ArrowDown' ? 10 : -10),
                  ),
                },
              })
            }
          }}
          onDoubleClick={() => {
            const heights = { ...settings.heights }
            delete heights[panel]
            configure({ heights })
          }}
          onPointerDown={(e) => {
            start.current = { y: e.clientY, height: e.currentTarget.parentElement!.offsetHeight }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (start.current)
              configure({
                heights: {
                  ...settings.heights,
                  [panel]: Math.max(
                    60,
                    Math.min(700, start.current.height + e.clientY - start.current.y),
                  ),
                },
              })
          }}
          onLostPointerCapture={() => {
            start.current = null
          }}
        />
      )}
    </section>
  )
}
