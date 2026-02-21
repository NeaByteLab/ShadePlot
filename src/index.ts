import { encodePNG } from '@img/png'
import type * as Types from '@app/Types.ts'
import Chart from '@app/Chart.ts'
import Renderer from '@app/Renderer.ts'

/**
 * Renders chart to PNG file.
 * @description Layout, GPU draw, PNG output.
 * @param options - Chart configuration options
 * @throws {Error} When canvas dimensions or series data are invalid
 */
export default async function (options: Types.ShadePlotOptions): Promise<void> {
  const { canvas, series, layout = {}, output } = options
  const { width, height, style } = canvas
  const { showLegend = false, title, legendPosition = 'top-left' } = layout
  if (width <= 0 || height <= 0) {
    throw new Error(`canvas width and height must be greater than 0`)
  }
  if (series.length === 0) {
    throw new Error(`series must not be empty`)
  }
  for (const seriesItem of series) {
    if (seriesItem.data.length === 0) {
      throw new Error(`series "${seriesItem.label}" data must not be empty`)
    }
  }
  const isDark = style === 'dark'
  const bgColor = isDark ? { r: 0.07, g: 0.07, b: 0.1, a: 1 } : { r: 0.97, g: 0.97, b: 0.97, a: 1 }
  const axisColor = isDark ? '#4a4a5a' : '#b0b0b8'
  const gridColor = isDark ? '#1e1e2a' : '#e0e0e8'
  const labelColor = isDark ? '#9090a0' : '#505060'
  const titleColor = isDark ? '#d0d0e0' : '#1a1a2e'
  const gpuContext = await Renderer.createGpuContext(width, height)
  const { device, texture } = gpuContext
  const textureView = texture.createView()
  const dataRange = Chart.computeDataRange(series)
  const yTicks = Chart.buildTickValues(dataRange.minY, dataRange.maxY)
  const xTicks = Chart.buildTickValues(
    dataRange.minX,
    dataRange.maxX,
    [dataRange.dataMinX, dataRange.dataMaxX],
    8
  )
  const maxYDigits = Math.max(
    ...yTicks.map((value) => String(Math.abs(Math.round(value))).length + (value < 0 ? 1 : 0))
  )
  const plotArea = Chart.computePlotArea(
    width,
    height,
    showLegend,
    legendPosition,
    maxYDigits,
    !!title
  )
  const lineUniforms = Chart.buildLineUniforms(width, height, plotArea, dataRange)
  const encoder = device.createCommandEncoder()
  Renderer.drawBackground(encoder, textureView, bgColor, 'clear')
  const gridSegments = Chart.buildGridSegments(xTicks, yTicks, plotArea, dataRange)
  Renderer.drawAxisLines(device, encoder, textureView, gridSegments, width, height, gridColor)
  for (const seriesItem of series) {
    const dataPoints = seriesItem.data
    const lineWidth = seriesItem.line?.width ?? 2
    const dashStyle = seriesItem.line?.dash ?? 'solid'
    if (dashStyle === 'solid') {
      Renderer.drawLines(
        device,
        encoder,
        textureView,
        dataPoints,
        lineUniforms,
        seriesItem.color,
        lineWidth
      )
    } else {
      const dashPixels = dashStyle === 'dash' ? 20 : 6
      const gapPixels = dashStyle === 'dash' ? 10 : 6
      const pixelPoints = dataPoints.map((point) => dataToPixel(point, plotArea, dataRange))
      const dashedSegments = buildDashedSegments(pixelPoints, dashPixels, gapPixels)
      for (const segment of dashedSegments) {
        const dataSegment = segment.map((point) => pixelToData(point, plotArea, dataRange))
        Renderer.drawLines(
          device,
          encoder,
          textureView,
          dataSegment,
          lineUniforms,
          seriesItem.color,
          lineWidth
        )
      }
    }
    if (seriesItem.marker?.show) {
      const markerSize = seriesItem.marker.size ?? 4
      Renderer.drawMarkers(
        device,
        encoder,
        textureView,
        dataPoints,
        lineUniforms,
        seriesItem.color,
        markerSize
      )
    }
  }

  const axisSegments = Chart.buildAxisSegments(plotArea)
  Renderer.drawAxisLines(device, encoder, textureView, axisSegments, width, height, axisColor)
  const tickSegments = Chart.buildTickSegments(xTicks, yTicks, plotArea, dataRange, height)
  Renderer.drawAxisLines(device, encoder, textureView, tickSegments, width, height, axisColor)
  const labelGlyphs = Chart.buildLabelGlyphs(
    xTicks,
    yTicks,
    plotArea,
    dataRange,
    height,
    maxYDigits
  )
  Renderer.drawDigits(device, encoder, textureView, labelGlyphs, width, height, labelColor)
  if (title) {
    const titleItem = Chart.buildTitleTextGlyphs(title, width, height, plotArea, titleColor)
    Renderer.drawText(
      device,
      encoder,
      textureView,
      titleItem.glyphs,
      width,
      height,
      titleItem.color
    )
  }

  if (showLegend) {
    const swatchItems = Chart.buildLegendSwatchSegments(series, width, height, plotArea)
    for (const swatchItem of swatchItems) {
      Renderer.drawAxisLines(
        device,
        encoder,
        textureView,
        swatchItem.segments,
        width,
        height,
        swatchItem.color
      )
    }
    const legendItems = Chart.buildLegendTextGlyphs(series, width, height, plotArea)
    for (const legendItem of legendItems) {
      Renderer.drawText(
        device,
        encoder,
        textureView,
        legendItem.glyphs,
        width,
        height,
        legendItem.color
      )
    }
  }
  device.queue.submit([encoder.finish()])
  const pixels = await Renderer.readPixels(gpuContext)
  const pixelsBuffer = new ArrayBuffer(pixels.byteLength)
  new Uint8Array(pixelsBuffer).set(pixels)
  const png = await encodePNG(new Uint8ClampedArray(pixelsBuffer), {
    width,
    height,
    compression: 0,
    filter: 0,
    interlace: 0
  })
  await Deno.writeFile(output, png)
}

