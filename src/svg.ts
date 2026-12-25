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

/**
 * Returns markup that is safe to set as innerHTML: DOMPurify drops scripts, event handler
 * attributes and `javascript:` links. The server uses jsdom and browsers use their own DOM.
 */
export function sanitizeSvg(markup: string): string {
  return DOMPurify.sanitize(markup)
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
