import DOMPurify from 'isomorphic-dompurify'

import {inspectSvg, sanitizeSvg} from './svg'

const namespace = 'http://www.w3.org/2000/svg'

function parseRoot(markup: string) {
  return new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
}

const numberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i

function validPath(data: string) {
  const path = data.trim().replace(/\s+/g, ' ')
  if (!/^[Mm][\d.eE+ ,MmLlHhVvCcSsQqTtAaZz-]+$/.test(path)) return false
  if (globalThis.CSS?.supports?.('offset-path', 'path("M0 0L1 1")')) {
    return CSS.supports('offset-path', 'path("' + path + '")')
  }
  // Older engines lack CSS path support. Check each command and its repeated argument groups.
  const counts: Record<string, number> = {
    M: 2,
    L: 2,
    H: 1,
    V: 1,
    C: 6,
    S: 4,
    Q: 4,
    T: 2,
    A: 7,
    Z: 0,
  }
  let remaining = path
  while (remaining) {
    const command = remaining.charAt(0).toUpperCase()
    const count = counts[command]
    if (count === undefined) return false
    remaining = remaining.slice(1).trimStart()
    if (!count) continue
    let index = 0
    do {
      if (index && remaining.startsWith(',')) remaining = remaining.slice(1).trimStart()
      const position = index % count
      const pattern =
        command === 'A' && (position === 3 || position === 4) ? /^[01]/ : numberPattern
      const token = remaining.match(pattern)?.[0]
      if (!token || !Number.isFinite(Number(token))) return false
      remaining = remaining.slice(token.length).trimStart()
      index++
    } while (remaining && !/^[a-z]/i.test(remaining))
    if (index % count) return false
  }
  return true
}

export function geometryError(markup: string) {
  const root = parseRoot(markup)
  for (const element of root.ownerDocument.querySelectorAll('[viewBox],[r],[rx],[ry],path[d]')) {
    const viewBox = element.getAttribute('viewBox')
    if (viewBox !== null) {
      const parts = viewBox.trim().split(/\s*,\s*|\s+/)
      if (
        parts.length !== 4 ||
        parts.some(
          (part) =>
            !part || part.match(numberPattern)?.[0] !== part || !Number.isFinite(Number(part)),
        ) ||
        Number(parts[2]) <= 0 ||
        Number(parts[3]) <= 0
      )
        return 'Use four viewBox numbers with positive width and height.'
    }
    for (const name of ['r', 'rx', 'ry']) {
      const radius = element.getAttribute(name)?.trim()
      if (radius === undefined) continue
      const amount = radius.match(numberPattern)?.[0]
      if (
        !amount ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) < 0 ||
        !/^(%|px|em|ex|rem|cm|mm|in|pt|pc|vw|vh|vmin|vmax)?$/i.test(radius.slice(amount.length))
      )
        return 'Use a non-negative number for each radius.'
    }
    if (element.tagName === 'path' && !validPath(element.getAttribute('d') ?? ''))
      return 'Check the path commands and their coordinates.'
  }
  return null
}