/**
 * Splits polyline into dash segments.
 * @description Dash and gap sub-segments from points.
 * @param points - Input polyline data points
 * @param dashLength - Length of each dash in pixels
 * @param gapLength - Length of each gap in pixels
 * @returns Array of sub-segment point arrays
 */
function buildDashedSegments(
  points: Array<{ x: number; y: number }>,
  dashLength: number,
  gapLength: number
): Array<Array<{ x: number; y: number }>> {
  type Point = { x: number; y: number }
  const result: Array<Array<Point>> = []
  if (points.length < 2) {
    return result
  }
  let isDrawing = true
  let remainingLength = dashLength
  let currentSegment: Array<Point> = [points[0] as Point]
  for (let i = 0; i < points.length - 1; i++) {
    const pointA = points[i] as Point
    const pointB = points[i + 1] as Point
    const deltaX = pointB.x - pointA.x
    const deltaY = pointB.y - pointA.y
    const segmentLength = Math.sqrt(deltaX * deltaX + deltaY * deltaY)
    if (segmentLength < 0.0001) {
      continue
    }
    let walkedLength = 0
    while (walkedLength < segmentLength - 0.0001) {
      const stepSize = Math.min(remainingLength, segmentLength - walkedLength)
      walkedLength += stepSize
      remainingLength -= stepSize
      const interpolationT = walkedLength / segmentLength
      const interpolated: Point = {
        x: pointA.x + interpolationT * deltaX,
        y: pointA.y + interpolationT * deltaY
      }
      if (remainingLength <= 0.0001) {
        if (isDrawing) {
          currentSegment.push(interpolated)
          if (currentSegment.length >= 2) {
            result.push(currentSegment)
          }
          currentSegment = []
        }
        isDrawing = !isDrawing
        remainingLength = isDrawing ? dashLength : gapLength
        if (isDrawing) {
          currentSegment.push(interpolated)
        }
      } else if (isDrawing) {
        if (currentSegment.length === 0) {
          currentSegment.push(interpolated)
        }
      }
    }
    if (isDrawing && walkedLength >= segmentLength - 0.0001) {
      if (currentSegment.length === 0) {
        currentSegment.push(pointB)
      } else {
        currentSegment.push(pointB)
      }
    }
  }
  if (isDrawing && currentSegment.length >= 2) {
    result.push(currentSegment)
  }
  return result
}

/**
 * Converts data point to pixel coords.
 * @description Data space to pixel coordinates.
 * @param point - Data point to convert
 * @param plot - Computed plot area bounds
 * @param range - Data range with axis limits
 * @returns Pixel coordinate
 */
function dataToPixel(
  point: { x: number; y: number },
  plot: Types.PlotArea,
  range: Types.DataRange
): { x: number; y: number } {
  const normalizedX = (point.x - range.minX) / (range.maxX - range.minX)
  const normalizedY = (point.y - range.minY) / (range.maxY - range.minY)
  return {
    x: plot.left + normalizedX * plot.width,
    y: plot.top + (1 - normalizedY) * plot.height
  }
}

/**
 * Converts pixel to data coordinates.
 * @description Pixel space to data coordinates.
 * @param point - Pixel point to convert
 * @param plot - Computed plot area bounds
 * @param range - Data range with axis limits
 * @returns Data coordinate
 */
function pixelToData(
  point: { x: number; y: number },
  plot: Types.PlotArea,
  range: Types.DataRange
): { x: number; y: number } {
  const normalizedX = (point.x - plot.left) / plot.width
  const normalizedY = 1 - (point.y - plot.top) / plot.height
  return {
    x: range.minX + normalizedX * (range.maxX - range.minX),
    y: range.minY + normalizedY * (range.maxY - range.minY)
  }
}
