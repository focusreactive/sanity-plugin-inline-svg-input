import DOMPurify from 'isomorphic-dompurify'
import {useEffect, useMemo, useRef, useState} from 'react'

import {inspectSvg, sanitizeSvg} from './svg'
import {geometryError, isolatedImage} from './svgDraft'
import {motion, stillMarkup} from './svgPlayback'

export const backdrop = {light: '#f6f7fa', dark: '#303641', neutral: '#858585'}
type Contrast = keyof typeof backdrop
type Theme = {background: number[]; color: string}

function pixels(value: string | null) {
  return value && /^(?:\d+(?:\.\d+)?|\.\d+)(?:px)?$/.test(value) ? Number.parseFloat(value) : NaN
}

// Keep reuse references inside an image document. Never enable use in inline markup.
function imageSource(value: string) {
  if (!/<use\b/i.test(value)) return sanitizeSvg(value)
  const body = DOMPurify.sanitize(value, {
    ADD_TAGS: ['use'],
    RETURN_DOM: true,
    FORBID_ATTR: ['xml:base'],
  })
  if (!body) return ''
  for (const use of body.querySelectorAll('use')) {
    for (const attribute of Array.from(use.attributes)) {
      if (attribute.localName === 'href' && !/^#[\w.-]+$/.test(attribute.value))
        use.removeAttributeNode(attribute)
    }
  }
  return body.innerHTML
}

function source(value: string, still: boolean) {
  const isolated = /<(?:style|use)\b/i.test(value)
  const clean = imageSource(value)
  const frozen = still ? stillMarkup(clean) : clean
  // A still without styles or reuse is set as innerHTML, so it goes through the sanitizer again.
  const markup = still && !isolated ? sanitizeSvg(frozen) : frozen
  const documentRoot = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
  const viewBox = documentRoot.getAttribute('viewBox')
  const dimensions =
    viewBox === null
      ? [
          0,
          0,
          pixels(documentRoot.getAttribute('width')),
          pixels(documentRoot.getAttribute('height')),
        ]
      : viewBox
          .trim()
          .split(/[\s,]+/)
          .map(Number)
  const valid =
    documentRoot.tagName === 'svg' &&
    dimensions.length === 4 &&
    dimensions.every(Number.isFinite) &&
    dimensions[2] > 0 &&
    dimensions[3] > 0 &&
    Boolean(inspectSvg(value)) &&
    !geometryError(value)
  const moving = motion.test(value)
  return {
    value,
    markup,
    isolated,
    documentRoot,
    dimensions,
    valid,
    moving,
    missing: viewBox === null && documentRoot.tagName === 'svg',
  }
}
type Source = ReturnType<typeof source>

function outerSize(value: string | null) {
  const match = /^(\d+(?:\.\d+)?|\.\d+)(px|em|rem|ex|pt|pc|mm|cm|in)?$/.exec(value?.trim() ?? '')
  return match && {number: Number.parseFloat(match[1]), unit: match[2] ?? 'px'}
}

/** The file with a new viewBox, or nothing when the change could damage it. */
function repair(original: string, box: number[]) {
  const root = new DOMParser().parseFromString(original, 'image/svg+xml').documentElement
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
    if (width.unit !== height.unit) return undefined
    const scale = Math.min(width.number / box[2], height.number / box[3])
    for (const [name, size, old] of [
      ['width', box[2], width],
      ['height', box[3], height],
    ] as const) {
      // Whole pixels, rounded up so that the drawing keeps its size.
      const exact = size * scale
      const round = old.unit === 'px' ? Math.ceil(exact - 1e-6) : Math.ceil(exact * 100) / 100
      const unit = root
        .getAttribute(name)
        ?.trim()
        .replace(/^[\d.]+/, '')
      root.setAttribute(name, Math.min(round, old.number) + (unit ?? ''))
    }
  }
  return new XMLSerializer().serializeToString(root.ownerDocument)
}

