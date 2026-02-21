/**
 * Pixel-space line segment.
 * @description Start and end coordinates.
 */
export interface AxisSegment {
  /** Start X in pixels. */
  x0: number
  /** Start Y in pixels. */
  y0: number
  /** End X in pixels. */
  x1: number
  /** End Y in pixels. */
  y1: number
}

/**
 * Canvas size and theme.
 * @description Width, height, and style.
 */
export interface Canvas {
  /** Width in pixels. */
  width: number
  /** Height in pixels. */
  height: number
  /** Color theme. */
  style: 'dark' | 'light'
}

/**
 * Normalized RGBA color.
 * @description Red, green, blue, alpha.
 */
export interface Color {
  /** Red channel 0–1. */
  r: number
  /** Green channel 0–1. */
  g: number
  /** Blue channel 0–1. */
  b: number
  /** Alpha channel 0–1. */
  a: number
}

/**
 * Axis range with padded bounds.
 * @description Min, max, and raw data bounds.
 */
export interface DataRange {
  /** X axis minimum. */
  minX: number
  /** X axis maximum. */
  maxX: number
  /** Y axis minimum. */
  minY: number
  /** Y axis maximum. */
  maxY: number
  /** Raw data X minimum. */
  dataMinX: number
  /** Raw data X maximum. */
  dataMaxX: number
}

/**
 * 7-segment digit glyph.
 * @description Position, size, digit code.
 */
export interface GlyphInstance {
  /** Left X in pixels. */
  x: number
  /** Top Y in pixels. */
  y: number
  /** Glyph width. */
  w: number
  /** Glyph height. */
  h: number
  /** Digit code 0–10. */
  digit: number
}

/**
 * WebGPU device and texture.
 * @description Active GPU context handle.
 */
export interface GpuContext {
  /** GPU device. */
  device: GPUDevice
  /** Render target texture. */
  texture: GPUTexture
  /** Texture width. */
  width: number
  /** Texture height. */
  height: number
}

/**
 * Chart header options.
 * @description Title and legend layout.
 */
export interface Layout {
  /** Centered chart title. */
  title?: string
  /** Show legend in header. */
  showLegend?: boolean
  /** Legend horizontal position. */
  legendPosition?: 'top-left' | 'top-right'
}

/**
 * Series line style options.
 * @description Width and dash pattern.
 */
export interface LineOptions {
  /** Line width in pixels. */
  width?: number
  /** Dash pattern. */
  dash?: 'solid' | 'dash' | 'dot'
}

/**
 * Line and marker shader uniforms.
 * @description Plot and data bounds for GPU.
 */
export interface LineUniforms {
  /** Canvas width. */
  canvasWidth: number
  /** Canvas height. */
  canvasHeight: number
  /** Plot left edge. */
  plotLeft: number
  /** Plot top edge. */
  plotTop: number
  /** Plot width. */
  plotWidth: number
  /** Plot height. */
  plotHeight: number
  /** Data X minimum. */
  dataMinX: number
  /** Data X maximum. */
  dataMaxX: number
  /** Data Y minimum. */
  dataMinY: number
  /** Data Y maximum. */
  dataMaxY: number
  /** Line width in pixels. */
  lineWidth: number
  /** Line or marker color. */
  color: Color
}

/**
 * Series marker style options.
 * @description Visibility and size.
 */
export interface MarkerOptions {
  /** Show marker at each point. */
  show?: boolean
  /** Marker diameter in pixels. */
  size?: number
}

/**
 * Plot area pixel bounds.
 * @description Left, right, top, bottom.
 */
export interface PlotArea {
  /** Plot left edge. */
  left: number
  /** Plot right edge. */
  right: number
  /** Plot top edge. */
  top: number
  /** Plot bottom edge. */
  bottom: number
  /** Plot width. */
  width: number
  /** Plot height. */
  height: number
  /** Y-axis left X. */
  axisLeft: number
  /** Y-axis right X. */
  axisRight: number
  /** Legend block height. */
  legendH: number
  /** Title block height. */
  titleH: number
  /** Title padding top. */
  titlePadTop: number
  /** Legend alignment. */
  legendPosition: 'top-left' | 'top-right'
}

/**
 * Single data series.
 * @description Label, points, color, style.
 */
export interface Series {
  /** Series name. */
  label: string
  /** Data points to plot. */
  data: Array<{ x: number; y: number }>
  /** Hex color string. */
  color: string
  /** Line style options. */
  line?: LineOptions
  /** Marker style options. */
  marker?: MarkerOptions
}

/**
 * Root shadeplot options.
 * @description Canvas, layout, series, output path.
 */
export interface ShadePlotOptions {
  /** Layout options. */
  layout?: Layout
  /** Canvas size and style. */
  canvas: Canvas
  /** Data series to render. */
  series: Series[]
  /** Output PNG path. */
  output: string
}

/**
 * Bitmap font glyph instance.
 * @description Position, size, char index.
 */
export interface TextGlyph {
  /** Left X in pixels. */
  x: number
  /** Top Y in pixels. */
  y: number
  /** Glyph width. */
  w: number
  /** Glyph height. */
  h: number
  /** Atlas character index. */
  charIdx: number
}
