import {describe, expect, it} from 'vitest'

import * as publicApi from './index'
import {InlineSvgInput} from './InlineSvgInput'
import {inlineSvgType} from './inlineSvgType'

describe('public API', () => {
  it('exports the plugin and the two preview components, and nothing else', () => {
    expect(Object.keys(publicApi).toSorted()).toEqual([
      'InlineSvgPreviewComponent',
      'InlineSvgPreviewItem',
      'inlineSvgInput',
    ])
  })

  it('registers the inlineSvg schema type', () => {
    const plugin = publicApi.inlineSvgInput()
    expect(plugin.name).toBe('sanity-plugin-inline-svg-input')
    const schema = plugin.schema as {types: unknown[]}
    expect(schema.types).toEqual([inlineSvgType])
  })
})

describe('inlineSvg schema type', () => {
  it('stores the SVG as a plain string and edits it with InlineSvgInput', () => {
    expect(inlineSvgType.name).toBe('inlineSvg')
    expect(inlineSvgType.type).toBe('string')
    expect(inlineSvgType.title).toBe('Inline SVG')
    expect(inlineSvgType.components?.input).toBe(InlineSvgInput)
  })
})
