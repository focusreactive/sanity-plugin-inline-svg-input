import DOMPurify from 'isomorphic-dompurify'
import {useId, useMemo} from 'react'

import {sanitizeSvg} from './svg'

const references = /url\(\s*(?:"#([^"]*)"|'#([^']*)'|#([^\s"')]*))\s*\)/gi

/**
 * Gives every id in sanitized markup, and everything that calls it, a name with this prefix. On a
 * page the first element of a name wins, so a drawing would otherwise paint with the gradient or
 * the mask of another one.
 */
export function withOwnIds(markup: string, prefix: string): string {
  // The Studio shows a drawing with a stylesheet as an image, where names stay apart anyway.
  if (!/\sid\s*=/i.test(markup) || /<style\b/i.test(markup)) return markup
  const body = DOMPurify.sanitize(markup, {RETURN_DOM: true})
  if (!body) return ''
  const names = new Map<string, string>()
  for (const element of body.querySelectorAll('[id]')) {
    const name = names.get(element.id) ?? `${prefix}-${names.size}`
    names.set(element.id, name)
    element.id = name
  }
  // A file can call an id with escapes, as in url(#my%20gradient) or url(#my\.gradient).
  const find = (target: string) => names.get(target) ?? names.get(decode(target))
  for (const element of body.querySelectorAll('*')) {
    for (const attribute of element.attributes) {
      const {name, value} = attribute
      if (name === 'aria-labelledby' || name === 'aria-describedby')
        attribute.value = value.replace(/\S+/g, (target) => find(target) ?? target)
      else if (name === 'href' || name === 'xlink:href') {
        const target = value.trim()
        const own = target.startsWith('#') && find(target.slice(1))
        if (own) attribute.value = '#' + own
      } else if (/url\(/i.test(value))
        attribute.value = value.replace(references, (call, double, single, bare) => {
          const own = find(double ?? single ?? bare)
          return own ? `url(#${own})` : call
        })
    }
  }
  return sanitizeSvg(body.innerHTML)
}

function decode(target: string) {
  try {
    return decodeURIComponent(target.replace(/\\(?=[^\da-f])/gi, ''))
  } catch {
    return target
  }
}

/** The markup with ids that no other drawing in the Studio has. */
export function useOwnIds(markup: string): string {
  const prefix = 'svg' + useId().replace(/[^\w-]/g, '_')
  return useMemo(() => withOwnIds(markup, prefix), [markup, prefix])
}
