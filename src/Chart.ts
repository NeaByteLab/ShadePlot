import type * as Types from '@app/Types.ts'
import Font from '@app/Font.ts'

/**
 * Chart layout and data helpers.
 * @description Axis, ticks, glyphs, and plot area logic.
 */
export default class Chart {
  /**
   * Builds X and Y axis segments.
   * @description Two axis line segments from plot.
   * @param plot - Computed plot area bounds
   * @returns Two axis segments
   */
  static buildAxisSegments(plot: Types.PlotArea): Types.AxisSegment[] {
    return [
      { x0: plot.axisLeft, y0: plot.bottom, x1: plot.axisRight, y1: plot.bottom },
      { x0: plot.axisLeft, y0: plot.top, x1: plot.axisLeft, y1: plot.bottom }
    ]
  }

  /**
   * Builds grid segments for all ticks.
   * @description Vertical and horizontal grid lines.
   * @param xTicks - X-axis tick values
   * @param yTicks - Y-axis tick values
   * @param plot - Computed plot area bounds
   * @param range - Data range with axis limits
   * @returns Array of grid line segments
   */
  static buildGridSegments(
    xTicks: number[],
    yTicks: number[],
    plot: Types.PlotArea,
    range: Types.DataRange
  ): Types.AxisSegment[] {
    const segments: Types.AxisSegment[] = []
    for (const tickX of xTicks) {
      const pixelX = Chart.dataXToPixel(tickX, plot, range)
      segments.push({ x0: pixelX, y0: plot.top, x1: pixelX, y1: plot.bottom })
    }
    for (const tickY of yTicks) {
      const pixelY = Chart.dataYToPixel(tickY, plot, range)
      segments.push({ x0: plot.axisLeft, y0: pixelY, x1: plot.axisRight, y1: pixelY })
    }
    return segments
  }

  /**
   * Builds digit glyphs for axis labels.
   * @description Tick label glyphs for X and Y.
   * @param xTicks - X-axis tick values
   * @param yTicks - Y-axis tick values
   * @param plot - Computed plot area bounds
   * @param range - Data range with axis limits
   * @param canvasHeight - Canvas height in pixels
   * @param maxYDigits - Maximum digit count on Y axis
   * @returns Array of digit glyph instances
   */
  static buildLabelGlyphs(
    xTicks: number[],
    yTicks: number[],
    plot: Types.PlotArea,
    range: Types.DataRange,
    canvasHeight: number,
    maxYDigits: number
  ): Types.GlyphInstance[] {
    const digits = Chart.digitMetrics(canvasHeight, maxYDigits)
    const glyphs: Types.GlyphInstance[] = []
    for (const tickX of xTicks) {
      const pixelX = Chart.dataXToPixel(tickX, plot, range)
      const digitValues = Chart.numberToDigits(tickX)
      const totalWidth = digitValues.length * (digits.width + digits.spacing) - digits.spacing
      let cursorX = pixelX - totalWidth / 2
      const cursorY = plot.bottom + digits.margin * 2
      if (cursorX < plot.left) {
        cursorX = plot.left
      }
      if (cursorX + totalWidth > plot.right) {
        cursorX = plot.right - totalWidth
      }
      for (const digitValue of digitValues) {
        glyphs.push({
          x: cursorX,
          y: cursorY,
          w: digits.width,
          h: digits.height,
          digit: digitValue
        })
        cursorX += digits.width + digits.spacing
      }
    }
    for (const tickY of yTicks) {
      const pixelY = Chart.dataYToPixel(tickY, plot, range)
      if (pixelY > plot.bottom - digits.height / 2) {
        continue
      }
      const digitValues = Chart.numberToDigits(tickY)
      const totalWidth = digitValues.length * (digits.width + digits.spacing) - digits.spacing
      let cursorX = plot.axisLeft - digits.margin * 2 - totalWidth
      const cursorY = pixelY - digits.height / 2
      for (const digitValue of digitValues) {
        glyphs.push({
          x: cursorX,
          y: cursorY,
          w: digits.width,
          h: digits.height,
          digit: digitValue
        })
        cursorX += digits.width + digits.spacing
      }
    }
    return glyphs
  }

