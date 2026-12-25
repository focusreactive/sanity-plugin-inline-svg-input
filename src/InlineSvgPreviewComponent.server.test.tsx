// @vitest-environment node
import {renderToStaticMarkup} from 'react-dom/server'
import {expect, it} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgPreviewComponent} from './preview'

it('renders sanitized SVG without a browser', () => {
  const markup = renderToStaticMarkup(
    <InlineSvgPreviewComponent
      value={fixture('hostile.svg')}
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
