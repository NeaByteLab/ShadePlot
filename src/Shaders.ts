/** WGSL: data point to clip space. */
const fnDataToClip = /* wgsl */ `
fn dataToClip(
  point: vec2<f32>,
  minX: f32, maxX: f32,
  minY: f32, maxY: f32,
  plotLeft: f32, plotTop: f32,
  plotWidth: f32, plotHeight: f32,
  canvasWidth: f32, canvasHeight: f32
) -> vec2<f32> {
  let normalizedX = (point.x - minX) / (maxX - minX);
  let normalizedY = (point.y - minY) / (maxY - minY);
  let pixelX = plotLeft + normalizedX * plotWidth;
  let pixelY = plotTop + (1.0 - normalizedY) * plotHeight;
  let clipX = (pixelX / canvasWidth) * 2.0 - 1.0;
  let clipY = 1.0 - (pixelY / canvasHeight) * 2.0;
  return vec2<f32>(clipX, clipY);
}
`
/** WGSL: pixel position to clip space. */
const fnPixelToClip = /* wgsl */ `
fn pixelToClip(pixelX: f32, pixelY: f32, canvasWidth: f32, canvasHeight: f32) -> vec2<f32> {
  return vec2<f32>(
    (pixelX / canvasWidth) * 2.0 - 1.0,
    1.0 - (pixelY / canvasHeight) * 2.0
  );
}
`

/**
 * WGSL sources for render passes.
 * @description One static property per shader stage.
 */
