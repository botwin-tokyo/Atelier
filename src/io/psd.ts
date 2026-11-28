import type { Psd, Layer as PsdLayer, BlendMode, PixelData } from 'ag-psd'
import { newDrawing, layer, flatten, surface, type Drawing, type Layer } from '../engine/document'
import { blends, type Blend } from '../engine/render/blends'
import { Raster } from '../engine/render/raster'
import { rgb, hexRGB } from '../engine/color/model'
function worker<T>(data: unknown, transfer: Transferable[]) {
  const w = new Worker(new URL('./psd.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<T>((resolve, reject) => {
    w.onmessage = (e) => {
      w.terminate()
      if (e.data.error) reject(Error(e.data.error))
      else resolve(e.data)
    }
    w.onerror = (e) => {
      w.terminate()
      reject(Error(e.message))
    }
    w.postMessage(data, transfer)
  })
}
function canvas(p: PixelData, mask = false) {
  const c = surface(p.width, p.height),
    g = c.getContext('2d')!,
    i = g.createImageData(p.width, p.height)
  i.data.set(p.data)
  if (mask)
    for (let k = 0; k < i.data.length; k += 4) {
      i.data[k + 3] = i.data[k]
      i.data[k] = i.data[k + 1] = i.data[k + 2] = 255
    }
  g.putImageData(i, 0, 0)
  return c
}
export async function openPsd(file: Blob) {
  if (file.size > 512 * 1024 * 1024) throw Error('PSD exceeds the 512 MB import limit.')
  const bytes = await file.arrayBuffer(),
    { psd, warnings } = await worker<{ psd: Psd; warnings: string[] }>({ action: 'open', bytes }, [
      bytes,
    ])
  const doc = newDrawing(psd.width, psd.height),
    layers: Layer[] = []
  doc.dpi = psd.imageResources?.resolutionInfo?.horizontalResolution ?? 300
  function read(item: PsdLayer, parent?: string) {
    const image = item.imageData,
      mask = item.mask,
      x = item.left ?? 0,
      y = item.top ?? 0
    const l = layer(item.name ?? 'Layer', image?.width || doc.width, image?.height || doc.height)
    l.x = x
    l.y = y
    l.parent = parent
    l.visible = !item.hidden
    l.locked = item.protected?.all ?? item.protected?.composite ?? false
    l.lockAlpha = item.protected?.transparency ?? item.transparencyProtected
    l.clipped = item.clipping
    l.opacity = (item.opacity ?? 1) * (item.fillOpacity ?? 1)
    if (item.fillOpacity !== undefined && item.fillOpacity !== 1)
      warnings.push(l.name + ' — fill opacity is combined with layer opacity.')
    const blend = (
      item.blendMode === 'linear dodge'
        ? 'lighter'
        : (item.blendMode?.replaceAll(' ', '-') ?? 'normal')
    ) as Blend
    if (blends.includes(blend)) l.blend = blend
    else if (item.blendMode)
      warnings.push(l.name + ' — ' + item.blendMode + ' blend imported as Normal.')
    if (image) {
      if (image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray)
        l.pixels = Raster.fromRgba(image.width, image.height, image.data)
      else l.pixels.importImage(canvas(image))
    }
    if (mask) {
      const c = surface(l.pixels.width, l.pixels.height),
        g = c.getContext('2d')!
      if (mask.defaultColor) {
        g.fillStyle = 'rgba(255,255,255,' + mask.defaultColor / 255 + ')'
        g.fillRect(0, 0, c.width, c.height)
      }
      if (mask.imageData) {
        const mx = (mask.left ?? 0) - x,
          my = (mask.top ?? 0) - y
        g.clearRect(mx, my, mask.imageData.width, mask.imageData.height)
        g.drawImage(canvas(mask.imageData, true), mx, my)
      }
      l.mask = new Raster(c.width, c.height)
      l.mask.importImage(c)
      l.maskDisabled = mask.disabled
    }
    if (item.text) {
      const t = item.text,
        s = t.style ?? t.styleRuns?.[0]?.style,
        color = s?.fillColor,
        size = s?.fontSize ?? 24,
        align = t.paragraphStyle?.justification
      l.text = {
        value: t.text,
        font: s?.font?.name ?? 'Helvetica',
        size,
        color: color && 'r' in color ? hexRGB([color.r, color.g, color.b]) : '#000000',
        leading: (s?.leading ?? size * 1.2) / size,
        tracking: ((s?.tracking ?? 0) * size) / 1000,
        bold: !!s?.fauxBold,
        italic: !!s?.fauxItalic,
        vertical: t.orientation === 'vertical',
        align: align === 'center' || align === 'right' ? align : 'left',
        boxWidth: t.shapeType === 'box' ? l.pixels.width : undefined,
      }
      if (!document.fonts.check('16px ' + JSON.stringify(l.text.font)))
        warnings.push(l.name + ' — font may be unavailable; cached pixels retained.')
    }
    if (item.children) {
      l.group = true
      for (const child of item.children) read(child, l.id)
    }
    layers.push(l)
  }
  for (const child of psd.children ?? []) read(child)
  if (layers.length) {
    doc.layers = layers
    doc.active = layers.filter((l) => !l.group && !l.locked).at(-1)?.id ?? layers.at(-1)!.id
  }
  return { doc, warnings }
}
export async function exportPsd(doc: Drawing) {
  const transfer: Transferable[] = []
  function pixels(c: HTMLCanvasElement, mask = false) {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
    if (mask)
      for (let i = 0; i < d.data.length; i += 4) {
        d.data[i] = d.data[i + 1] = d.data[i + 2] = d.data[i + 3]
        d.data[i + 3] = 255
      }
    transfer.push(d.data.buffer)
    return d
  }
  function write(l: Layer): PsdLayer {
    const p: PsdLayer = {
      name: l.name,
      left: l.x,
      top: l.y,
      hidden: !l.visible,
      opacity: l.opacity,
      clipping: l.clipped,
      blendMode: (l.blend === 'lighter'
        ? 'linear dodge'
        : (l.blend?.replaceAll('-', ' ') ?? 'normal')) as BlendMode,
      protected: { all: l.locked, transparency: l.lockAlpha },
      transparencyProtected: l.lockAlpha,
    }
    if (l.group) {
      p.children = doc.layers.filter((i) => i.parent === l.id).map(write)
      p.opened = true
    } else p.imageData = pixels(l.pixels.toCanvas())
    if (l.mask)
      p.mask = {
        left: l.x,
        top: l.y,
        defaultColor: 0,
        disabled: l.maskDisabled,
        imageData: pixels(l.mask.toCanvas(), true),
      }
    if (l.text) {
      const t = l.text,
        [r, g, b] = rgb(t.color)
      p.text = {
        text: t.value,
        transform: [1, 0, 0, 1, l.x, l.y],
        orientation: t.vertical ? 'vertical' : 'horizontal',
        shapeType: t.boxWidth ? 'box' : 'point',
        boxBounds: t.boxWidth ? [0, 0, t.boxWidth, t.boxHeight ?? l.pixels.height] : undefined,
        style: {
          font: { name: t.font },
          fontSize: t.size,
          fauxBold: t.bold,
          fauxItalic: t.italic,
          fillColor: { r, g, b },
          leading: t.leading * t.size,
          tracking: (t.tracking * 1000) / t.size,
        },
        paragraphStyle: { justification: t.align },
      }
    }
    return p
  }
  const psd: Psd = {
    width: doc.width,
    height: doc.height,
    imageResources: {
      resolutionInfo: {
        horizontalResolution: doc.dpi ?? 300,
        verticalResolution: doc.dpi ?? 300,
        horizontalResolutionUnit: 'PPI',
        verticalResolutionUnit: 'PPI',
        widthUnit: 'Inches',
        heightUnit: 'Inches',
      },
    },
    imageData: pixels(flatten(doc)),
    children: doc.layers.filter((l) => !l.parent).map(write),
  }
  const { bytes } = await worker<{ bytes: ArrayBuffer }>({ action: 'save', psd }, transfer)
  return new Blob([bytes], { type: 'image/vnd.adobe.photoshop' })
}
