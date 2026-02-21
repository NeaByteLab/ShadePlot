import type * as Types from '@app/Types.ts'
import Font from '@app/Font.ts'
import Shaders from '@app/Shaders.ts'

/** Render target texture format. */
const textureFormat: GPUTextureFormat = 'rgba8unorm'

/**
 * GPU pipelines and draw commands.
 * @description WebGPU draw operations in one place.
 */
export default class Renderer {
  /**
   * Sets up GPU device and texture.
   * @description Adapter, device, render target texture.
   * @param width - Texture width in pixels
   * @param height - Texture height in pixels
   * @returns GpuContext
   */
  static async createGpuContext(width: number, height: number): Promise<Types.GpuContext> {
    const adapter = await navigator.gpu.requestAdapter()
    if (!adapter) {
      throw new Error('WebGPU adapter not available')
    }
    const device = await adapter.requestDevice()
    const texture = device.createTexture({
      size: { width, height },
      format: textureFormat,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC
    })
    return { device, texture, width, height }
  }

  /**
   * Draws axis and grid segments.
   * @description Line pass for axis or grid.
   * @param device - GPUDevice
   * @param encoder - Command encoder
   * @param view - Texture view
   * @param segments - Line segments
   * @param canvasWidth - Canvas width
   * @param canvasHeight - Canvas height
   * @param hexColor - Hex color
   * @returns void
   */
  static drawAxisLines(
    device: GPUDevice,
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    segments: Types.AxisSegment[],
    canvasWidth: number,
    canvasHeight: number,
    hexColor: string
  ): void {
    if (segments.length === 0) {
      return
    }
    const pipeline = Renderer.createLinePipeline(device, Shaders.axisVertex, Shaders.colorFragment)
    const axisColor = Renderer.hexToColor(hexColor)
    const uniformData = new Float32Array([
      canvasWidth,
      canvasHeight,
      0,
      0,
      axisColor.r,
      axisColor.g,
      axisColor.b,
      axisColor.a
    ])
    const uniformBuffer = Renderer.makeUniformBuffer(device, uniformData)
    const segmentData = new Float32Array(
      segments.flatMap((segment) => [segment.x0, segment.y0, segment.x1, segment.y1])
    )
    const storageBuffer = Renderer.makeStorageBuffer(device, segmentData)
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: storageBuffer } }
      ]
    })
    const renderPass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }]
    })
    renderPass.setPipeline(pipeline)
    renderPass.setBindGroup(0, bindGroup)
    renderPass.draw(segments.length * 6)
    renderPass.end()
  }

  /**
   * Fills render target background.
   * @description Clear or load with color.
   * @param encoder - Command encoder
   * @param view - Texture view
   * @param color - Fill color
   * @param load - Load operation
   * @returns void
   */
  static drawBackground(
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    color: Types.Color,
    load: GPULoadOp = 'clear'
  ): void {
    const renderPass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view,
          clearValue: { r: color.r, g: color.g, b: color.b, a: color.a },
          loadOp: load,
          storeOp: 'store'
        }
      ]
    })
    renderPass.end()
  }

  /**
   * Draws digit glyphs for axis labels.
   * @description SDF digit pass for tick labels.
   * @param device - GPUDevice
   * @param encoder - Command encoder
   * @param view - Texture view
   * @param glyphs - Digit glyphs
   * @param canvasWidth - Canvas width
   * @param canvasHeight - Canvas height
   * @param hexColor - Hex color
   * @returns void
   */
  static drawDigits(
    device: GPUDevice,
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    glyphs: Types.GlyphInstance[],
    canvasWidth: number,
    canvasHeight: number,
    hexColor: string
  ): void {
    if (glyphs.length === 0) {
      return
    }
    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module: device.createShaderModule({ code: Shaders.digitGlyph }),
        entryPoint: 'vsMain'
      },
      fragment: {
        module: device.createShaderModule({ code: Shaders.digitGlyph }),
        entryPoint: 'fsMain',
        targets: [
          {
            format: textureFormat,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
            }
          }
        ]
      },
      primitive: { topology: 'triangle-list' }
    })
    const digitColor = Renderer.hexToColor(hexColor)
    const uniformData = new Float32Array([
      canvasWidth,
      canvasHeight,
      0,
      0,
      digitColor.r,
      digitColor.g,
      digitColor.b,
      digitColor.a
    ])
    const uniformBuffer = Renderer.makeUniformBuffer(device, uniformData)
    const glyphData = new ArrayBuffer(glyphs.length * 32)
    const floatView = new Float32Array(glyphData)
    const uintView = new Uint32Array(glyphData)
    for (let i = 0; i < glyphs.length; i++) {
      const glyphItem = glyphs[i] as Types.GlyphInstance
      const byteBase = i * 8
      floatView[byteBase + 0] = glyphItem.x
      floatView[byteBase + 1] = glyphItem.y
      floatView[byteBase + 2] = glyphItem.w
      floatView[byteBase + 3] = glyphItem.h
      uintView[byteBase + 4] = glyphItem.digit
      uintView[byteBase + 5] = 0
      uintView[byteBase + 6] = 0
      uintView[byteBase + 7] = 0
    }
    const storageBuffer = device.createBuffer({
      size: Math.max(glyphData.byteLength, 16),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    })
    device.queue.writeBuffer(storageBuffer, 0, new Uint8Array(glyphData))
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: storageBuffer } }
      ]
    })
    const renderPass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }]
    })
    renderPass.setPipeline(pipeline)
    renderPass.setBindGroup(0, bindGroup)
    renderPass.draw(glyphs.length * 6)
    renderPass.end()
  }

  /**
   * Draws thick polyline through points.
   * @description Line strip with uniform color.
   * @param device - GPUDevice
   * @param encoder - Command encoder
   * @param view - Texture view
   * @param points - Data points
   * @param uniforms - Line uniforms
   * @param hexColor - Hex color
   * @param lineWidth - Line width
   * @returns void
   */
  static drawLines(
    device: GPUDevice,
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    points: Array<{ x: number; y: number }>,
    uniforms: Types.LineUniforms,
    hexColor: string,
    lineWidth: number
  ): void {
    if (points.length < 2) {
      return
    }
    const pipeline = Renderer.createLinePipeline(device, Shaders.lineVertex, Shaders.colorFragment)
    const lineColor = Renderer.hexToColor(hexColor)
    const updatedUniforms = { ...uniforms, lineWidth, color: lineColor }
    const uniformBuffer = Renderer.makeUniformBuffer(
      device,
      Renderer.buildLineUniformData(updatedUniforms)
    )
    const pointData = new Float32Array(points.flatMap((point) => [point.x, point.y]))
    const storageBuffer = Renderer.makeStorageBuffer(device, pointData)
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: storageBuffer } }
      ]
    })
    const segmentCount = points.length - 1
    const renderPass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }]
    })
    renderPass.setPipeline(pipeline)
    renderPass.setBindGroup(0, bindGroup)
    renderPass.draw(segmentCount * 6)
    renderPass.end()
  }

  /**
   * Draws circle markers at points.
   * @description Anti-aliased circles at data points.
   * @param device - GPUDevice
   * @param encoder - Command encoder
   * @param view - Texture view
   * @param points - Data points
   * @param uniforms - Line uniforms
   * @param hexColor - Hex color
   * @param markerSize - Marker diameter
   * @returns void
   */
  static drawMarkers(
    device: GPUDevice,
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    points: Array<{ x: number; y: number }>,
    uniforms: Types.LineUniforms,
    hexColor: string,
    markerSize: number
  ): void {
    if (points.length === 0) {
      return
    }
    const pipeline = Renderer.createLinePipeline(
      device,
      Shaders.markerVertex,
      Shaders.markerFragment
    )
    const markerColor = Renderer.hexToColor(hexColor)
    const updatedUniforms = { ...uniforms, lineWidth: markerSize, color: markerColor }
    const uniformBuffer = Renderer.makeUniformBuffer(
      device,
      Renderer.buildLineUniformData(updatedUniforms)
    )
    const pointData = new Float32Array(points.flatMap((point) => [point.x, point.y]))
    const storageBuffer = Renderer.makeStorageBuffer(device, pointData)
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: storageBuffer } }
      ]
    })
    const renderPass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }]
    })
    renderPass.setPipeline(pipeline)
    renderPass.setBindGroup(0, bindGroup)
    renderPass.draw(points.length * 6)
    renderPass.end()
  }

  /**
   * Draws text glyphs from font atlas.
   * @description Atlas sample and blend per glyph.
   * @param device - GPUDevice
   * @param encoder - Command encoder
   * @param view - Texture view
   * @param textGlyphs - Text glyphs
   * @param canvasWidth - Canvas width
   * @param canvasHeight - Canvas height
   * @param hexColor - Hex color
   * @returns void
   */
  static drawText(
    device: GPUDevice,
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    textGlyphs: Types.TextGlyph[],
    canvasWidth: number,
    canvasHeight: number,
    hexColor: string
  ): void {
    if (textGlyphs.length === 0) {
      return
    }
    const { data: atlasDataRaw, width: atlasWidth, height: atlasHeight } = Font.buildAtlas()
    const atlasBuf = new ArrayBuffer(atlasDataRaw.byteLength)
    new Uint8Array(atlasBuf).set(atlasDataRaw)
    const atlasData = new Uint8Array(atlasBuf)
    const atlasTexture = device.createTexture({
      size: { width: atlasWidth, height: atlasHeight },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    })
    device.queue.writeTexture(
      { texture: atlasTexture },
      atlasData,
      { bytesPerRow: atlasWidth * 4 },
      { width: atlasWidth, height: atlasHeight }
    )
    const atlasSampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' })
    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module: device.createShaderModule({ code: Shaders.textGlyph }),
        entryPoint: 'vsMain'
      },
      fragment: {
        module: device.createShaderModule({ code: Shaders.textGlyph }),
        entryPoint: 'fsMain',
        targets: [
          {
            format: textureFormat,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
            }
          }
        ]
      },
      primitive: { topology: 'triangle-list' }
    })
    const textColor = Renderer.hexToColor(hexColor)
    const uniformData = new Float32Array([
      canvasWidth,
      canvasHeight,
      0,
      0,
      textColor.r,
      textColor.g,
      textColor.b,
      textColor.a
    ])
    const uniformBuffer = Renderer.makeUniformBuffer(device, uniformData)
    const glyphData = new ArrayBuffer(textGlyphs.length * 32)
    const floatView = new Float32Array(glyphData)
    const uintView = new Uint32Array(glyphData)
    for (let i = 0; i < textGlyphs.length; i++) {
      const glyphItem = textGlyphs[i] as Types.TextGlyph
      const byteBase = i * 8
      floatView[byteBase + 0] = glyphItem.x
      floatView[byteBase + 1] = glyphItem.y
      floatView[byteBase + 2] = glyphItem.w
      floatView[byteBase + 3] = glyphItem.h
      uintView[byteBase + 4] = glyphItem.charIdx
      uintView[byteBase + 5] = Font.charCount
      uintView[byteBase + 6] = 0
      uintView[byteBase + 7] = 0
    }
    const storageBuffer = device.createBuffer({
      size: Math.max(glyphData.byteLength, 16),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    })
    device.queue.writeBuffer(storageBuffer, 0, new Uint8Array(glyphData))
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: storageBuffer } },
        { binding: 2, resource: atlasTexture.createView() },
        { binding: 3, resource: atlasSampler }
      ]
    })
    const renderPass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }]
    })
    renderPass.setPipeline(pipeline)
    renderPass.setBindGroup(0, bindGroup)
    renderPass.draw(textGlyphs.length * 6)
    renderPass.end()
  }

  /**
   * Reads pixel data from GPU texture.
   * @description Copy out and pack RGBA rows.
   * @param ctx - GpuContext
   * @returns RGBA pixel data
   */
  static async readPixels(ctx: Types.GpuContext): Promise<Uint8Array> {
    const { device, texture, width, height } = ctx
    const bytesPerRow = Math.ceil((width * 4) / 256) * 256
    const readBuffer = device.createBuffer({
      size: bytesPerRow * height,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
    })
    const encoder = device.createCommandEncoder()
    encoder.copyTextureToBuffer({ texture }, { buffer: readBuffer, bytesPerRow }, { width, height })
    device.queue.submit([encoder.finish()])
    await readBuffer.mapAsync(GPUMapMode.READ)
    const rawData = new Uint8Array(readBuffer.getMappedRange())
    const pixels = new Uint8Array(width * height * 4)
    for (let rowIndex = 0; rowIndex < height; rowIndex++) {
      pixels.set(
        rawData.subarray(rowIndex * bytesPerRow, rowIndex * bytesPerRow + width * 4),
        rowIndex * width * 4
      )
    }
    readBuffer.unmap()
    readBuffer.destroy()
    return pixels
  }

  /**
   * Packs LineUniforms into Float32Array.
   * @description Float array for uniform buffer.
   * @param uniforms - Line uniform values
   * @returns Packed float data
   */
  private static buildLineUniformData(uniforms: Types.LineUniforms): Float32Array {
    return new Float32Array([
      uniforms.canvasWidth,
      uniforms.canvasHeight,
      uniforms.plotLeft,
      uniforms.plotTop,
      uniforms.plotWidth,
      uniforms.plotHeight,
      uniforms.dataMinX,
      uniforms.dataMaxX,
      uniforms.dataMinY,
      uniforms.dataMaxY,
      uniforms.lineWidth,
      0,
      uniforms.color.r,
      uniforms.color.g,
      uniforms.color.b,
      uniforms.color.a
    ])
  }

  /**
   * Builds pipeline with alpha blending.
   * @description Line pipeline from vertex and fragment.
   * @param device - GPUDevice
   * @param vertexSrc - Vertex shader source
   * @param fragmentSrc - Fragment shader source
   * @returns GPURenderPipeline
   */
  private static createLinePipeline(
    device: GPUDevice,
    vertexSrc: string,
    fragmentSrc: string
  ): GPURenderPipeline {
    return device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: device.createShaderModule({ code: vertexSrc }), entryPoint: 'vsMain' },
      fragment: {
        module: device.createShaderModule({ code: fragmentSrc }),
        entryPoint: 'fsMain',
        targets: [
          {
            format: textureFormat,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
            }
          }
        ]
      },
      primitive: { topology: 'triangle-list' }
    })
  }

  /**
   * Converts hex string to RGBA.
   * @description Parse hex to normalized Color.
   * @param hexColor - Hex color string
   * @param alpha - Alpha value
   * @returns Color
   */
  private static hexToColor(hexColor: string, alpha = 1.0): Types.Color {
    const hexStripped = hexColor.replace('#', '')
    const redValue = parseInt(hexStripped.substring(0, 2), 16) / 255
    const greenValue = parseInt(hexStripped.substring(2, 4), 16) / 255
    const blueValue = parseInt(hexStripped.substring(4, 6), 16) / 255
    return { r: redValue, g: greenValue, b: blueValue, a: alpha }
  }

  /**
   * Allocates and fills storage buffer.
   * @description GPU storage buffer from float data.
   * @param device - GPUDevice
   * @param data - Float data
   * @returns GPUBuffer
   */
  private static makeStorageBuffer(device: GPUDevice, data: Float32Array): GPUBuffer {
    const gpuBuffer = device.createBuffer({
      size: Math.max(data.byteLength, 16),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    })
    device.queue.writeBuffer(gpuBuffer, 0, new Float32Array(data))
    return gpuBuffer
  }

  /**
   * Allocates and fills uniform buffer.
   * @description GPU uniform buffer from float data.
   * @param device - GPUDevice
   * @param data - Float data
   * @returns GPUBuffer
   */
  private static makeUniformBuffer(device: GPUDevice, data: Float32Array): GPUBuffer {
    const gpuBuffer = device.createBuffer({
      size: Math.max(data.byteLength, 16),
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    })
    device.queue.writeBuffer(gpuBuffer, 0, new Float32Array(data))
    return gpuBuffer
  }
}
