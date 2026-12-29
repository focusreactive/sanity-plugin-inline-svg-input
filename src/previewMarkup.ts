import DOMPurify from 'isomorphic-dompurify'

import {sanitizeSvg} from './svg'

export function previewMarkup(value: string, prefix: string): string {
  if (!/<(?:linearGradient|radialGradient|title|desc|style)\b/i.test(value))
    return sanitizeSvg(value)

  // DOMPurify provides the same detached DOM API on Node and in the browser.
  const body = DOMPurify.sanitize(value, {RETURN_DOM: true})
  if (!body) return ''
  const identifiers = new Map<string, string>()
  for (const element of body.querySelectorAll(
    'svg :is(linearGradient, radialGradient, title, desc)[id]',
  )) {
    if (!element.id) continue
    const identifier = prefix + '-' + identifiers.size
    identifiers.set(element.id, identifier)
    element.id = identifier
  }

  if (!identifiers.size && !body.querySelector('svg style')) return sanitizeSvg(value)

  function replaceUrls(text: string) {
    return text.replace(
      /url\(\s*(['"]?)#([^\s'")]+)\1\s*\)/gi,
      (original: string, _quote: string, target: string) => {
        const identifier = identifiers.get(target)
        return identifier ? 'url(#' + identifier + ')' : original
      },
    )
  }

  for (const element of body.querySelectorAll('svg, svg *')) {
    for (const attribute of element.attributes) {
      const {name, value: content} = attribute
      if (name === 'aria-labelledby' || name === 'aria-describedby') {
        attribute.value = content.replace(/\S+/g, (target) => identifiers.get(target) ?? target)
      } else if ((name === 'href' || name === 'xlink:href') && content.startsWith('#')) {
        const identifier = identifiers.get(content.slice(1))
        if (identifier) attribute.value = '#' + identifier
      } else if (name === 'fill' || name === 'stroke' || name === 'style') {
        attribute.value = replaceUrls(content)
      }
    }
    // Exporters reuse class names, so an unscoped rule would paint every logo on the page.
    if (element.localName === 'style') {
      const rules = replaceUrls(element.textContent ?? '')
      element.textContent = `@scope ([data-inline-svg-preview="${prefix}"]) {\n${rules}\n}`
    }
  }
  return sanitizeSvg(body.innerHTML)
}
