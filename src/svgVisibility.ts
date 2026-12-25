import DOMPurify from 'isomorphic-dompurify'

import {sanitizeSvg} from './svg'
import {isolatedImage, previewDraft} from './svgDraft'

function pixels(value: string | null) {
  return value && /^(?:\d+(?:\.\d+)?|\.\d+)(?:px)?$/.test(value) ? Number.parseFloat(value) : NaN
}

function contrast(root: Element): keyof typeof backdrop | undefined {
  const paintStyle = root.ownerDocument.createElement('span').style
  let light = false
  let dark = false
  const coloredBase = root.querySelector('linearGradient,radialGradient,rect[fill]')
  for (const element of root.querySelectorAll(
    'path,circle,ellipse,rect,line,polygon,polyline,text,tspan',
  )) {
    for (const paint of ['fill', 'stroke']) {
      const color =
        element
          .closest('[' + paint + ']')
          ?.getAttribute(paint)
          ?.trim()
          .toLowerCase() ?? (paint === 'fill' ? 'black' : 'none')
      if (color === 'none' || (paint === 'stroke' && coloredBase)) continue
      if (color === 'white') {
        light = true
        continue
      }
      if (color === 'black') {
        dark = true
        continue
      }
      // CSSOM normalizes percentages, short hex and fully opaque alpha to rgb().
      if (!/^(#|rgba?\()/.test(color)) continue
      paintStyle.color = ''
      paintStyle.color = color
      const rgb = paintStyle.color.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)
      if (!rgb) continue
      const channels = rgb.slice(1).map(Number)
      if (Math.min(...channels) >= 215) light = true
      if (Math.max(...channels) <= 80) dark = true
    }
  }
  return light && dark ? 'neutral' : light ? 'dark' : dark ? 'light' : undefined
}

// Geometry we can bound without guessing at transforms, strokes, fonts or CSS.
function trimBox(root: Element, width: number, height: number, left: number, top: number) {
  const shapes = root.querySelectorAll(':scope > :not(title,desc)')
  const shape = shapes.item(0)
  if (
    shapes.length !== 1 ||
    !shape ||
    shape.children.length ||
    !['circle', 'rect'].includes(shape.localName)
  )
    return undefined
  const radius = pixels(shape.getAttribute('r'))
  const circle = shape.localName === 'circle'
  const x = pixels(shape.getAttribute(circle ? 'cx' : 'x') ?? '0') - (circle ? radius : 0)
  const y = pixels(shape.getAttribute(circle ? 'cy' : 'y') ?? '0') - (circle ? radius : 0)
  const drawingWidth = circle ? 2 * radius : pixels(shape.getAttribute('width'))
  const drawingHeight = circle ? 2 * radius : pixels(shape.getAttribute('height'))
  if (
    drawingWidth > 0 &&
    drawingHeight > 0 &&
    drawingWidth <= width / 5 &&
    drawingHeight <= height / 5 &&
    x >= left &&
    y >= top &&
    x + drawingWidth <= left + width &&
    y + drawingHeight <= top + height
  ) {
    return [x, y, drawingWidth, drawingHeight].join(' ')
  }
  return undefined
}

function safeRepair(value: string, box: string, trim: boolean) {
  if (typeof DOMParser === 'undefined' || !previewDraft(value)) return undefined
  const root = new DOMParser().parseFromString(value, 'image/svg+xml').documentElement
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (
      !/^(svg|title|desc|circle|rect|path|g)$/.test(element.tagName) ||
      (element !== root && element.tagName === 'svg')
    )
      return undefined
    for (const attribute of element.attributes) {
      if (
        !/^(xmlns|viewBox|width|height|fill|r|rx|ry|x|y|cx|cy|d|role|aria-label)$/.test(
          attribute.name,
        ) ||
        /%|url\(/i.test(attribute.value)
      )
        return undefined
    }
  }
  if (trim && (root.hasAttribute('width') || root.hasAttribute('height'))) return undefined
  root.setAttribute('viewBox', box)
  return new XMLSerializer().serializeToString(root)
}

export function svgVisibility(value: string, thumbnail = false, sampleColor?: string) {
  const body = DOMPurify.sanitize(value, {RETURN_DOM: true})
  const root = body?.querySelector('svg')
  if (!body || !root) return {markup: sanitizeSvg(value)}
  const viewBox = root.getAttribute('viewBox')
  const dimensions =
    viewBox === null
      ? [0, 0, pixels(root.getAttribute('width')), pixels(root.getAttribute('height'))]
      : viewBox
          .trim()
          .split(/[\s,]+/)
          .map(Number)
  const [left, top, width, height] = dimensions
  const valid =
    dimensions.length === 4 && dimensions.every(Number.isFinite) && width > 0 && height > 0
  const trim =
    valid &&
    viewBox !== null &&
    !root.querySelector('style,[transform],[stroke],[style],[filter],[mask],[clip-path]') &&
    !root.matches('[transform],[stroke],[style],[filter],[mask],[clip-path]')
      ? trimBox(root, width, height, left, top)
      : undefined
  const box = viewBox === null && valid ? dimensions.join(' ') : trim
  // An img scales a fixed-size source even without a viewBox. Let the sample
  // viewport supply both dimensions, as CSS would on the inline SVG.
  let sample
  if (!thumbnail) {
    const original = root.cloneNode(true)
    if (original instanceof Element) {
      if (sampleColor && !original.hasAttribute('color'))
        original.setAttribute('color', sampleColor)
      original.removeAttribute('width')
      original.removeAttribute('height')
      sample = isolatedImage(sanitizeSvg(original.outerHTML))
    }
  }
  if (box) root.setAttribute('viewBox', box)
  return {
    markup: sanitizeSvg(body.innerHTML),
    sample,
    contrast: contrast(root),
    warning:
      viewBox === null
        ? 'Without a viewBox, this SVG may not scale on your site.'
        : trim
          ? spaceWarning
          : undefined,
    repair: box && !thumbnail ? safeRepair(value, box, Boolean(trim)) : undefined,
    action: trim ? 'Trim empty space' : 'Add viewBox',
  }
}

export const backdrop = {light: '#f6f7fa', dark: '#303641', neutral: '#858585'}

export const spaceWarning =
  'Most of this SVG is empty space, so the drawing may look tiny on your site.'

// getBBox needs a mounted SVG. Its bounds omit stroke and effects, so this
// zoom is only a viewing aid and never a proposed change to the file.
export function zoomPaths(host: ParentNode | null) {
  const root = host?.querySelector('svg')
  if (
    !root?.getBBox ||
    !root.querySelector('path') ||
    root.querySelector('style,filter,mask,clipPath,marker,svg')
  )
    return false
  const box = root
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  if (!box || box.length !== 4) return false
  const [left, top, width, height] = box
  let bounds
  try {
    bounds = root.getBBox()
  } catch {
    return false
  }
  const {x, y, width: drawingWidth, height: drawingHeight} = bounds
  if (!(
    drawingWidth > 0 &&
    drawingHeight > 0 &&
    drawingWidth <= width / 5 &&
    drawingHeight <= height / 5 &&
    x >= left &&
    y >= top &&
    x + drawingWidth <= left + width &&
    y + drawingHeight <= top + height
  ))
    return false
  const padding = Math.max(drawingWidth, drawingHeight) / 10
  root.setAttribute(
    'viewBox',
    [x - padding, y - padding, drawingWidth + 2 * padding, drawingHeight + 2 * padding].join(' '),
  )
  return true
}

// Measure the minimum stroke against the zoomed canvas. Using the full
// canvas first would turn a tiny outlined icon into a solid shape.
export function prepareThumbnail(host: ParentNode | null) {
  zoomPaths(host)
  const root = host?.querySelector('svg')
  const box = root
    ?.getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  if (!root || box?.length !== 4 || !box.every(Number.isFinite)) return
  const minimum = Math.max(box[2], box[3]) / 24
  for (const element of root.querySelectorAll('[stroke]')) {
    const stroke = pixels(element.getAttribute('stroke-width') ?? '1')
    if (stroke > 0 && stroke < minimum && !element.hasAttribute('vector-effect'))
      element.setAttribute('stroke-width', String(minimum))
  }
}
