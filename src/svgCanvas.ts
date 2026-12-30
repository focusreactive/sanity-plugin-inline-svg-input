import {staysInFile} from './svgPlayback'

// What a new viewBox does to a file. It never changes a shape, but everything that takes its size
// from the canvas moves with it, and what an image cannot show is not where it was measured.

function parse(markup: string) {
  return new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
}

const relative = /%|\d(?:[sld]?v(?:w|h|min|max|i|b))\b|@media/i
const place = 'x y width height x1 y1 x2 y2 cx cy r fx fy fr'.split(' ')
const lengths = new Set([
  ...place,
  ...'rx ry dx dy refX refY markerWidth markerHeight startOffset textLength'.split(' '),
  ...'stroke-width stroke-dasharray stroke-dashoffset font-size letter-spacing'.split(' '),
  ...'word-spacing baseline-shift transform transform-origin style'.split(' '),
])
const region = ['x', 'y', 'width', 'height']
/** Elements that measure by the shape they are used on, unless their units say otherwise. */
const servers: Record<string, {units: string; needs: string[]} | undefined> = {
  linearGradient: {units: 'gradientUnits', needs: ['x2']},
  radialGradient: {units: 'gradientUnits', needs: ['cx', 'cy', 'r']},
  pattern: {units: 'patternUnits', needs: []},
  mask: {units: 'maskUnits', needs: region},
  filter: {units: 'filterUnits', needs: region},
}

/** Whether something in the drawing is a share of the canvas, such as cx="50%". */
export function dependsOnCanvas(root: Element) {
  const elements = [root, ...root.querySelectorAll('*')]
  const named = new Map(elements.map((element) => [element.id, element]))
  function target(element: Element) {
    const link = element.getAttribute('href') ?? element.getAttribute('xlink:href')
    return link?.startsWith('#') ? named.get(link.slice(1)) : undefined
  }
  // A gradient or a pattern takes what it lacks from the one it refers to.
  function find(element: Element, name: string) {
    let current: Element | undefined = element
    for (let step = 0; current && step < 9; step++) {
      const value = current.getAttribute(name)
      if (value !== null) return value
      current = target(current)
    }
    return null
  }
  return elements.some((element) => {
    const {localName} = element
    if (localName === 'style') return relative.test(element.textContent ?? '')
    // Without a size of its own, a nested drawing or a reused symbol fills the canvas.
    const unsized = !element.hasAttribute('width') || !element.hasAttribute('height')
    if (localName === 'svg' && element !== root && unsized) return true
    if (localName === 'use' && unsized && target(element)?.localName === 'symbol') return true
    const server = servers[localName]
    const byCanvas = server && find(element, server.units) === 'userSpaceOnUse'
    // What is left out here is a share of the canvas too.
    if (byCanvas && server.needs.some((name) => find(element, name) === null)) return true
    return Array.from(element.attributes).some(
      ({localName: name, value}) =>
        lengths.has(name) &&
        relative.test(value) &&
        !(element === root && (name === 'width' || name === 'height')) &&
        !(server && !byCanvas && place.includes(name)),
    )
  })
}

function setsRootSize(root: Element, styles: string) {
  const size = /(?<![\w-])(?:width|height)\s*:/i
  if (size.test(root.getAttribute('style') ?? '')) return true
  return styles.split('}').some((rule) => {
    const [selector, body] = rule.split('{').slice(-2)
    if (!body || !size.test(body)) return false
    try {
      return root.matches(selector)
    } catch {
      return false
    }
  })
}

/**
 * Whether the painted pixels tell where the drawing ends. They are measured in an image, which
 * loads nothing and has no fonts of the site, so a trim could cut what is larger or missing there.
 */
export function canTrim(original: string) {
  const root = parse(original)
  const styles = Array.from(root.querySelectorAll('style'), (style) => style.textContent).join('\n')
  const complete = [root, ...root.querySelectorAll('*')].every(
    (element) =>
      element.localName !== 'text' &&
      // A link loads nothing by itself.
      (element.localName === 'a' ||
        Array.from(element.attributes).every((attribute) => staysInFile(element, attribute))),
  )
  return (
    complete &&
    !/url\s*\(|@import/i.test(styles.replace(/url\(\s*#[\w.-]+\s*\)/gi, '')) &&
    // Such a line has the same width at every size, so it is thinner in the large measured image.
    !/vector-effect/i.test(original) &&
    !/none|slice/.test(root.getAttribute('preserveAspectRatio') ?? '') &&
    // A size in CSS wins over the attributes and would keep the old shape.
    !setsRootSize(root, styles) &&
    !dependsOnCanvas(root)
  )
}

function outerSize(value: string | null) {
  const match = /^(\d+(?:\.\d+)?|\.\d+)(px|em|rem|ex|pt|pc|mm|cm|in)?$/.exec(value?.trim() ?? '')
  return match && {number: Number.parseFloat(match[1]), unit: match[2] ?? ''}
}

/** The file with a new viewBox and nothing else changed, or nothing when it is not safe to save. */
export function withCanvas(original: string, box: number[]) {
  const root = parse(original)
  if (
    root.tagName !== 'svg' ||
    /<(?:script|foreignObject)\b|\son\w+\s*=|javascript:|<!DOCTYPE/i.test(original)
  )
    return undefined
  root.setAttribute('viewBox', box.join(' '))
  // An outer size in the old shape would bring the empty space back. The new shape fits inside it.
  const width = outerSize(root.getAttribute('width'))
  const height = outerSize(root.getAttribute('height'))
  if (width && height) {
    if ((width.unit || 'px') !== (height.unit || 'px')) return undefined
    const scale = Math.min(width.number / box[2], height.number / box[3])
    const resize = (name: string, size: number, old: typeof width) => {
      // Whole pixels, rounded up so that the drawing keeps its size.
      const digits = /^(?:px)?$/.test(old.unit) ? 1 : 100
      const rounded = Math.ceil(size * scale * digits - 1e-6) / digits
      root.setAttribute(name, Math.min(rounded, old.number) + old.unit)
    }
    resize('width', box[2], width)
    resize('height', box[3], height)
  }
  return new XMLSerializer().serializeToString(root.ownerDocument)
}
