import { decode } from './formats'
self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    self.postMessage(await decode(data.name, new Uint8Array(await data.arrayBuffer())))
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
