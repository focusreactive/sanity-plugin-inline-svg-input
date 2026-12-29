import {cleanup, render} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import {fixture} from '../test/fixture'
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

  it.each([undefined, {sharedSvg: false}])('registers only inlineSvg with %j', (config) => {
    const plugin = config ? publicApi.inlineSvgInput(config) : publicApi.inlineSvgInput()
    expect(plugin.name).toBe('sanity-plugin-inline-svg-input')
    const schema = plugin.schema as {types: unknown[]}
    expect(schema.types).toEqual([inlineSvgType])
  })
})

describe('shared SVGs', () => {
  afterEach(cleanup)

  function sharedTypes() {
    const plugin = publicApi.inlineSvgInput({sharedSvg: true})
    const schema = plugin.schema as {
      types: [
        typeof inlineSvgType,
        {
          fields: {validation: (rule: {required: () => void}) => void}[]
          preview: {
            prepare: (selection: {title: string; artwork?: string}) => {
              title: string
              subtitle?: string
              media: React.ReactElement
            }
          }
        },
        {weak?: boolean},
      ]
    }
    return schema.types
  }

  it('keeps the v2 string type and adds a strong reference to shared artwork', () => {
    const [inline, asset, reference] = sharedTypes()
    expect(inline).toBe(inlineSvgType)
    expect(asset).toMatchObject({
      name: 'svgAsset',
      title: 'SVG asset',
      type: 'document',
      fields: [
        {name: 'title', type: 'string'},
        {name: 'artwork', type: 'inlineSvg'},
      ],
      preview: {select: {title: 'title', artwork: 'artwork'}},
    })
    for (const field of asset.fields) {
      const required = vi.fn()
      field.validation({required})
      expect(required).toHaveBeenCalledOnce()
    }
    expect(reference).toMatchObject({
      name: 'svgReference',
      type: 'reference',
      to: [{type: 'svgAsset'}],
    })
    expect(reference.weak).toBeFalsy()
  })

  it('isolates repeated gradient and title IDs between shared thumbnails', () => {
    const [, asset] = sharedTypes()
    const logo = fixture('logo.svg')
    for (const [title, color] of [
      ['Red', '#f03e2f'],
      ['Green', '#008000'],
    ] as const) {
      const artwork = logo.replace('Test logo', title).replace('#f03e2f', color)
      const {container} = render(asset.preview.prepare({title, artwork}).media)
      const root = container.firstElementChild?.shadowRoot
      expect(root?.querySelector('svg #logo-title')?.textContent).toBe(title)
      expect(root?.querySelector('#logo-gradient stop')?.getAttribute('stop-color')).toBe(color)
    }
    expect(document.getElementById('logo-gradient')).toBeNull()
    expect(document.getElementById('logo-title')).toBeNull()
  })

  it('says so when a shared asset has lost its drawing', () => {
    const [, asset] = sharedTypes()
    const {media, subtitle} = asset.preview.prepare({title: 'Brand mark'})
    expect(subtitle).toBe('No SVG yet')
    // Studio falls back to its document icon only when no media is given.
    expect(media).toBeUndefined()
    expect(asset.preview.prepare({title: 'Logo', artwork: fixture('logo.svg')}).subtitle).toBe(
      undefined,
    )
  })

  it('sanitizes the shared thumbnail', () => {
    const [, asset] = sharedTypes()
    const preview = asset.preview.prepare({title: 'Logo', artwork: fixture('unsafe/hostile.svg')})
    expect(preview.title).toBe('Logo')
    const {container} = render(preview.media)
    const markup = container.firstElementChild?.shadowRoot?.innerHTML
    expect(markup).toContain('<circle')
    expect(markup).not.toMatch(/<script|onload|onclick|javascript:|foreignObject|__pwned/i)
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