  /**
   * Builds legend color swatch segments.
   * @description Swatch line segments per series color.
   * @param series - All data series
   * @param canvasWidth - Canvas width in pixels
   * @param canvasHeight - Canvas height in pixels
   * @param plot - Computed plot area bounds
   * @returns Swatch segments grouped by series color
   */
  static buildLegendSwatchSegments(
    series: Types.Series[],
    canvasWidth: number,
    canvasHeight: number,
    plot: Types.PlotArea
  ): Array<{ segments: Types.AxisSegment[]; color: string }> {
    const textScale = Chart.legendTextScale(canvasHeight)
    const charWidth = Math.round(Font.charWidth * textScale)
    const charHeight = Math.round(Font.charHeight * textScale)
    const swatchWidth = Math.round(charHeight * 1.8)
    const swatchGap = Math.round(charHeight * 0.6)
    const itemGap = Math.round(charHeight * 2.5)
    const swatchCenterY = plot.titleH + Math.round(plot.legendH / 2)
    const swatchThickness = Math.max(2, Math.round(charHeight * 0.18))
    const results: Array<{ segments: Types.AxisSegment[]; color: string }> = []
    let cursorX = Chart.legendStartX(series, plot, charWidth, swatchWidth, swatchGap, itemGap)
    for (const seriesItem of series) {
      const segments: Types.AxisSegment[] = []
      for (let offset = 0; offset < swatchThickness; offset++) {
        segments.push({
          x0: cursorX,
          y0: swatchCenterY + offset,
          x1: cursorX + swatchWidth,
          y1: swatchCenterY + offset
        })
      }
      results.push({ segments, color: seriesItem.color })
      const labelWidth = seriesItem.label.length * charWidth
      cursorX += swatchWidth + swatchGap + labelWidth + itemGap
      if (cursorX > canvasWidth) {
        break
      }
    }
    return results
  }

  /**
   * Builds legend label text glyphs.
   * @description Text glyphs per series for legend.
   * @param series - All data series
   * @param canvasWidth - Canvas width in pixels
   * @param canvasHeight - Canvas height in pixels
   * @param plot - Computed plot area bounds
   * @returns Text glyphs grouped by series color
   */
  static buildLegendTextGlyphs(
    series: Types.Series[],
    canvasWidth: number,
    canvasHeight: number,
    plot: Types.PlotArea
  ): Array<{ glyphs: Types.TextGlyph[]; color: string }> {
    const textScale = Chart.legendTextScale(canvasHeight)
    const charWidth = Math.round(Font.charWidth * textScale)
    const charHeight = Math.round(Font.charHeight * textScale)
    const swatchWidth = Math.round(charHeight * 1.8)
    const swatchGap = Math.round(charHeight * 0.6)
    const itemGap = Math.round(charHeight * 2.5)
    const centerY = plot.titleH + Math.round(plot.legendH / 2 - charHeight / 2)
    const results: Array<{ glyphs: Types.TextGlyph[]; color: string }> = []
    let cursorX = Chart.legendStartX(series, plot, charWidth, swatchWidth, swatchGap, itemGap)
    for (const seriesItem of series) {
      const glyphs: Types.TextGlyph[] = []
      let textX = cursorX + swatchWidth + swatchGap
      for (const character of seriesItem.label) {
        glyphs.push({
          x: textX,
          y: centerY,
          w: charWidth,
          h: charHeight,
          charIdx: Font.charIndex(character)
        })
        textX += charWidth
      }
      results.push({ glyphs, color: seriesItem.color })
      const labelWidth = seriesItem.label.length * charWidth
      cursorX += swatchWidth + swatchGap + labelWidth + itemGap
      if (cursorX > canvasWidth) {
        break
      }
    }
    return results
  }

