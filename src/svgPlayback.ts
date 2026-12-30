import {useSyncExternalStore} from 'react'

import {animationElements, inspectSvg, sanitizeSvg} from './svg'
import {isolatedImage} from './svgDraft'

export const motion =
  /<(?:animate\w*|set|discard)\b|(?:animation|transition)(?:-[a-z-]+)?\s*:|@(?:-webkit-)?keyframes/i

// An important rule in the first cascade layer beats every later important rule. It is added to
// existing style elements because a new element would shift :nth-child selectors.
const stillRule = '@layer{*,*::before,*::after{animation:none!important;transition:none!important}}'

/** Whether an attribute needs nothing from outside the file. */
export function staysInFile(element: Element, attribute: Attr) {
  const text = attribute.value.trim()
  if (attribute.localName === 'href')
    return (
      text.startsWith('#') ||
      (element.localName === 'image' && /^data:image\/(?:png|jpe?g|gif|webp|avif);/i.test(text))
    )
  return !/url\s*\(|image-set\s*\(|\\|\/\*/i.test(
    text.replace(/url\(\s*(['"]?)#[^\s'")]*\1\s*\)/gi, ''),
  )
}

// Parses sanitized markup in an inert document and removes every reference that leaves the file.
// Stylesheet text is left alone: it only ever runs inside an isolated image, which loads nothing.
function localDrawing(clean: string) {
  const template = document.createElement('template')
  template.innerHTML = clean
  const root = template.content.querySelector('svg')
  if (!root) return null
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const attribute of Array.from(element.attributes))
      if (!staysInFile(element, attribute)) element.removeAttributeNode(attribute)
  }
  return root
}

/** The artwork without any animation, which is not the same as its first frame. */
export function stillMarkup(clean: string) {
  const root = localDrawing(clean)
  if (!root) return ''
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (animationElements.includes(element.localName)) element.remove()
    else if (element.localName === 'style')
      element.textContent = stillRule + (element.textContent ?? '')
    else if (element instanceof SVGElement && element.hasAttribute('style')) {
      element.style.setProperty('animation', 'none', 'important')
      element.style.setProperty('transition', 'none', 'important')
    }
  }
  return new XMLSerializer().serializeToString(root)
}

/** Inline markup for when even the still image is blocked. Stylesheets must never run inline. */
export function unstyledMarkup(value: string) {
  const root = localDrawing(stillMarkup(sanitizeSvg(value)))
  if (!root) return ''
  for (const style of root.querySelectorAll('style')) style.remove()
  return sanitizeSvg(root.outerHTML)
}

const timedElements = new Set(['animate', 'animateMotion', 'animateTransform', 'discard', 'set'])
const clockTime =
  /^[+-]?\s*(?:(?:\d+:)?\d{1,2}:\d{2}(?:\.\d+)?|(?:\d+(?:\.\d*)?|\.\d+)\s*(?:h|min|s|ms)?)$/

function canPlay(root: Element) {
  const elements = [root, ...root.querySelectorAll('*')]
  const sheets = elements
    .filter((element) => element.localName === 'style')
    .map((element) => element.textContent)
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
  const declarations = [sheets, ...elements.map((element) => element.getAttribute('style'))].join(
    ';',
  )
  if (
    /@(?:-webkit-)?keyframes\b/i.test(sheets) &&
    /(?<![\w-])(?:-webkit-)?animation(?:-name)?\s*:/i.test(declarations)
  )
    return true
  // An animation that only waits for an event never starts inside an image.
  return elements.some((element) => {
    if (!timedElements.has(element.localName)) return false
    const begin = element.getAttribute('begin')
    return begin === null || begin.split(';').some((time) => clockTime.test(time.trim()))
  })
}

export function preparePlayback(value: string) {
  const root = inspectSvg(value) ? localDrawing(sanitizeSvg(value, {playback: true})) : null
  if (root && canPlay(root)) return {kind: 'playable' as const, root}
  if (motion.test(value)) return {kind: 'unsupported' as const}
  return {kind: /<script\b/i.test(value) ? ('script' as const) : ('static' as const)}
}

export function playbackImage(root: SVGSVGElement, color: string, play: number) {
  const copy = root.ownerDocument.importNode(root, true)
  if (color && !copy.hasAttribute('color')) copy.setAttribute('color', color)
  // A new URL for each play restarts an animation that has already finished.
  copy.setAttribute('data-play', String(play))
  return isolatedImage(new XMLSerializer().serializeToString(copy))
}

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

function subscribe(change: () => void) {
  const media = window.matchMedia?.(reducedMotionQuery)
  media?.addEventListener('change', change)
  return () => media?.removeEventListener('change', change)
}

export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(reducedMotionQuery).matches ?? false,
    () => false,
  )
}
