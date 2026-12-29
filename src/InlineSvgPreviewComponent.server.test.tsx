// @vitest-environment node
import {renderToStaticMarkup} from 'react-dom/server'
import {expect, it} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgPreviewComponent} from './preview'

it('renders sanitized SVG without a browser', () => {
  const markup = renderToStaticMarkup(
    <InlineSvgPreviewComponent
      value={fixture('unsafe/hostile.svg')}
      className="icon"
      style={{width: 24}}
    />,
  )
  expect(markup).toContain('<circle')
  expect(markup).toContain('icon')
  expect(markup).toContain('width:24px')
  expect(markup).not.toMatch(/<script|onload|onclick|javascript:|foreignObject|__pwned/i)
})

it('omits empty previews on the server', () => {
  expect(renderToStaticMarkup(<InlineSvgPreviewComponent />)).toBe('')
})

it('keeps gradients and accessible names local to each server-rendered logo', () => {
  const logo = fixture('logo.svg')
  const markup = renderToStaticMarkup(
    <>
      <InlineSvgPreviewComponent value={logo} />
      <InlineSvgPreviewComponent value={fixture('sunset.svg')} />
    </>,
  )
  const logos = markup.match(/<svg[\s\S]*?<\/svg>/g) ?? []
  expect(logos).toHaveLength(2)
  const identifiers = new Set<string>()
  for (const drawing of logos) {
    const gradient = drawing.match(/<linearGradient id="([^"]+)"/)?.[1]
    const title = drawing.match(/<title id="([^"]+)"/)?.[1]
    expect(drawing).toContain(`fill="url(#${gradient})"`)
    expect(drawing).toContain(`aria-labelledby="${title}"`)
    identifiers.add(String(gradient))
    identifiers.add(String(title))
  }
  expect(identifiers.size).toBe(4)
})

it('preserves linked gradients, unrelated IDs, literal colours and sanitization', () => {
  const markup = renderToStaticMarkup(
    <InlineSvgPreviewComponent
      value={`<svg onload="bad()">
      <linearGradient id="abc"/>
      <radialGradient id="paint" href="#abc"/>
      <style>.icon { stroke: url("#abc") }</style>
      <path id="shape" style="fill: url( '#paint' )" stroke="#abc"/>
      <script>bad()</script>
    </svg>`}
    />,
  )
  const linear = markup.match(/<linearGradient id="([^"]+)"/)?.[1]
  const instance = markup.match(/data-inline-svg-preview="([^"]+)"/)?.[1]
  expect(markup).toContain(`@scope ([data-inline-svg-preview="${instance}"])`)
  const radial = markup.match(/<radialGradient id="([^"]+)"/)?.[1]
  expect(markup).toContain(`href="#${linear}"`)
  expect(markup).toContain(`stroke: url(#${linear})`)
  expect(markup).toContain(`fill: url(#${radial})`)
  expect(markup).toContain('stroke="#abc"')
  expect(markup).toContain('id="shape"')
  expect(markup).not.toContain('bad()')
})