  /**
   * Builds default line shader uniforms.
   * @description Plot and data bounds for line shader.
   * @param canvasWidth - Canvas width in pixels
   * @param canvasHeight - Canvas height in pixels
   * @param plot - Plot area bounds
   * @param range - Data range with axis limits
   * @returns LineUniforms with default color and width
   */
  static buildLineUniforms(
    canvasWidth: number,
    canvasHeight: number,
    plot: Types.PlotArea,
    range: Types.DataRange
  ): Types.LineUniforms {
    return {
      canvasWidth,
      canvasHeight,
      plotLeft: plot.left,
      plotTop: plot.top,
      plotWidth: plot.width,
      plotHeight: plot.height,
      dataMinX: range.minX,
      dataMaxX: range.maxX,
      dataMinY: range.minY,
      dataMaxY: range.maxY,
      lineWidth: 1,
      color: { r: 1, g: 1, b: 1, a: 1 }
    }
  }

  /**
   * Builds tick segments along both axes.
   * @description Short tick lines on X and Y axes.
   * @param xTicks - X-axis tick values
   * @param yTicks - Y-axis tick values
   * @param plot - Computed plot area bounds
   * @param range - Data range with axis limits
   * @param canvasHeight - Canvas height in pixels
   * @returns Array of tick line segments
   */
  static buildTickSegments(
    xTicks: number[],
    yTicks: number[],
    plot: Types.PlotArea,
    range: Types.DataRange,
    canvasHeight: number
  ): Types.AxisSegment[] {
    const segments: Types.AxisSegment[] = []
    const tickLength = Math.max(4, Math.round(canvasHeight * 0.006))
    for (const tickX of xTicks) {
      const pixelX = Chart.dataXToPixel(tickX, plot, range)
      segments.push({ x0: pixelX, y0: plot.bottom, x1: pixelX, y1: plot.bottom + tickLength })
    }
    for (const tickY of yTicks) {
      const pixelY = Chart.dataYToPixel(tickY, plot, range)
      segments.push({ x0: plot.axisLeft - tickLength, y0: pixelY, x1: plot.axisLeft, y1: pixelY })
    }
    return segments
  }

  /**
   * Returns evenly spaced axis tick values.
   * @description Nice step and optional force-include values.
   * @param min - Axis minimum value
   * @param max - Axis maximum value
   * @param forceInclude - Values to always include
   * @param targetCount - Desired number of ticks
   * @returns Sorted array of tick values
   */
  static buildTickValues(
    min: number,
    max: number,
    forceInclude?: number[],
    targetCount = 10
  ): number[] {
    const stepSize = Chart.niceStep(max - min, targetCount)
    const startTick = Math.ceil(min / stepSize) * stepSize
    const ticks: number[] = []
    let currentTick = startTick
    while (currentTick <= max + stepSize * 0.001) {
      ticks.push(parseFloat(currentTick.toPrecision(10)))
      currentTick += stepSize
    }
    if (forceInclude) {
      for (const value of forceInclude) {
        const alreadyIncluded = ticks.some((tick) => Math.abs(tick - value) < stepSize * 0.1)
        if (!alreadyIncluded && value >= min && value <= max) {
          ticks.push(value)
          ticks.sort((a, b) => a - b)
        }
      }
    }
    return ticks
  }

  /**
   * Builds centered title text glyphs.
   * @description Centered title with scaled font glyphs.
   * @param title - Chart title string
   * @param canvasWidth - Canvas width in pixels
   * @param canvasHeight - Canvas height in pixels
   * @param plot - Computed plot area bounds
   * @param hexColor - Hex color string for title text
   * @returns Glyphs and color for the title
   */
  static buildTitleTextGlyphs(
    title: string,
    canvasWidth: number,
    canvasHeight: number,
    plot: Types.PlotArea,
    hexColor: string
  ): { glyphs: Types.TextGlyph[]; color: string } {
    const textScale = Chart.legendTextScale(canvasHeight) * 1.4
    const charWidth = Math.round(Font.charWidth * textScale)
    const charHeight = Math.round(Font.charHeight * textScale)
    const totalWidth = title.length * charWidth
    const startX = Math.round((canvasWidth - totalWidth) / 2)
    const startY = plot.titlePadTop + Math.round(plot.titleH / 2 - charHeight / 2)
    const glyphs: Types.TextGlyph[] = []
    let cursorX = startX
    for (const character of title) {
      glyphs.push({
        x: cursorX,
        y: startY,
        w: charWidth,
        h: charHeight,
        charIdx: Font.charIndex(character)
      })
      cursorX += charWidth
    }
    return { glyphs, color: hexColor }
  }

