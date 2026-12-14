import DOMPurify from 'dompurify'

/**
 * Returns markup that is safe to set as innerHTML: DOMPurify drops scripts, event handler
 * attributes and `javascript:` links. Needs a DOM, so it throws when called on a server
 * without one.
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