// The painted pixels are measured in an image, which loads nothing and has no fonts of the site.
// Where the real drawing can be larger than the measured one, a trim could cut it.
function canTrim(original: string) {
  const root = new DOMParser().parseFromString(original, 'image/svg+xml').documentElement
  const styles = Array.from(root.querySelectorAll('style'), (style) => style.textContent).join('\n')
  return (
    !root.querySelector('text') &&
    !/href\s*=\s*["'](?!#|data:)|url\(\s*["']?(?!["']?(?:#|data:))|@import/i.test(original) &&
    // A size from CSS wins over the attributes, and a stretched drawing would lose its shape.
    !/(?:^|[;\s])(?:width|height)\s*:/i.test(root.getAttribute('style') ?? '') &&
    !/\bsvg\b[^{}]*\{[^}]*\b(?:width|height)\s*:/i.test(styles) &&
    !/none|slice/.test(root.getAttribute('preserveAspectRatio') ?? '')
  )
}

// Rounds outwards to numbers a person can read, so that nothing painted is cut.
function roundBox([left, top, width, height]: number[]) {
  const digits = Math.max(0, 3 - Math.ceil(Math.log10(Math.max(width, height))))
  const factor = 10 ** digits
  const down = (value: number) => Math.floor(value * factor + 1e-6) / factor
  const up = (value: number) => Math.ceil(value * factor - 1e-6) / factor
  const start = [down(left), down(top)]
  return [
    ...start,
    ...[up(left + width) - start[0], up(top + height) - start[1]].map((value) =>
      Number(value.toFixed(digits)),
    ),
  ]
}

function theme(host: HTMLElement): Theme {
  let background = [255, 255, 255]
  for (let parent = host.parentElement; parent; parent = parent.parentElement) {
    const color = getComputedStyle(parent).backgroundColor
    if (!color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)') continue
    const channels = color.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)
    if (channels) {
      background = channels.slice(1).map(Number)
      break
    }
    const context = document.createElement('canvas').getContext('2d')
    if (context) {
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const data = context.getImageData(0, 0, 1, 1).data
      if (data[3] === 255) {
        background = Array.from(data.slice(0, 3))
        break
      }
    }
  }
  return {background, color: getComputedStyle(host.parentElement ?? host).color}
}

function drawing(input: Source, color: string, box?: number[]) {
  const root = input.documentRoot.ownerDocument.importNode(input.documentRoot, true)
  if (color && !root.hasAttribute('color')) root.setAttribute('color', color)
  if (box) root.setAttribute('viewBox', box.join(' '))
  return root
}

// Attributes that are a share of the canvas when they are left out.
const canvasDefaults = [
  {tags: ['mask'], units: 'maskUnits', needs: ['x', 'y', 'width', 'height']},
  {tags: ['filter'], units: 'filterUnits', needs: ['x', 'y', 'width', 'height']},
  {tags: ['linearGradient'], units: 'gradientUnits', needs: ['x2']},
  {tags: ['radialGradient'], units: 'gradientUnits', needs: ['cx', 'cy', 'r']},
]

function fillsViewport(root: Element, element: Element) {
  const lacks = (names: string[]) => names.some((name) => !element.hasAttribute(name))
  const {localName} = element
  if (localName === 'svg') return element !== root && lacks(['width', 'height'])
  if (localName === 'use') {
    const id = Array.from(element.attributes)
      .find((attribute) => attribute.name.replace('xlink:', '') === 'href')
      ?.value.slice(1)
    const target = Array.from(root.querySelectorAll('symbol,svg')).some((entry) => entry.id === id)
    return target && lacks(['width', 'height'])
  }
  return canvasDefaults.some(
    ({tags, units, needs}) =>
      tags.includes(localName) && element.getAttribute(units) === 'userSpaceOnUse' && lacks(needs),
  )
}

// A new viewBox changes the meaning of cx="50%" and can move a visible
// shape completely outside the crop. Root dimensions size the outer viewport.
function dependsOnViewport(root: Element) {
  const relative = /%|\d(?:[sld]?v(?:w|h|min|max|i|b))\b|@media/i
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (fillsViewport(root, element)) return true
    if (element.localName === 'style' && relative.test(element.textContent ?? '')) return true
    for (const attribute of element.attributes) {
      if (element === root && /^(width|height)$/.test(attribute.name)) continue
      if (
        /^(offset|fill|stroke|opacity|fill-opacity|stroke-opacity|stop-color|stop-opacity)$/.test(
          attribute.name,
        )
      )
        continue
      if (relative.test(attribute.value)) return true
    }
  }
  return false
}

