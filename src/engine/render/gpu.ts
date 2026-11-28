import { useSettings } from '../../core/preferences/settings'
import { structured, stackTile } from './stack'
import type { Drawing } from '../document'
import { blends } from './blends'
import { vertex, screen, compose } from './shaders'
import { tileSize as tile } from '../../core/history/tiles'
import { visibleBounds } from './view'

interface Program {
  glProgram: WebGLProgram
  uniforms: Record<string, WebGLUniformLocation | null>
}
function program(gl: WebGL2RenderingContext, fragment: string): Program {
  const p = gl.createProgram()!
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed')
    gl.attachShader(p, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(p) ?? 'Shader link failed')
  const uniforms = Object.fromEntries(
    ['transform', 'tile', 'uvScale', 'image', 'backdrop', 'opacity', 'mode'].map((n) => [
      n,
      gl.getUniformLocation(p, n),
    ]),
  )
  return { glProgram: p, uniforms }
}
function texture(gl: WebGL2RenderingContext) {
  const t = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, t)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tile, tile, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return t
}
const clip = new Float32Array([2, 0, 0, 0, 2, 0, -1, -1, 1])

export class TileRenderer {
  private compose: Program
  private screen: Program
  private fbo: WebGLFramebuffer
  private staging: CanvasRenderingContext2D
  private source: WebGLTexture
  private scratch: WebGLTexture
  private tiles = new Map<number, WebGLTexture>()
  private pool: WebGLTexture[] = []
  constructor(private gl: WebGL2RenderingContext) {
    this.compose = program(gl, compose)
    this.screen = program(gl, screen)
    this.fbo = gl.createFramebuffer()!
    this.source = texture(gl)
    this.scratch = texture(gl)
    const c = document.createElement('canvas')
    c.width = c.height = tile
    this.staging = c.getContext('2d')!
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  }
  get cachedTiles() {
    return this.tiles.size
  }
  get textureBytes() {
    return Math.round(((this.pool.length + this.tiles.size + 2) * tile * tile * 4 * 4) / 3)
  }
  private drop(key: number) {
    const t = this.tiles.get(key)
    if (t) {
      this.pool.push(t)
      this.tiles.delete(key)
    }
  }
  invalidate(x?: number, y?: number, right?: number, bottom?: number) {
    if (x === undefined) {
      for (const key of this.tiles.keys()) this.drop(key)
      return
    }
    for (let row = Math.max(0, Math.floor(y! / tile)); row < Math.ceil(bottom! / tile); row++)
      for (let col = Math.max(0, Math.floor(x / tile)); col < Math.ceil(right! / tile); col++)
        this.drop(row * 65536 + col)
  }
  private composite(doc: Drawing, col: number, row: number) {
    const gl = this.gl,
      u = this.compose.uniforms,
      x = col * tile,
      y = row * tile
    // Canvas engines differ on Soft Light. Match the same engine used for file export.
    if (structured(doc.layers) || doc.layers.some((l) => l.visible && l.blend === 'soft-light')) {
      const t = this.pool.pop() ?? texture(gl)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        stackTile(doc.layers, x, y, tile, tile),
      )
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      this.tiles.set(row * 65536 + col, t)
      return t
    }
    gl.useProgram(this.compose.glProgram)
    gl.viewport(0, 0, tile, tile)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    let target = this.pool.pop() ?? texture(gl),
      back = this.scratch
    const attach = (t: WebGLTexture) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    attach(back)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniformMatrix3fv(u.transform, false, clip)
    gl.uniform4f(u.tile, 0, 0, 1, 1)
    gl.uniform2f(u.uvScale, 1, 1)
    gl.uniform1i(u.image, 0)
    gl.uniform1i(u.backdrop, 1)
    for (const l of doc.layers) {
      if (
        !l.visible ||
        l.opacity <= 0 ||
        l.x >= x + tile ||
        l.y >= y + tile ||
        l.x + l.pixels.width <= x ||
        l.y + l.pixels.height <= y
      )
        continue
      this.staging.clearRect(0, 0, tile, tile)
      const painted = l.pixels.draw(this.staging, l.x - x, l.y - y, {
        x: x - l.x,
        y: y - l.y,
        right: x - l.x + tile,
        bottom: y - l.y + tile,
      })
      if (!painted) continue
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.source)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.staging.canvas)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, back)
      attach(target)
      gl.uniform1i(u.mode, blends.indexOf(l.blend ?? 'normal'))
      gl.uniform1f(u.opacity, l.opacity)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      const tmp = target
      target = back
      back = tmp
    }
    this.scratch = target
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, back)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    this.tiles.set(row * 65536 + col, back)
    return back
  }
  render(doc: Drawing, m: DOMMatrix, w: number, h: number, dpr: number) {
    const gl = this.gl,
      u = this.screen.uniforms,
      range = visibleBounds(m.inverse(), w, h)
    const left = Math.max(0, Math.floor(range.left / tile)),
      top = Math.max(0, Math.floor(range.top / tile))
    const right = Math.min(Math.ceil(doc.width / tile), Math.ceil(range.right / tile)),
      bottom = Math.min(Math.ceil(doc.height / tile), Math.ceil(range.bottom / tile))
    const transform = new Float32Array([
      (2 * m.a) / w,
      (-2 * m.b) / h,
      0,
      (2 * m.c) / w,
      (-2 * m.d) / h,
      0,
      (2 * m.e) / w - 1,
      1 - (2 * m.f) / h,
      1,
    ])
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    for (let row = top; row < bottom; row++)
      for (let col = left; col < right; col++) {
        const key = row * 65536 + col,
          t = this.tiles.get(key) ?? this.composite(doc, col, row)
        gl.useProgram(this.screen.glProgram)
        gl.viewport(0, 0, Math.round(w * dpr), Math.round(h * dpr))
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MAG_FILTER,
          Math.hypot(m.a, m.b) > 4 ? gl.NEAREST : gl.LINEAR,
        )
        gl.uniform1i(u.image, 0)
        gl.uniformMatrix3fv(u.transform, false, transform)
        const tw = Math.min(tile, doc.width - col * tile),
          th = Math.min(tile, doc.height - row * tile)
        gl.uniform4f(u.tile, col * tile, row * tile, tw, th)
        gl.uniform2f(u.uvScale, tw / tile, th / tile)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
    // Reuse recent tile allocations; release offscreen VRAM when navigating large documents.
    if (this.tiles.size > useSettings.getState().tileCache) {
      for (const key of this.tiles.keys()) {
        const col = key % 65536,
          row = Math.floor(key / 65536)
        if (col < left || row < top || col >= right || row >= bottom) this.drop(key)
      }
    }
    while (this.pool.length > 32) gl.deleteTexture(this.pool.pop()!)
  }
  dispose() {
    for (const t of [...this.tiles.values(), ...this.pool, this.scratch, this.source])
      this.gl.deleteTexture(t)
    this.gl.deleteFramebuffer(this.fbo)
    this.gl.deleteProgram(this.compose.glProgram)
    this.gl.deleteProgram(this.screen.glProgram)
  }
}
