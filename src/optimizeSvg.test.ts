import {expect, it, vi} from 'vitest'

import {optimizeSvg} from './optimizeSvg'
import {sameAppearance} from './sameAppearance'

vi.mock('./sameAppearance', () => ({sameAppearance: vi.fn(async () => true)}))

it('keeps explicit black paint when a site supplies an inherited fill', async () => {
  const original = '<svg viewBox="0 0 20 20"><rect fill="black" width="20" height="20"/></svg>'
  expect(await optimizeSvg(original)).toMatch(/fill="(?:black|#000)"/)
})

it('retains externally targeted empty groups and comments inside them', async () => {
  const original =
    '<svg>    <g class="slot"/><g id="anchor"/><g><!--Licensed under MIT--></g>   </svg>'
  expect(await optimizeSvg(original)).toBe(original.replaceAll(/ {3,}/g, ''))
})

const styled =
  '<svg viewBox="0 0 20 20"><!--Copyright owner--><title>Icon</title><desc>Created with a pen</desc><style>.ink { fill: #ffffff }</style><path id="target" class="ink" d="M 0.000 0.000 L 10.000 0.000 L 10.000 10.000 Z"/></svg>'

it('preserves licence comments inside stylesheets', async () => {
  const license = '/* Copyright owner */'
  const original = styled.replace('.ink', license + '.ink')
  expect(await optimizeSvg(original)).toContain(license)
})

it('compresses styled paths and preserves attribution, labels and CSS targets', async () => {
  const result = await optimizeSvg(styled)
  expect(result.length).toBeLessThan(styled.length - 25)
  for (const fragment of [
    'viewBox="0 0 20 20"',
    '<!--Copyright owner-->',
    '<title>Icon</title>',
    '<desc>Created with a pen</desc>',
    'id="target"',
    'class="ink"',
    '.ink',
  ])
    expect(result).toContain(fragment)
})

it('checks a conservative copy against the original after a changed rendering', async () => {
  vi.mocked(sameAppearance).mockResolvedValueOnce(false)
  const original = '<svg>   <rect width="100" height="100" fill="#ffffff"/>   </svg>'
  const result = await optimizeSvg(original)
  expect(result).toBe(original.replaceAll('   ', ''))
  expect(sameAppearance).toHaveBeenLastCalledWith(original, result)
  vi.mocked(sameAppearance).mockResolvedValueOnce(false).mockResolvedValueOnce(false)
  expect(await optimizeSvg(original)).toBe(original)
})
