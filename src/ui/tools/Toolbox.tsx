import { t } from '../../i18n/locale'
import { useEffect, useRef, useState } from 'react'
import {
  Brush,
  Move,
  Scaling,
  Crop,
  PaintBucket,
  Blend,
  Type,
  ZoomIn,
  RotateCw,
  Square,
  Circle,
  Eraser,
  Pipette,
  SquareDashed,
  CircleDashed,
  Lasso,
  Pentagon,
  WandSparkles,
  Hand,
  ImagePlus,
  Scan,
  type LucideIcon,
} from 'lucide-react'
import type { Tool } from '../../engine/brush'
import { ColorPair } from '../ColorPanel'
interface Item {
  id: Tool
  name: string
  ja: string
  key: string
  icon: LucideIcon
}
const groups: Item[][] = [
  [
    { id: 'move', name: 'Move', ja: '移動', key: 'V', icon: Move },
    { id: 'transform', name: 'Free transform', ja: '自由変形', key: '⌘T', icon: Scaling },
  ],
  [
    { id: 'marquee', name: 'Rectangular marquee', ja: '矩形選択', key: 'M', icon: SquareDashed },
    {
      id: 'ellipse-select',
      name: 'Elliptical marquee',
      ja: '楕円選択',
      key: '⇧M',
      icon: CircleDashed,
    },
  ],
  [
    { id: 'lasso', name: 'Lasso', ja: '投げなわ', key: 'L', icon: Lasso },
    { id: 'polygon', name: 'Polygonal lasso', ja: '多角形選択', key: '⇧L', icon: Pentagon },
  ],
  [{ id: 'wand', name: 'Magic wand', ja: '自動選択', key: 'W', icon: WandSparkles }],
  [{ id: 'crop', name: 'Crop', ja: '切り抜き', key: 'C', icon: Crop }],
  [{ id: 'brush', name: 'Brush', ja: 'ブラシ', key: 'B', icon: Brush }],
  [{ id: 'eraser', name: 'Eraser', ja: '消しゴム', key: 'E', icon: Eraser }],
  [
    { id: 'fill', name: 'Bucket fill', ja: '塗りつぶし', key: 'G', icon: PaintBucket },
    { id: 'gradient', name: 'Gradient', ja: 'グラデーション', key: '⇧G', icon: Blend },
  ],
  [
    { id: 'rectangle', name: 'Rectangle', ja: '長方形', key: 'U', icon: Square },
    { id: 'ellipse', name: 'Ellipse', ja: '楕円', key: '⇧U', icon: Circle },
  ],
  [{ id: 'text', name: 'Text', ja: '文字', key: 'T', icon: Type }],
  [{ id: 'eyedropper', name: 'Eyedropper', ja: 'スポイト', key: 'I', icon: Pipette }],
  [{ id: 'hand', name: 'Hand', ja: '手のひら', key: 'H', icon: Hand }],
  [
    { id: 'zoom', name: 'Zoom', ja: 'ズーム', key: 'Z', icon: ZoomIn },
    { id: 'rotate', name: 'Rotate', ja: '回転', key: 'R', icon: RotateCw },
  ],
]
export const toolInfo = (id: Tool) => groups.flat().find((t) => t.id === id)
export function Toolbox({
  tool,
  pick,
  fit,
  actual,
  importLayer,
}: {
  tool: Tool
  pick: (id: Tool) => void
  fit: () => void
  actual: () => void
  importLayer: () => void
}) {
  const [flyout, open] = useState<{ index: number; x: number; y: number } | null>(null),
    [recent, remember] = useState<Record<number, Tool>>({})
  const [focusIndex, setFocusIndex] = useState(
    Math.max(
      0,
      groups.findIndex((g) => g.some((i) => i.id === tool)),
    ),
  )
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    held = useRef(false),
    rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!rail.current?.contains(e.target as Node)) open(null)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => {
      clearTimeout(timer.current)
      document.removeEventListener('pointerdown', outside, true)
    }
  }, [])
  function show(index: number, el: HTMLElement) {
    const r = el.getBoundingClientRect()
    open({ index, x: r.right + 4, y: r.top })
  }
  return (
    <div
      className="rail"
      role="toolbar"
      aria-orientation="vertical"
      aria-label={t('Toolbox')}
      ref={rail}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && flyout) {
          rail.current
            ?.querySelector<HTMLButtonElement>('[data-index="' + flyout.index + '"]')
            ?.focus()
          open(null)
        }
        if (
          !flyout &&
          ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) &&
          (e.target as HTMLElement).hasAttribute('data-index')
        ) {
          const index =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? groups.length - 1
                : (focusIndex + (e.key === 'ArrowUp' ? groups.length - 1 : 1)) % groups.length
          e.preventDefault()
          rail.current?.querySelector<HTMLButtonElement>('[data-index="' + index + '"]')?.focus()
        }
      }}
    >
      {groups.map((items, index) => {
        const active =
            items.find((t) => t.id === tool) ??
            items.find((t) => t.id === recent[index]) ??
            items[0],
          Icon = active.icon
        return (
          <button
            key={items[0].id}
            data-index={index}
            tabIndex={index === focusIndex ? 0 : -1}
            onFocus={() => setFocusIndex(index)}
            className={items.length > 1 ? 'subtools' : ''}
            title={active.name + ' (' + active.key + ')'}
            aria-label={t(active.name)}
            aria-pressed={tool === active.id}
            aria-haspopup={items.length > 1 ? 'menu' : undefined}
            onContextMenu={(e) => {
              if (items.length > 1) {
                e.preventDefault()
                show(index, e.currentTarget)
              }
            }}
            onPointerDown={(e) => {
              held.current = false
              if (items.length > 1) {
                const btn = e.currentTarget
                timer.current = setTimeout(() => {
                  held.current = true
                  show(index, btn)
                }, 400)
              }
            }}
            onPointerUp={() => clearTimeout(timer.current)}
            onPointerCancel={() => clearTimeout(timer.current)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' && items.length > 1) {
                e.preventDefault()
                show(index, e.currentTarget)
              }
            }}
            onClick={() => {
              if (!held.current) {
                pick(active.id)
                open(null)
              }
            }}
            onDoubleClick={() => {
              if (active.id === 'hand') fit()
              else if (active.id === 'zoom') actual()
            }}
          >
            <Icon />
          </button>
        )
      })}
      {flyout && (
        <div className="tool-flyout" role="menu" style={{ top: flyout.y, left: flyout.x }}>
          {groups[flyout.index].map((t, i) => (
            <button
              role="menuitem"
              autoFocus={i === 0}
              key={t.id}
              onClick={() => {
                pick(t.id)
                remember({ ...recent, [flyout.index]: t.id })
                open(null)
              }}
            >
              <t.icon />
              {toolInfo(t.id)?.ja && document.documentElement.lang === 'ja' ? t.ja : t.name}
            </button>
          ))}
        </div>
      )}
      <hr />
      <button title={t('Import as layer')} onClick={importLayer}>
        <ImagePlus />
      </button>
      <button title={t('Fit to window')} onClick={fit}>
        <Scan />
      </button>
      <div className="rail-bottom">
        <ColorPair />
      </div>
    </div>
  )
}
