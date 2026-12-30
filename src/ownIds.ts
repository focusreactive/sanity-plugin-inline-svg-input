import DOMPurify from 'isomorphic-dompurify'
import {useId, useMemo} from 'react'

import {sanitizeSvg} from './svg'

// One call to an id in CSS: quoted or not, with escaped characters, closed or at the end.
const escaped = String.raw`\\[\da-f]{1,6}\s?|\\[^\da-f]`
const calls = new RegExp(
  String.raw`url\(\s*(?:"#((?:${escaped}|[^"\\])*)"|'#((?:${escaped}|[^'\\])*)'|` +
    String.raw`#((?:${escaped}|[^\s"'()\\])*))\s*(?:\)|$)`,
  'gi',
)

/** The name a call means, first as CSS reads it and then as a URL. */
function meanings(target: string) {
  const name = target.replace(/\\(?:([\da-f]{1,6})\s?|(.))/gi, (_, code, character) => {
    const point = code ? parseInt(code, 16) : 0
    return character ?? (point && point <= 0x10ffff ? String.fromCodePoint(point) : '\ufffd')
  })
  try {
    return [name, decodeURIComponent(name)]
  } catch {
    return [name]
  }
}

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
  body.querySelectorAll('[id]').forEach((element, index) => {
    const name = `${prefix}-${index}`
    if (!names.has(element.id)) names.set(element.id, name)
    element.id = name
  })
  const find = (target: string) =>
    meanings(target)
      .map((name) => names.get(name))
      .find(Boolean)
  for (const element of body.querySelectorAll('*')) {
    for (const attribute of element.attributes) {
      const {name, value} = attribute
      if (name === 'aria-labelledby' || name === 'aria-describedby')
        attribute.value = value.replace(/\S+/g, (target) => names.get(target) ?? target)
      else if (name === 'href' || name === 'xlink:href') {
        const target = value.trim()
        const own = target.startsWith('#') && find(target.slice(1))
        if (own) attribute.value = '#' + own
      } else if (/url\(/i.test(value)) {
        // A drawing that may mix with another one is better than one that lost its colors.
        if (/url\(\s*["']?#/i.test(value.replace(calls, ''))) return markup
        attribute.value = value.replace(calls, (call, double, single, bare) => {
          const own = find(double ?? single ?? bare)
          return own ? `url(#${own})` : call
        })
      }
    }
  }
  return sanitizeSvg(body.innerHTML)
}

/** The markup with ids that no other drawing in the Studio has. */
export function useOwnIds(markup: string): string {
  const prefix = 'svg' + useId().replace(/[^\w-]/g, '_')
  return useMemo(() => withOwnIds(markup, prefix), [markup, prefix])
}