export default class Shaders {
  /** Axis and grid line vertex shader. */
  static readonly axisVertex = /* wgsl */ `
struct AxisUniforms {
  canvasWidth: f32,
  canvasHeight: f32,
  color: vec4<f32>,
}
@group(0) @binding(0) var<uniform> uniforms: AxisUniforms;
@group(0) @binding(1) var<storage, read> points: array<vec2<f32>>;
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec4<f32>,
}
${fnPixelToClip}
@vertex
fn vsMain(@builtin(vertex_index) vertexIdx: u32) -> VertexOutput {
  let segmentIndex = vertexIdx / 6u;
  let localIndex = vertexIdx % 6u;
  let pointA = points[segmentIndex * 2u];
  let pointB = points[segmentIndex * 2u + 1u];
  let clipA = pixelToClip(pointA.x, pointA.y, uniforms.canvasWidth, uniforms.canvasHeight);
  let clipB = pixelToClip(pointB.x, pointB.y, uniforms.canvasWidth, uniforms.canvasHeight);
  let direction = normalize(clipB - clipA);
  let normal = vec2<f32>(-direction.y, direction.x);
  let halfW = 1.0 / uniforms.canvasWidth;
  let halfH = 1.0 / uniforms.canvasHeight;
  let offset = vec2<f32>(normal.x * halfW, normal.y * halfH);
  var corners = array<vec2<f32>, 6>(
    clipA - offset, clipA + offset, clipB + offset,
    clipA - offset, clipB + offset, clipB - offset,
  );
  var vertOut: VertexOutput;
  vertOut.position = vec4<f32>(corners[localIndex], 0.0, 1.0);
  vertOut.color = uniforms.color;
  return vertOut;
}
`
  /** Solid uniform color fragment shader. */
  static readonly colorFragment = /* wgsl */ `
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec4<f32>,
}
@fragment
fn fsMain(in: VertexOutput) -> @location(0) vec4<f32> {
  return in.color;
}
`
  /** SDF digit glyph shader. */
  static readonly digitGlyph = /* wgsl */ `
${fnPixelToClip}
struct DigitUniforms {
  canvasWidth: f32,
  canvasHeight: f32,
  color: vec4<f32>,
}
@group(0) @binding(0) var<uniform> uniforms: DigitUniforms;
struct GlyphInstance {
  x: f32,
  y: f32,
  w: f32,
  h: f32,
  digit: u32,
  pad0: u32,
  pad1: u32,
  pad2: u32,
}
@group(0) @binding(1) var<storage, read> glyphs: array<GlyphInstance>;
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec4<f32>,
  @location(1) uv: vec2<f32>,
  @location(2) @interpolate(flat) digit: u32,
}
@vertex
fn vsMain(@builtin(vertex_index) vertexIdx: u32) -> VertexOutput {
  let glyphIndex = vertexIdx / 6u;
  let localIndex = vertexIdx % 6u;
  let glyph = glyphs[glyphIndex];
  let rectX0 = glyph.x;
  let rectY0 = glyph.y;
  let rectX1 = glyph.x + glyph.w;
  let rectY1 = glyph.y + glyph.h;
  var corners = array<vec2<f32>, 6>(
    vec2<f32>(rectX0, rectY0), vec2<f32>(rectX1, rectY0), vec2<f32>(rectX1, rectY1),
    vec2<f32>(rectX0, rectY0), vec2<f32>(rectX1, rectY1), vec2<f32>(rectX0, rectY1),
  );
  var uvs = array<vec2<f32>, 6>(
    vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 0.0), vec2<f32>(1.0, 1.0),
    vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0), vec2<f32>(0.0, 1.0),
  );
  let pixelPos = corners[localIndex];
  let clipPos = pixelToClip(pixelPos.x, pixelPos.y, uniforms.canvasWidth, uniforms.canvasHeight);
  var vertOut: VertexOutput;
  vertOut.position = vec4<f32>(clipPos, 0.0, 1.0);
  vertOut.color = uniforms.color;
  vertOut.uv = uvs[localIndex];
  vertOut.digit = glyph.digit;
  return vertOut;
}
fn sdfHBar(point: vec2<f32>, centerY: f32, halfThickness: f32, x0: f32, x1: f32) -> f32 {
  let distX = max(x0 - point.x, point.x - x1);
  let distY = abs(point.y - centerY) - halfThickness;
  let outerDist = length(vec2<f32>(max(distX, 0.0), max(distY, 0.0)));
  let innerDist = min(max(distX, distY), 0.0);
  return outerDist + innerDist;
}
fn sdfVBar(point: vec2<f32>, centerX: f32, halfThickness: f32, y0: f32, y1: f32) -> f32 {
  let distY = max(y0 - point.y, point.y - y1);
  let distX = abs(point.x - centerX) - halfThickness;
  let outerDist = length(vec2<f32>(max(distX, 0.0), max(distY, 0.0)));
  let innerDist = min(max(distX, distY), 0.0);
  return outerDist + innerDist;
}
fn seg7(digitValue: u32, uv: vec2<f32>) -> f32 {
  let halfThickness = 0.09;
  let midY = 0.5;
  let inset = 0.05;
  let antiAlias = 0.04;
  let segA = sdfHBar(uv, inset,       halfThickness, inset, 1.0 - inset);
  let segG = sdfHBar(uv, midY,        halfThickness, inset, 1.0 - inset);
  let segD = sdfHBar(uv, 1.0 - inset, halfThickness, inset, 1.0 - inset);
  let segF = sdfVBar(uv, inset,        halfThickness, inset, midY);
  let segE = sdfVBar(uv, inset,        halfThickness, midY,  1.0 - inset);
  let segB = sdfVBar(uv, 1.0 - inset, halfThickness, inset, midY);
  let segC = sdfVBar(uv, 1.0 - inset, halfThickness, midY,  1.0 - inset);
  var segMasks = array<u32, 11>(
    0x3fu, 0x06u, 0x5bu, 0x4fu, 0x66u,
    0x6du, 0x7du, 0x07u, 0x7fu, 0x6fu,
    0x40u,
  );
  let mask = segMasks[min(digitValue, 10u)];
  var dist = 1.0;
  if (mask & 0x01u) != 0u {
    dist = min(dist, segA);
  }
  if (mask & 0x02u) != 0u {
    dist = min(dist, segB);
  }
  if (mask & 0x04u) != 0u {
    dist = min(dist, segC);
  }
  if (mask & 0x08u) != 0u {
    dist = min(dist, segD);
  }
  if (mask & 0x10u) != 0u {
    dist = min(dist, segE);
  }
  if (mask & 0x20u) != 0u {
    dist = min(dist, segF);
  }
  if (mask & 0x40u) != 0u {
    dist = min(dist, segG);
  }
  return 1.0 - smoothstep(-antiAlias, antiAlias, dist);
}
@fragment
fn fsMain(in: VertexOutput) -> @location(0) vec4<f32> {
  let alpha = seg7(in.digit, in.uv);
  if alpha < 0.05 {
    discard;
  }
  return vec4<f32>(in.color.rgb, in.color.a * alpha);
}
`
  /** Thick polyline series vertex shader. */
  static readonly lineVertex = /* wgsl */ `
struct Uniforms {
  canvasWidth: f32,
  canvasHeight: f32,
  plotLeft: f32,
  plotTop: f32,
  plotWidth: f32,
  plotHeight: f32,
  dataMinX: f32,
  dataMaxX: f32,
  dataMinY: f32,
  dataMaxY: f32,
  lineWidth: f32,
  pad0: f32,
  color: vec4<f32>,
}
@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var<storage, read> points: array<vec2<f32>>;
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec4<f32>,
}
${fnDataToClip}
@vertex
fn vsMain(@builtin(vertex_index) vertexIdx: u32) -> VertexOutput {
  let segmentIndex = vertexIdx / 6u;
  let localIndex = vertexIdx % 6u;
  let pointA = points[segmentIndex];
  let pointB = points[segmentIndex + 1u];
  let clipA = dataToClip(pointA, uniforms.dataMinX, uniforms.dataMaxX, uniforms.dataMinY, uniforms.dataMaxY,
                         uniforms.plotLeft, uniforms.plotTop, uniforms.plotWidth, uniforms.plotHeight,
                         uniforms.canvasWidth, uniforms.canvasHeight);
  let clipB = dataToClip(pointB, uniforms.dataMinX, uniforms.dataMaxX, uniforms.dataMinY, uniforms.dataMaxY,
                         uniforms.plotLeft, uniforms.plotTop, uniforms.plotWidth, uniforms.plotHeight,
                         uniforms.canvasWidth, uniforms.canvasHeight);
  let direction = normalize(clipB - clipA);
  let normal = vec2<f32>(-direction.y, direction.x);
  let halfW = uniforms.lineWidth / uniforms.canvasWidth;
  let halfH = uniforms.lineWidth / uniforms.canvasHeight;
  let offset = vec2<f32>(normal.x * halfW, normal.y * halfH);
  var corners = array<vec2<f32>, 6>(
    clipA - offset, clipA + offset, clipB + offset,
    clipA - offset, clipB + offset, clipB - offset,
  );
  var vertOut: VertexOutput;
  vertOut.position = vec4<f32>(corners[localIndex], 0.0, 1.0);
  vertOut.color = uniforms.color;
  return vertOut;
}
`
  /** Anti-aliased circle marker fragment shader. */
  static readonly markerFragment = /* wgsl */ `
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec4<f32>,
  @location(1) uv: vec2<f32>,
}
@fragment
fn fsMain(in: VertexOutput) -> @location(0) vec4<f32> {
  let distFromCenter = distance(in.uv, vec2<f32>(0.5, 0.5));
  if distFromCenter > 0.5 {
    discard;
  }
  return in.color;
}
`
  /** Marker quad expansion vertex shader. */
  static readonly markerVertex = /* wgsl */ `
struct Uniforms {
  canvasWidth: f32,
  canvasHeight: f32,
  plotLeft: f32,
  plotTop: f32,
  plotWidth: f32,
  plotHeight: f32,
  dataMinX: f32,
  dataMaxX: f32,
  dataMinY: f32,
  dataMaxY: f32,
  markerSize: f32,
  pad0: f32,
  color: vec4<f32>,
}
@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var<storage, read> points: array<vec2<f32>>;
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec4<f32>,
  @location(1) uv: vec2<f32>,
}
${fnDataToClip}
@vertex
fn vsMain(@builtin(vertex_index) vertexIdx: u32) -> VertexOutput {
  let pointIndex = vertexIdx / 6u;
  let localIndex = vertexIdx % 6u;
  let center = dataToClip(points[pointIndex], uniforms.dataMinX, uniforms.dataMaxX, uniforms.dataMinY, uniforms.dataMaxY, uniforms.plotLeft, uniforms.plotTop, uniforms.plotWidth, uniforms.plotHeight,
                          uniforms.canvasWidth, uniforms.canvasHeight);
  let halfW = uniforms.markerSize / uniforms.canvasWidth;
  let halfH = uniforms.markerSize / uniforms.canvasHeight;
  var offsets = array<vec2<f32>, 6>(
    vec2<f32>(-halfW, -halfH), vec2<f32>(halfW, -halfH), vec2<f32>(halfW, halfH),
    vec2<f32>(-halfW, -halfH), vec2<f32>(halfW, halfH),  vec2<f32>(-halfW, halfH),
  );
  var uvs = array<vec2<f32>, 6>(
    vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 0.0), vec2<f32>(1.0, 1.0),
    vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0), vec2<f32>(0.0, 1.0),
  );
  var vertOut: VertexOutput;
  vertOut.position = vec4<f32>(center + offsets[localIndex], 0.0, 1.0);
  vertOut.color = uniforms.color;
  vertOut.uv = uvs[localIndex];
  return vertOut;
}
`
  /** Font atlas text glyph shader. */
  static readonly textGlyph = /* wgsl */ `
${fnPixelToClip}
struct Uniforms {
  canvasWidth: f32,
  canvasHeight: f32,
  pad0: f32,
  pad1: f32,
  color: vec4<f32>,
}
struct GlyphData {
  x: f32,
  y: f32,
  w: f32,
  h: f32,
  charIdx: u32,
  totalChars: u32,
  pad0: u32,
  pad1: u32,
}
@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var<storage, read> glyphs: array<GlyphData>;
@group(0) @binding(2) var atlas: texture_2d<f32>;
@group(0) @binding(3) var atlasSampler: sampler;
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) color: vec4<f32>,
  @location(2) @interpolate(flat) charIdx: u32,
  @location(3) @interpolate(flat) totalChars: u32,
}
@vertex
fn vsMain(@builtin(vertex_index) vertexIdx: u32) -> VertexOutput {
  let glyphIndex = vertexIdx / 6u;
  let localIndex = vertexIdx % 6u;
  let glyph = glyphs[glyphIndex];
  let cornerUvs = array<vec2<f32>, 6>(
    vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(0.0, 1.0),
    vec2(1.0, 0.0), vec2(1.0, 1.0), vec2(0.0, 1.0),
  );
  let cornerUv = cornerUvs[localIndex];
  let pixelX = glyph.x + cornerUv.x * glyph.w;
  let pixelY = glyph.y + cornerUv.y * glyph.h;
  let clipPos = pixelToClip(pixelX, pixelY, uniforms.canvasWidth, uniforms.canvasHeight);
  var vertOut: VertexOutput;
  vertOut.position = vec4<f32>(clipPos, 0.0, 1.0);
  vertOut.uv = cornerUv;
  vertOut.color = uniforms.color;
  vertOut.charIdx = glyph.charIdx;
  vertOut.totalChars = glyph.totalChars;
  return vertOut;
}
@fragment
fn fsMain(in: VertexOutput) -> @location(0) vec4<f32> {
  let atlasWidth = f32(in.totalChars);
  let atlasU = (f32(in.charIdx) + in.uv.x) / atlasWidth;
  let atlasV = in.uv.y;
  let sample = textureSample(atlas, atlasSampler, vec2<f32>(atlasU, atlasV));
  let alpha = sample.r * in.color.a;
  if alpha < 0.05 {
    discard;
  }
  return vec4<f32>(in.color.rgb, alpha);
}
`
}
