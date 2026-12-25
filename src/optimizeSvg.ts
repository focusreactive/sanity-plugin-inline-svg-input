import {sameAppearance} from './sameAppearance'
import {parseDrawing} from './svgActions'

// Remove exporter notes only. Attribution can be written in any language.
const preserveComment =
  /^(?!\s*(?:export|Generator: Adobe Illustrator [\d., ]+SVG Export Plug-In [\d., ]+SVG Version: [\d.]+(?: Build \d+\))?)\s*$)/i

// Group collapsing and subtree removal can still drop external targets or
// attribution even with cleanupIds and inlineStyles disabled.
function protectedContent(drawing: Document) {
  const values: string[] = []
  for (const element of drawing.querySelectorAll('[id],[class],[viewBox],title,desc')) {
    for (const name of ['id', 'class', 'viewBox']) {
      if (element.hasAttribute(name)) values.push(name + '=' + element.getAttribute(name))
    }
    if (element.localName === 'title' || element.localName === 'desc')
      values.push(element.localName + '=' + element.textContent)
  }
  const comments = drawing.createTreeWalker(drawing, NodeFilter.SHOW_COMMENT)
  while (comments.nextNode()) {
    const comment = comments.currentNode.textContent?.trim() ?? ''
    if (preserveComment.test(comment)) values.push('comment=' + comment)
  }
  return JSON.stringify(values.sort())
}

export async function optimizeSvg(markup: string): Promise<string> {
  const drawing = parseDrawing(markup)
  if (!drawing || drawing.querySelector('script,foreignObject')) return markup
  const size = new Blob([markup]).size
  const protectedValues = protectedContent(drawing)
  const acceptable = async (candidate: string) => {
    if (new Blob([candidate]).size >= size) return false
    const copy = parseDrawing(candidate)
    return copy && protectedContent(copy) === protectedValues && sameAppearance(markup, candidate)
  }
  const animated =
    drawing.querySelector('animate,animateMotion,animateTransform,animateColor,set,discard') !==
      null || /animation|transition|keyframes/i.test(markup)
  let first = markup
  if (!animated) {
    const {optimize} = await import('svgo/browser')
    first = optimize(markup, {
      plugins: [
        {
          name: 'preset-default',
          params: {
            overrides: {
              cleanupIds: false,
              // Default black in an image can inherit a site's fill when rendered inline.
              removeUnknownsAndDefaults: {defaultAttrs: false},
              removeUselessStrokeAndFill: false,
              inlineStyles: false,
              minifyStyles: markup.includes('/*') ? false : {usage: false},
              mergePaths: drawing.querySelector('[class]') ? false : {},
              removeDesc: false,
              removeHiddenElems: false,
              removeComments: {preservePatterns: [preserveComment]},
              removeMetadata: false,
            },
          },
        },
      ],
    }).data
    if (await acceptable(first)) return first
  }
  const fallback = await compressSvg(markup, drawing, animated)
  return fallback !== first && (await acceptable(fallback)) ? fallback : markup
}

async function compressSvg(markup: string, drawing: Document, animated: boolean) {
  // A first-frame comparison cannot catch changes to later frames or CSS selectors.
  if (!animated && !drawing.querySelector('style,text')) {
    const {optimize} = await import('svgo/browser')
    return optimize(markup, {
      plugins: [
        'removeXMLProcInst',
        {name: 'removeComments', params: {preservePatterns: [preserveComment]}},
        {name: 'convertPathData', params: {applyTransforms: false, floatPrecision: 4}},
      ],
    }).data
  }
  // XML serialization can replace CSS combinators with character references.
  for (const style of drawing.querySelectorAll('style')) {
    if (/[<>&]/.test(style.textContent ?? '')) return markup
  }
  // Restrict whitespace removal to structural containers. Text, CSS, path data,
  // IDs and SMIL timing references can all affect animation.
  for (const container of drawing.querySelectorAll(
    'svg,g,defs,symbol,clipPath,mask,linearGradient,radialGradient',
  )) {
    for (const child of Array.from(container.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE && !child.textContent?.trim()) child.remove()
      if (
        child.nodeType === Node.COMMENT_NODE &&
        !preserveComment.test(child.textContent?.trim() ?? '')
      )
        child.remove()
    }
  }
  return new XMLSerializer().serializeToString(drawing)
}