async function measure(input: Source, appearance: Theme, thumbnail: boolean) {
  const [left, top, width, height] = input.dimensions
  const scale = (thumbnail ? 150 : 500) / Math.max(width, height)
  const columns = Math.max(1, Math.round(width * scale))
  const rows = Math.max(1, Math.round(height * scale))
  const root = drawing(input, appearance.color)
  // A standalone image without a viewBox would otherwise be clipped at its intrinsic size.
  root.setAttribute('viewBox', input.dimensions.join(' '))
  root.setAttribute('width', String(columns))
  root.setAttribute('height', String(rows))
  // A size in the file's own CSS would win, and the drawing would seem to fill only a part.
  root.setAttribute(
    'style',
    `${root.getAttribute('style') ?? ''};width:${columns}px!important;height:${rows}px!important`,
  )
  const url = isolatedImage(root.outerHTML)
  if (!url) return null
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = columns
  canvas.height = rows
  const context = canvas.getContext('2d', {willReadFrequently: true})
  if (!context) return null
  context.drawImage(image, 0, 0)
  const data = context.getImageData(0, 0, columns, rows).data
  let minimumX = columns,
    minimumY = rows,
    maximumX = -1,
    maximumY = -1
  let total = 0,
    exposed = 0,
    hidden = 0,
    light = 0,
    dark = 0
  const [red, green, blue] = appearance.background
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] / 255
    if (!alpha) continue
    const x = (index / 4) % columns,
      y = Math.floor(index / 4 / columns)
    minimumX = Math.min(minimumX, x)
    minimumY = Math.min(minimumY, y)
    maximumX = Math.max(maximumX, x)
    maximumY = Math.max(maximumY, y)
    const redPixel = data[index]
    const greenPixel = data[index + 1]
    const bluePixel = data[index + 2]
    total += alpha
    if (Math.min(redPixel, greenPixel, bluePixel) > 195) light += alpha
    if (Math.max(redPixel, greenPixel, bluePixel) < 105) dark += alpha

    // A white tick inside a solid badge already has its own background.
    // Check the silhouette, looking past one antialiased pixel on each side.
    if (
      x >= 2 &&
      y >= 2 &&
      x < columns - 2 &&
      y < rows - 2 &&
      data[index - 8 + 3] &&
      data[index + 8 + 3] &&
      data[index - columns * 8 + 3] &&
      data[index + columns * 8 + 3]
    )
      continue
    exposed += alpha
    const difference = Math.max(
      Math.abs(redPixel - red),
      Math.abs(greenPixel - green),
      Math.abs(bluePixel - blue),
    )
    if (difference < 60) hidden += alpha
  }
  if (!total) return null
  let contrast: Contrast | undefined
  if (hidden > exposed * 0.08) {
    if (light > total * 0.05 && dark > total * 0.05) contrast = 'neutral'
    else contrast = red + green + blue > 3 * 128 ? 'dark' : 'light'
  }
  const paintedWidth = ((maximumX + 1 - minimumX) * width) / columns
  const paintedHeight = ((maximumY + 1 - minimumY) * height) / rows
  const tiny = paintedWidth <= width / 5 && paintedHeight <= height / 5
  if (input.missing) {
    const box = input.dimensions
    return {
      contrast,
      tiny,
      box,
      spacious: false,
      repair: thumbnail ? undefined : repair(input.value, box),
    }
  }
  // The margin is the one the drawing already has on its tightest side, a tenth at most. A drawing
  // that touches an edge stays there, so a trim never adds space or moves artwork off centre.
  const blank = Math.min(minimumX, minimumY, columns - 1 - maximumX, rows - 1 - maximumY)
  const tenth = Math.max(paintedWidth, paintedHeight) / 10
  const margin = tiny ? tenth : Math.min(tenth, (blank * width) / columns)
  const crop = roundBox([
    left + (minimumX * width) / columns - margin,
    top + (minimumY * height) / rows - margin,
    paintedWidth + 2 * margin,
    paintedHeight + 2 * margin,
  ])
  // Less than a twentieth is the margin of an ordinary icon, not space worth cutting.
  const spacious = tiny || crop[2] < width * 0.95 || crop[3] < height * 0.95
  const possible = spacious && !dependsOnViewport(input.documentRoot)
  return {
    contrast,
    tiny,
    // Only a drawing that is hard to see is enlarged without being asked.
    box: tiny && possible ? crop : undefined,
    spacious,
    repair: possible && !thumbnail && canTrim(input.value) ? repair(input.value, crop) : undefined,
  }
}