  /**
   * Gets padded data range from series.
   * @description Min/max X and Y with padding.
   * @param series - All data series
   * @returns Data range with padded Y bounds
   */
  static computeDataRange(series: Types.Series[]): Types.DataRange {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const seriesItem of series) {
      for (const point of seriesItem.data) {
        if (point.x < minX) {
          minX = point.x
        }
        if (point.x > maxX) {
          maxX = point.x
        }
        if (point.y < minY) {
          minY = point.y
        }
        if (point.y > maxY) {
          maxY = point.y
        }
      }
    }
    minY = Math.min(0, minY)
    maxY = Math.max(0, maxY)
    const dataMinX = minX
    const dataMaxX = maxX
    if (minX === maxX) {
      minX = minX - 1
      maxX = maxX + 1
    }
    if (minY === maxY) {
      maxY = minY + 1
    }
    const ySpan = maxY - minY || 1
    maxY = maxY + ySpan * 0.06
    return { minX, maxX, minY, maxY, dataMinX, dataMaxX }
  }

  /**
   * Calculates plot area pixel boundaries.
   * @description Margins, axes, legend, title layout.
   * @param canvasWidth - Canvas width in pixels
   * @param canvasHeight - Canvas height in pixels
   * @param showLegend - Whether legend is visible
   * @param legendPosition - Legend alignment position
   * @param maxYDigits - Maximum Y-axis digit count
   * @param hasTitle - Whether a title is present
   * @returns Computed plot area bounds
   */
  static computePlotArea(
    canvasWidth: number,
    canvasHeight: number,
    showLegend: boolean,
    legendPosition: 'top-left' | 'top-right',
    maxYDigits: number,
    hasTitle: boolean
  ): Types.PlotArea {
    const digits = Chart.digitMetrics(canvasHeight, maxYDigits)
    const textScale = Chart.legendTextScale(canvasHeight)
    const legendCharHeight = Math.round(Font.charHeight * textScale)
    const yLabelWidth = maxYDigits * (digits.width + digits.spacing) - digits.spacing +
      digits.margin
    const xLabelHeight = digits.height + digits.margin * 2
    const xInset = Math.round(digits.width * 0.8)
    const marginLeft = yLabelWidth + digits.margin * 2
    const marginRight = Math.round(canvasWidth * 0.02)
    const titlePadTop = hasTitle ? digits.margin * 2 : 0
    const titleH = hasTitle ? legendCharHeight + digits.margin * 3 : 0
    const legendH = showLegend ? legendCharHeight + digits.margin * 3 : 0
    const labelHalfH = digits.height + digits.margin
    const marginTop = titlePadTop + titleH + legendH + labelHalfH
    const marginBottom = xLabelHeight + digits.margin * 3
    const axisLeft = marginLeft
    const axisRight = canvasWidth - marginRight
    const left = axisLeft + xInset
    const top = marginTop
    const right = axisRight - xInset
    const bottom = canvasHeight - marginBottom
    return {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
      axisLeft,
      axisRight,
      legendH,
      titleH,
      titlePadTop,
      legendPosition
    }
  }

  /**
   * Converts data X to pixel X.
   * @description Data space X to pixel X.
   * @param xValue - Data X value
   * @param plot - Computed plot area bounds
   * @param range - Data range with axis limits
   * @returns Pixel X coordinate
   */
  private static dataXToPixel(
    xValue: number,
    plot: Types.PlotArea,
    range: Types.DataRange
  ): number {
    return plot.left + ((xValue - range.minX) / (range.maxX - range.minX)) * plot.width
  }

  /**
   * Converts data Y to pixel Y.
   * @description Data space Y to pixel Y.
   * @param yValue - Data Y value
   * @param plot - Computed plot area bounds
   * @param range - Data range with axis limits
   * @returns Pixel Y coordinate
   */
  private static dataYToPixel(
    yValue: number,
    plot: Types.PlotArea,
    range: Types.DataRange
  ): number {
    return plot.top + (1 - (yValue - range.minY) / (range.maxY - range.minY)) * plot.height
  }

  /**
   * Gets digit glyph size and spacing.
   * @description Width, height, spacing, margin.
   * @param canvasHeight - Canvas height in pixels
   * @param maxYDigits - Maximum digit count on Y axis
   * @returns Width, height, spacing, and margin values
   */
  private static digitMetrics(
    canvasHeight: number,
    maxYDigits: number
  ): { width: number; height: number; spacing: number; margin: number } {
    const digitHeight = Math.round(canvasHeight * 0.015)
    const maxLabelPixels = Math.round(canvasHeight * 0.065)
    const rawWidth = Math.round(digitHeight * 0.7)
    const totalRaw = maxYDigits * rawWidth + (maxYDigits - 1) * Math.round(rawWidth * 0.25)
    const scaleRatio = totalRaw > maxLabelPixels ? maxLabelPixels / totalRaw : 1
    const digitWidth = Math.max(4, Math.round(rawWidth * scaleRatio))
    const digitSpacing = Math.max(1, Math.round(digitWidth * 0.25))
    const digitMargin = Math.max(4, Math.round(digitHeight * 0.5))
    return { width: digitWidth, height: digitHeight, spacing: digitSpacing, margin: digitMargin }
  }

  /**
   * Gets each legend item pixel width.
   * @description Swatch plus label width per item.
   * @param series - All data series
   * @param charWidth - Scaled character width
   * @param swatchWidth - Color swatch width
   * @param swatchGap - Gap between swatch and label
   * @param itemGap - Gap between legend items
   * @returns Array of item widths in pixels
   */
  private static legendItemWidths(
    series: Types.Series[],
    charWidth: number,
    swatchWidth: number,
    swatchGap: number,
    itemGap: number
  ): number[] {
    return series.map(
      (seriesItem) => swatchWidth + swatchGap + seriesItem.label.length * charWidth + itemGap
    )
  }

  /**
   * Gets legend starting X pixel.
   * @description Left or right align from plot.
   * @param series - All data series
   * @param plot - Computed plot area bounds
   * @param charWidth - Scaled character width
   * @param swatchWidth - Color swatch width
   * @param swatchGap - Gap between swatch and label
   * @param itemGap - Gap between legend items
   * @returns Starting X pixel coordinate
   */
  private static legendStartX(
    series: Types.Series[],
    plot: Types.PlotArea,
    charWidth: number,
    swatchWidth: number,
    swatchGap: number,
    itemGap: number
  ): number {
    if (plot.legendPosition === 'top-right') {
      const totalWidth =
        Chart.legendItemWidths(series, charWidth, swatchWidth, swatchGap, itemGap).reduce(
          (widthAcc, itemWidth) => widthAcc + itemWidth,
          0
        ) - itemGap
      return plot.axisRight - totalWidth
    }
    return plot.axisLeft
  }

  /**
   * Gets legend text scale for canvas.
   * @description Scale from canvas height.
   * @param canvasHeight - Canvas height in pixels
   * @returns Integer scale multiplier
   */
  private static legendTextScale(canvasHeight: number): number {
    return Math.max(1, Math.round(canvasHeight * 0.018) / Font.charHeight)
  }

  /**
   * Rounds step to clean readable value.
   * @description Nice step for tick spacing.
   * @param rangeSpan - Total axis span
   * @param targetTicks - Desired number of ticks
   * @returns Nice step size
   */
  private static niceStep(rangeSpan: number, targetTicks: number): number {
    const roughStep = rangeSpan / targetTicks
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)))
    const normalized = roughStep / magnitude
    let niceValue: number
    if (normalized < 1.5) {
      niceValue = 1
    } else if (normalized < 3.5) {
      niceValue = 2
    } else if (normalized < 7.5) {
      niceValue = 5
    } else {
      niceValue = 10
    }
    return niceValue * magnitude
  }

  /**
   * Breaks number into digit codes.
   * @description Digit codes; 10 is minus sign.
   * @param value - Numeric value to convert
   * @returns Digit codes where 10 represents minus sign
   */
  private static numberToDigits(value: number): number[] {
    const valueStr = String(Math.round(value))
    return valueStr.split('').map((char) => {
      if (char === '-') {
        return 10
      }
      return parseInt(char, 10)
    })
  }
}
