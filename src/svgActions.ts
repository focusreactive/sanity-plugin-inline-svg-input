export function parseDrawing(markup: string) {
  const drawing = new DOMParser().parseFromString(markup, 'image/svg+xml')
  if (
    drawing.doctype ||
    drawing.documentElement.tagName !== 'svg' ||
    drawing.querySelector('parsererror') ||
    markup.includes('<?xml-stylesheet')
  )
    return null
  return drawing
}

export async function optimizeSvg(markup: string) {
  const optimizer = await import('./optimizeSvg')
  return optimizer.optimizeSvg(markup)
}

const shapes = new Set(['path', 'circle', 'rect', 'ellipse', 'polygon', 'polyline', 'line'])

export function withTextColor(markup: string) {
  const drawing = parseDrawing(markup)
  if (!drawing) return null
  const paints: Attr[] = []
  const colors = new Set<string>()
  let implicitFill = false
  for (const element of drawing.querySelectorAll('*')) {
    const shape = shapes.has(element.tagName)
    if (!shape && !['svg', 'g', 'title', 'desc'].includes(element.tagName)) return null
    if (element.namespaceURI !== drawing.documentElement.namespaceURI) return null
    if (
      element
        .getAttributeNames()
        .some(
          (name) =>
            /^on|^(style|class|color|filter|mask|marker.*)$/i.test(name) ||
            (/^(fill|stroke)$/i.test(name) && name !== name.toLowerCase()),
        )
    )
      return null
    // SVG defaults to black fill, even alongside an explicit colored stroke.
    if (shape && element.tagName !== 'line' && !element.closest('[fill]')) {
      implicitFill = true
      colors.add('#000000')
    }
    for (const name of ['fill', 'stroke']) {
      const paint = element.getAttributeNode(name)
      if (!paint) continue
      const color = paint.value.trim().toLowerCase()
      if (color === 'none') continue
      if (
        !/^#(?:[\da-f]{3}|[\da-f]{6})$/.test(color) &&
        !/^(?:black|white|red|green|blue)$/.test(color)
      )
        return null
      colors.add(color === 'black' || color === '#000' ? '#000000' : color)
      paints.push(paint)
    }
  }
  if (colors.size !== 1) return null
  if (implicitFill) drawing.documentElement.setAttribute('fill', 'currentColor')
  for (const paint of paints) paint.value = 'currentColor'
  return new XMLSerializer().serializeToString(drawing)
}