/** Whether the drawing can be trimmed, or what stands in the way. */
export type TrimState =
  | 'ready'
  | 'measuring'
  | 'filled'
  | 'fixedSize'
  | 'moving'
  | 'unknown'
  | 'refused'

function trimState(
  input: Source,
  measured: boolean,
  measurement: Awaited<ReturnType<typeof measure>> | undefined,
): TrimState {
  if (input.moving) return 'moving'
  if (!input.valid) return 'refused'
  if (!measured) return 'measuring'
  if (!measurement) return 'unknown'
  if (measurement.repair) return input.missing ? 'fixedSize' : 'ready'
  return !input.missing && !measurement.spacious ? 'filled' : 'refused'
}

export function useSvgVisibility(
  value: string | undefined,
  thumbnail = false,
  background = 'Auto',
  still = false,
) {
  const host = useRef<HTMLDivElement>(null)
  const input = useMemo(
    () => (value && typeof DOMParser !== 'undefined' ? source(value, still) : null),
    [value, still],
  )
  const [result, setResult] = useState<{
    input: Source
    appearance: Theme
    measurement: Awaited<ReturnType<typeof measure>>
  }>()
  useEffect(() => {
    const element = host.current
    if (!element || !input) return undefined
    let revision = 0
    let previous = ''
    function update() {
      if (!element || !input) return
      const appearance = theme(element)
      const key = JSON.stringify(appearance)
      if (key === previous) return
      previous = key
      const request = ++revision
      const pending =
        input.valid && !input.moving ? measure(input, appearance, thumbnail) : Promise.resolve(null)
      void pending
        .catch(() => null)
        .then((measurement) => {
          if (request === revision && host.current === element)
            setResult({input, appearance, measurement})
          return undefined
        })
    }
    // StrictMode immediately cleans up the first effect. Skip its image decode.
    queueMicrotask(() => {
      if (!revision) update()
    })
    const observer = new MutationObserver(update)
    for (let parent = element.parentElement; parent; parent = parent.parentElement)
      observer.observe(parent, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-scheme', 'data-theme'],
      })
    const scheme = window.matchMedia?.('(prefers-color-scheme: dark)')
    scheme?.addEventListener('change', update)
    return () => {
      revision++
      observer.disconnect()
      scheme?.removeEventListener('change', update)
    }
  }, [input, thumbnail])
  const current = result?.input === input ? result : undefined
  const measurement = current?.measurement
  const contrast = measurement?.contrast
  const color =
    background === 'Dark'
      ? 'rgb(255, 255, 255)'
      : background === 'Light'
        ? 'rgb(23, 23, 23)'
        : (current?.appearance.color ?? '')
  return useMemo(() => {
    const attributes = {
      'data-svg-measured': current ? 'true' : undefined,
      'data-contrast': contrast,
    }
    if (!input)
      return {
        host,
        attributes,
        color,
        markup: value ? sanitizeSvg(value) : '',
        trim: 'refused' as const,
      }
    const box = measurement?.box
    let markup = input.isolated ? '' : input.markup
    if (box && !input.isolated) markup = sanitizeSvg(drawing(input, '', box).outerHTML)
    const image = input.isolated ? isolatedImage(drawing(input, color, box).outerHTML) : null
    let sample
    if (!thumbnail) {
      const original = drawing(input, color)
      original.removeAttribute('width')
      original.removeAttribute('height')
      sample = isolatedImage(original.outerHTML)
    }
    return {
      host,
      attributes,
      color,
      markup,
      image,
      sample,
      contrast,
      problem: input.missing
        ? ('fixedSize' as const)
        : measurement?.tiny
          ? ('tiny' as const)
          : undefined,
      repair: measurement?.repair,
      trim: trimState(input, Boolean(current), measurement),
    }
  }, [value, input, current, measurement, contrast, color, thumbnail])
}
// Measure the minimum stroke against the zoomed canvas. Using the full
// canvas first would turn a tiny outlined icon into a solid shape.
export function prepareThumbnail(host: ParentNode | null) {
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