export function previewDraft(markup: string, error = geometryError(markup), color?: string) {
  if (error) return null
  if (/<!DOCTYPE|<\?(?!xml\s)/i.test(markup) || !inspectSvg(markup)) return null
  const root = parseRoot(markup)
  // DOMPurify allows stylesheets and remote resources. A saved draft will also render inline.
  for (const element of root.ownerDocument.querySelectorAll('*')) {
    if (
      element.namespaceURI !== root.namespaceURI ||
      !/^(svg|g|defs|symbol|title|desc|path|circle|rect|ellipse|line|polygon|polyline|text|tspan|linearGradient|radialGradient|stop|clipPath|mask|pattern|marker|filter|fe[A-Z]\w*)$/.test(
        element.tagName,
      )
    )
      return null
    const names = new Set<string>()
    for (const attribute of element.attributes) {
      const name = attribute.localName.toLowerCase()
      if (names.has(name) || /^(on|style$|href$|src$|base$)/.test(name)) return null
      names.add(name)
      if (
        /\\|\/\*|url\s*\(/i.test(attribute.value) &&
        !/^url\(#[\w.-]+\)$/.test(attribute.value.trim())
      )
        return null
    }
  }
  const clean = sanitizeSvg(markup)
  if (
    !clean ||
    DOMPurify.removed.some(
      (entry) => 'attribute' in entry || entry.element.nodeType === Node.ELEMENT_NODE,
    )
  )
    return null
  return isolatedImage(clean, color)
}

export function isolatedImage(clean: string, color?: string) {
  // Standalone SVG images need a namespace, even when the inline source omits it.
  const image = parseRoot(clean)
  if (image.tagName !== 'svg') return null
  image.setAttribute('xmlns', namespace)
  if (color && !image.hasAttribute('color')) image.setAttribute('color', color)
  return (
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(new XMLSerializer().serializeToString(image))
  )
}

function literalColor(value: string) {
  const color = value.trim().toLowerCase()
  if (/^#[\da-f]{6}$/.test(color)) return color
  if (/^#[\da-f]{3}$/.test(color)) return color.replace(/[\da-f]/g, '$&$&')
  const named: Record<string, string> = {
    red: '#ff0000',
    green: '#008000',
    blue: '#0000ff',
    black: '#000000',
    white: '#ffffff',
  }
  return Object.hasOwn(named, color) ? named[color] : null
}

function paints(root: Element) {
  const groups = new Map<string, Attr[]>()
  for (const element of root.ownerDocument.querySelectorAll('[fill],[stroke],[stop-color]')) {
    for (const name of ['fill', 'stroke', 'stop-color']) {
      const paint = element.getAttributeNode(name)
      if (!paint) continue
      const color = literalColor(paint.value)
      if (!color) continue
      if (!groups.has(color)) groups.set(color, [])
      groups.get(color)?.push(paint)
    }
  }
  return groups
}

function directTitle(root: Element) {
  return Array.from(root.children).find((child) => child.tagName === 'title')
}

function accessibleName(root: Element) {
  const referenced = root
    .getAttribute('aria-labelledby')
    ?.trim()
    .split(/\s+/)
    .map((identifier) => {
      const target = root.ownerDocument.getElementById(identifier)
      return target?.getAttribute('aria-label')?.trim() || target?.textContent?.trim()
    })
    .filter(Boolean)
    .join(' ')
  return (
    referenced || root.getAttribute('aria-label')?.trim() || directTitle(root)?.textContent || ''
  )
}

export function visualFields(markup: string) {
  const root = parseRoot(markup)
  return {
    title: accessibleName(root),
    colors: Array.from(paints(root).keys()),
  }
}

export function editDrawing(markup: string, fields: ReturnType<typeof visualFields>) {
  const root = parseRoot(markup)
  let index = 0
  for (const group of paints(root).values()) {
    const color = fields.colors[index++]
    for (const paint of group) if (color && literalColor(paint.value) !== color) paint.value = color
  }
  let title = directTitle(root)
  if (fields.title !== accessibleName(root)) {
    if (!title) {
      title = root.ownerDocument.createElementNS(root.namespaceURI, 'title')
      root.prepend(title)
    }
    title.textContent = fields.title
    if (root.hasAttribute('aria-label')) root.setAttribute('aria-label', fields.title)
    if (root.hasAttribute('aria-labelledby') && root.getAttribute('aria-labelledby') !== title.id)
      root.removeAttribute('aria-labelledby')
    if (fields.title.trim()) {
      root.removeAttribute('aria-hidden')
      if (['none', 'presentation'].includes(root.getAttribute('role') ?? ''))
        root.setAttribute('role', 'img')
    }
  }
  return new XMLSerializer().serializeToString(root)
}
