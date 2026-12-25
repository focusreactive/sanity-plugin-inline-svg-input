import {expect, it, vi} from 'vitest'

import {optimizeSvg, withTextColor} from './svgActions'

vi.mock('./sameAppearance', () => ({sameAppearance: vi.fn(async () => true)}))

it('keeps CSS child selectors intact in inline HTML', async () => {
  const drawing = '<svg>   <style>g > path { animation: pulse 1s }</style>   </svg>'
  expect(await optimizeSvg(drawing)).toContain('g > path')
})

it('preserves timing references, paths, styles, accessible names and text spacing', async () => {
  const animation = '<animate attributeName="opacity" begin="other.end" dur="1s" values="0;1"/>'
  const content =
    '<title>My icon</title><style>@keyframes pulse { from { opacity: 0 } }</style><path id="other" d="M1 2">' +
    animation +
    '</path><text><tspan>A</tspan> <tspan>B</tspan></text>'
  expect(await optimizeSvg('<svg>  <!-- export -->  ' + content + ' </svg>')).toBe(
    '<svg>' + content + '</svg>',
  )
})

it('compresses path data without dropping external targets or attribution', async () => {
  const header =
    '<svg viewBox="0 0 100 100"><!--Licence MIT--><title>Icon</title><desc>Square</desc><defs><linearGradient id="paint"><stop style="stop-color:red"/></linearGradient></defs>'
  const path =
    '<path id="external" fill="url(#paint)" d="M 0.000 0.000 L 100.000 0.000 L 100.000 100.000 L 0.000 100.000 Z"/>'
  const original = header + path + '</svg>'
  const result = await optimizeSvg(original)
  expect(result.length).toBeLessThan(original.length - 30)
  expect(result).toContain(header)
  expect(result).toContain('id="external" fill="url(#paint)"')
})

it('changes only solid paints, including inherited and implicit fill', () => {
  expect(withTextColor('<svg><path/></svg>')).toContain('fill="currentColor"')
  expect(withTextColor('<svg fill="none"><g stroke="#abc"><path/></g></svg>')).toBe(
    '<svg fill="none"><g stroke="currentColor"><path/></g></svg>',
  )
})

it.each([
  '<path fill="black"/><path FILL="blue"/>',
  '<g STYLE="fill:blue"><path/></g><path fill="black"/>',
  '<path fill="red" filter="url(#shadow)"/>',
  '<path fill="red"/><circle/>',
  '<path stroke="red"/>',
  '<path fill="url(#a)"/>',
  '<style/>',
  '<path style="fill:red"/>',
  '<use/>',
  '<image/>',
  '<animate/>',
  '<path fill="currentColor"/>',
  '<path class="red"/>',
])('declines ambiguous or mixed paints in %s', (content) => {
  expect(withTextColor('<svg>' + content + '</svg>')).toBeNull()
})
