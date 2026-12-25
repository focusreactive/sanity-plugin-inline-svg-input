import {sameAppearance} from './sameAppearance'
import {parseDrawing} from './svgActions'

// Remove exporter notes only. Attribution can be written in any language.
const preserveComment =
  /^(?!\s*(?:export|Generator: Adobe Illustrator [\d., ]+SVG Export Plug-In [\d., ]+SVG Version: [\d.]+(?: Build \d+\))?)\s*$)/i

export async function optimizeSvg(markup: string): Promise<string> {
  const candidate = await compressSvg(markup)
  if (candidate === markup || new Blob([candidate]).size >= new Blob([markup]).size) return markup
  return (await sameAppearance(markup, candidate)) ? candidate : markup
}

async function compressSvg(markup: string) {
  const drawing = parseDrawing(markup)
  if (!drawing || drawing.querySelector('script,foreignObject')) return markup
  // A first-frame comparison cannot catch changes to later frames or CSS selectors.
  if (
    !drawing.querySelector(
      'style,animate,animateMotion,animateTransform,animateColor,set,discard,text',
    ) &&
    !/animation|transition/i.test(markup)
  ) {
    const {optimize} = await import('svgo/browser')
    return optimize(markup, {
      plugins: [
        'removeXMLProcInst',
        {name: 'removeComments', params: {preservePatterns: [preserveComment]}},
        {name: 'convertPathData', params: {applyTransforms: false, floatPrecision: 5}},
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
