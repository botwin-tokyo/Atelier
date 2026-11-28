// Two separable passes sample the entire source, including neighbors across raster tiles.
export function gpuBlur(image: ImageData, radius: number, box: boolean) {
  const canvas = new OffscreenCanvas(image.width, image.height),
    gl = canvas.getContext('webgl2', { premultipliedAlpha: false })
  if (
    !gl ||
    image.width > gl.getParameter(gl.MAX_TEXTURE_SIZE) ||
    image.height > gl.getParameter(gl.MAX_TEXTURE_SIZE)
  )
    return
  try {
    const program = gl.createProgram()!
    const vertex =
      '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1);gl_Position=vec4(p*2.-1.,0.,1.);}'
    const frag = `#version 300 es
 precision highp float;uniform sampler2D source;uniform ivec2 axis;uniform int radius;uniform bool box;out vec4 outputColor;
 void main(){ivec2 p=ivec2(gl_FragCoord.xy),limits=textureSize(source,0)-1;vec4 sum=vec4(0);float total=0.;
 for(int i=-24;i<=24;i++){if(abs(i)>radius)continue;float n=float(i)/max(.5,float(radius)*.5),w=box?1.:exp(-.5*n*n);sum+=w*texelFetch(source,clamp(p+i*axis,ivec2(0),limits),0);total+=w;}outputColor=sum/total;}`
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
    gl.useProgram(program)
    gl.uniform1i(gl.getUniformLocation(program, 'radius'), radius)
    gl.uniform1i(gl.getUniformLocation(program, 'box'), box ? 1 : 0)
    function texture(data: Uint8ClampedArray | null) {
      const t = gl!.createTexture()!
      gl!.bindTexture(gl!.TEXTURE_2D, t)
      gl!.texImage2D(
        gl!.TEXTURE_2D,
        0,
        gl!.RGBA8,
        image.width,
        image.height,
        0,
        gl!.RGBA,
        gl!.UNSIGNED_BYTE,
        data as Uint8ClampedArray<ArrayBuffer> | null,
      )
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST)
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.NEAREST)
      return t
    }
    let input = texture(image.data),
      target = texture(null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer())
    gl.viewport(0, 0, image.width, image.height)
    for (let axis = 0; axis < 2; axis++) {
      gl.bindTexture(gl.TEXTURE_2D, input)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0)
      gl.uniform2i(gl.getUniformLocation(program, 'axis'), 1 - axis, axis)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      ;[input, target] = [target, input]
    }
    const out = new Uint8Array(image.data.length)
    gl.readPixels(0, 0, image.width, image.height, gl.RGBA, gl.UNSIGNED_BYTE, out)
    if (gl.getError() !== gl.NO_ERROR) return
    return new Uint8ClampedArray(out.buffer)
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
