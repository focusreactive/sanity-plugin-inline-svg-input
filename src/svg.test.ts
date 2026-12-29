import {describe, expect, it} from 'vitest'

import {fixture} from '../test/fixture'
import {inspectSvg, readSvgFile, sanitizeSvg} from './svg'

describe('inspectSvg', () => {
  it('counts UTF-8 bytes and prefers explicit dimensions', () => {
    const markup = fixture('text.svg')
    expect(inspectSvg(markup)).toEqual({bytes: markup.length + 1, dimensions: '20 × 30'})
  })
  it('uses the viewBox when dimensions are missing', () => {
    expect(inspectSvg(fixture('arrow.svg'))?.dimensions).toBe('24 × 16')
  })
  it.each(['', '<svg>', '<html><svg/></html>', '<svg xmlns="urn:other"/>'])(
    'rejects %s',
    (markup) => {
      expect(inspectSvg(markup)).toBeNull()
    },
  )
})

const parse = (markup: string) => {
  const container = document.createElement('div')
  container.innerHTML = markup
  return container
}

describe('sanitizeSvg', () => {
  it('keeps the drawing: shapes, gradients, viewBox and the accessible title', () => {
    const container = parse(sanitizeSvg(fixture('logo.svg')))
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 120 120')
    expect(container.querySelector('linearGradient#logo-gradient')).not.toBeNull()
    expect(container.querySelector('circle')?.getAttribute('fill')).toBe('url(#logo-gradient)')
    expect(container.querySelector('path')?.getAttribute('d')).toBe('M38 62 L54 78 L84 44')
    expect(container.querySelector('title')?.textContent).toBe('Test logo')
  })

  it('removes scripts, event handler attributes, javascript: links and foreignObject', () => {
    const clean = sanitizeSvg(fixture('unsafe/hostile.svg'))
    const container = parse(clean)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('foreignObject, iframe')).toBeNull()
    expect(clean).not.toMatch(/\son\w+=/i)
    expect(clean).not.toMatch(/javascript:/i)
    // The harmless shapes survive.
    expect(container.querySelector('rect')).not.toBeNull()
    expect(container.querySelector('circle')).not.toBeNull()
  })

  it('keeps currentColor, so an icon can follow the text colour around it', () => {
    const clean = sanitizeSvg(fixture('currentcolor-icon.svg'))
    expect(parse(clean).querySelector('svg')?.getAttribute('stroke')).toBe('currentColor')
  })

  it('returns an empty string for empty input', () => {
    expect(sanitizeSvg('')).toBe('')
  })

  it('passes plain text through independently of input validation', () => {
    expect(sanitizeSvg('not an svg')).toBe('not an svg')
  })
})

describe('sanitizeSvg for playback', () => {
  const animated =
    '<svg viewBox="0 0 10 10"><rect width="4" height="4"><animate attributeName="x" from="0" to="6" begin="1s" dur="2s" calcMode="linear" keyTimes="0;1"/></rect></svg>'

  it('keeps SMIL motion and its timing only when asked', () => {
    const animate = parse(sanitizeSvg(animated, {playback: true})).querySelector('animate')
    for (const [name, value] of [
      ['attributeName', 'x'],
      ['from', '0'],
      ['to', '6'],
      ['begin', '1s'],
      ['dur', '2s'],
      ['calcMode', 'linear'],
      ['keyTimes', '0;1'],
    ])
      expect(animate?.getAttribute(name)).toBe(value)
    expect(parse(sanitizeSvg(animated)).querySelector('animate')).toBeNull()
  })

  it('still removes scripts, handlers, foreignObject and animation of links or handlers', () => {
    const hostile = fixture('unsafe/hostile.svg').replace(
      '</svg>',
      '<a href="#safe" xml:base="https://example.invalid/">' +
        '<set attributeName="href" to="javascript:alert(1)"/>' +
        '<animate attributeName="xlink:href" values="javascript:alert(1)"/>' +
        '<set attributeName="onclick" to="alert(1)"/></a></svg>',
    )
    const clean = sanitizeSvg(hostile, {playback: true})
    expect(clean).not.toMatch(/<script|foreignObject|<iframe|javascript:|\son\w+=|xml:base/i)
    expect(parse(clean).querySelector('set, animate')).toBeNull()
    expect(parse(clean).querySelector('circle')).not.toBeNull()
  })
})

describe('readSvgFile', () => {
  it('returns the file text exactly as uploaded, scripts included', async () => {
    const markup = fixture('unsafe/hostile.svg')
    const file = new File([markup], 'hostile.svg', {type: 'image/svg+xml'})
    await expect(readSvgFile(file)).resolves.toBe(markup)
  })

  it('decodes a UTF-16 file with a byte order mark', async () => {
    const markup = '<svg viewBox="0 0 1 1"><title>Ünïcødé</title></svg>'
    const bytes = new Uint8Array(2 + markup.length * 2)
    bytes.set([0xff, 0xfe])
    for (let index = 0; index < markup.length; index++) {
      const code = markup.charCodeAt(index)
      bytes[2 + index * 2] = code & 0xff
      bytes[3 + index * 2] = code >> 8
    }
    await expect(readSvgFile(new Blob([bytes]))).resolves.toBe(markup)
  })
})
