export const penActions = {
  straight: 'Straight line (hold)',
  toggleEraser: 'Toggle drawing tool / eraser',
  undo: 'Undo',
  redo: 'Redo',
  brush: 'Brush',
  eraser: 'Eraser',
  eyedropper: 'Eyedropper',
  none: 'Unassigned',
} as const
export type PenAction = keyof typeof penActions
// A held barrel switch can appear in hundreds of consecutive input reports.
export function penButtonEdges(change: (index: 1 | 2, down: boolean) => void) {
  let previous = 0
  return (mask: number) => {
    const changed = mask ^ previous
    previous = mask
    if (changed & 1) change(1, !!(mask & 1))
    if (changed & 2) change(2, !!(mask & 2))
  }
}
