import DOMPurify from 'isomorphic-dompurify'

export function inspectSvg(markup: string) {
  const root = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
  if (
    root.tagName !== 'svg' ||
    (root.namespaceURI && root.namespaceURI !== 'http://www.w3.org/2000/svg') ||
    root.querySelector('parsererror')
  ) {
    return null
  }

  const width = root.getAttribute('width')?.trim()
  const height = root.getAttribute('height')?.trim()
  const viewBox = root
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  let dimensions
  if (width && height && !width.endsWith('%') && !height.endsWith('%')) {
    dimensions = `${width} × ${height}`
  } else if (
    viewBox?.length === 4 &&
    viewBox.every(Number.isFinite) &&
    viewBox[2] > 0 &&
    viewBox[3] > 0
  ) {
    dimensions = `${viewBox[2]} × ${viewBox[3]}`
  }
  return {bytes: new Blob([markup]).size, dimensions}
}

export const animationElements = [
  'animate',
  'animateColor',
  'animateMotion',
  'animateTransform',
  'discard',
  'mpath',
  'set',
]

const animationAttributes = [
  'accumulate',
  'additive',
  'attributeName',
  'attributeType',
  'begin',
  'by',
  'calcMode',
  'dur',
  'end',
  'from',
  'keyPoints',
  'keySplines',
  'keyTimes',
  'max',
  'min',
  'path',
  'repeatCount',
  'repeatDur',
  'restart',
  'rotate',
  'to',
  'type',
  'values',
]

/**
 * Returns markup that is safe to set as innerHTML: DOMPurify drops scripts, event handler
 * attributes and `javascript:` links. The server uses jsdom and browsers use their own DOM.
 *
 * With `playback` the result also keeps SMIL animation and `<use>`. That output is only for an
 * isolated image and must never be set as innerHTML.
 */
export function sanitizeSvg(markup: string, {playback = false} = {}): string {
  if (!playback) return DOMPurify.sanitize(markup)
  const body = DOMPurify.sanitize(markup, {
    ADD_TAGS: [...animationElements, 'use'],
    ADD_ATTR: animationAttributes,
    FORBID_ATTR: ['xml:base'],
    RETURN_DOM: true,
  })
  if (!body) return ''
  for (const element of body.querySelectorAll('*')) {
    if (!animationElements.includes(element.localName)) continue
    const target = element.getAttribute('attributeName')
    // DOMPurify strips an attributeName that names href, which leaves an animation without one.
    const unsafe =
      target === null
        ? element.localName === 'animate' || element.localName === 'set'
        : /^\s*(?:[^:]*:)?(?:href|on)/i.test(target)
    if (unsafe) element.remove()
  }
  return body.innerHTML
}

/**
 * Reads an uploaded file as text. The text is stored as the field value unchanged, so the
 * stored value is the file exactly as uploaded, not the sanitized markup.
 */
export function readSvgFile(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    // FileReader rather than Blob.text(): readAsText honours a UTF-16 byte order mark, and
    // earlier releases stored files read this way.
    const reader = new FileReader()
    reader.addEventListener('load', () =>
      resolve(typeof reader.result === 'string' ? reader.result : ''),
    )
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsText(file)
  })
}
