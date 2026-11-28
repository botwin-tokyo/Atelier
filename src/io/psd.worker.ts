import { readPsd, writePsd, initializeCanvas, type Psd, type Layer } from 'ag-psd'
initializeCanvas(
  (w, h) => new OffscreenCanvas(w, h) as unknown as HTMLCanvasElement,
  (w, h) => new ImageData(w, h),
)
self.onmessage = (
  e: MessageEvent<{ action: 'open'; bytes: ArrayBuffer } | { action: 'save'; psd: Psd }>,
) => {
  try {
    if (e.data.action === 'save') {
      const bytes = writePsd(e.data.psd, { invalidateTextLayers: true })
      self.postMessage({ bytes }, { transfer: [bytes] })
      return
    }
    const view = new DataView(e.data.bytes)
    if (view.getUint32(0) !== 0x38425053 || view.getUint16(4) !== 1)
      throw Error('Choose a Photoshop PSD file.')
    if (view.getUint32(14) > 8192 || view.getUint32(18) > 8192)
      throw Error('The PSD exceeds 8192 pixels per side.')
    if (view.getUint16(22) !== 8) throw Error('Convert the PSD to 8-bit color before importing.')
    const source = readPsd(e.data.bytes, {
      useImageData: true,
      skipThumbnail: true,
      totalMemoryLimit: 768 * 1024 * 1024,
    })
    const transfers: Transferable[] = [],
      warnings: string[] = []
    function clean(l: Layer): Layer {
      const {
        name,
        left,
        top,
        right,
        bottom,
        imageData,
        text,
        children,
        opened,
        hidden,
        opacity,
        fillOpacity,
        blendMode,
        clipping,
        mask,
        protected: locks,
        transparencyProtected,
      } = l
      if (l.placedLayer || l.adjustment || l.effects || l.vectorMask)
        warnings.push(
          (name ?? 'Layer') +
            ' — advanced layer features use the saved raster preview where available.',
        )
      if (text?.styleRuns && text.styleRuns.length > 1)
        warnings.push((name ?? 'Text') + ' — mixed text styles use the first style when editing.')
      if (imageData) transfers.push(imageData.data.buffer as ArrayBuffer)
      if (mask?.imageData) transfers.push(mask.imageData.data.buffer as ArrayBuffer)
      return {
        name,
        left,
        top,
        right,
        bottom,
        imageData,
        text,
        opened,
        hidden,
        opacity,
        fillOpacity,
        blendMode,
        clipping,
        mask,
        protected: locks,
        transparencyProtected,
        children: children?.map(clean),
      }
    }
    const psd: Psd = {
      width: source.width,
      height: source.height,
      children: source.children?.map(clean),
      imageResources: { resolutionInfo: source.imageResources?.resolutionInfo },
    }
    if (!psd.children?.length && source.imageData) {
      psd.children = [{ name: 'Background', imageData: source.imageData }]
      transfers.push(source.imageData.data.buffer as ArrayBuffer)
    }
    self.postMessage({ psd, warnings }, { transfer: [...new Set(transfers)] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
