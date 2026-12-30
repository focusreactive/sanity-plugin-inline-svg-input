import {act, cleanup, fireEvent, render, screen} from '@testing-library/react'
import {type StringInputProps} from 'sanity'
import {afterEach, describe, expect, it, vi} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgInput} from './InlineSvgInput'
import {sanitizeSvg} from './svg'
import {preparePlayback, stillMarkup} from './svgPlayback'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
const arc = 'd="M50 10a40 40 0 0 1 40 40" fill="none" stroke="#ee6040" stroke-width="12"'
const css =
  open +
  '<style>.arc{animation:spin 1s linear infinite !important}@keyframes spin{to{transform:rotate(360deg)}}</style>' +
  `<path class="arc" ${arc}/></svg>`
const smil =
  open +
  `<path ${arc}><animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="1s" repeatCount="indefinite"/></path></svg>`

function field(value: string, {playback = true, readOnly = false, editCode = false} = {}) {
  const onChange = vi.fn()
  const element = (next: string, id = 'logo') => {
    const props = {
      id,
      value: next,
      readOnly,
      onChange,
      schemaType: {name: 'inlineSvg', jsonType: 'string', options: {playback, editCode}},
    } as unknown as StringInputProps
    return <InlineSvgInput {...props} />
  }
  const view = render(element(value))
  return {
    ...view,
    onChange,
    replace: (next: string, id?: string) => view.rerender(element(next, id)),
  }
}

const source = (element: Element | null) => decodeURIComponent(element?.getAttribute('src') ?? '')
const animation = () => screen.queryByAltText('SVG animation')
const click = (name: string) => fireEvent.click(screen.getByRole('button', {name}))
const samples = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('img[data-svg-size]'), source)

function motionPreference(initial: boolean) {
  let reduced = initial
  const listeners = new Set<() => void>()
  vi.stubGlobal('matchMedia', (query: string) => {
    const motion = query.includes('reduced-motion')
    return {
      get matches() {
        return motion && reduced
      },
      addEventListener: (_type: string, listener: () => void) => {
        if (motion) listeners.add(listener)
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.delete(listener)
      },
    }
  })
  return {
    listeners,
    change(next: boolean) {
      reduced = next
      act(() => {
        for (const listener of listeners) listener()
      })
    },
  }
}

describe('stillMarkup', () => {
  it('stops SMIL, stylesheet and inline !important animation', () => {
    const markup =
      open +
      '<style>rect{animation:spin 1s infinite !important}@keyframes spin{to{opacity:0}}</style>' +
      '<rect width="4" height="4" style="animation: spin 1s infinite !important"/>' +
      '<circle r="4"><animateTransform attributeName="transform" type="scale" values="1;2" dur="1s"/>' +
      '<animateMotion path="M0 0L9 9" dur="1s"/></circle></svg>'
    const still = stillMarkup(sanitizeSvg(markup))
    expect(still).not.toMatch(/<animate/)
    expect(still).toContain(
      '<style>@layer{*,*::before,*::after{animation:none!important;transition:none!important}}rect{',
    )
    const rect = new DOMParser().parseFromString(still, 'image/svg+xml').querySelector('rect')
    expect(rect?.getAttribute('style')).toMatch(/animation(?:-name)?: none !important/)
    expect(rect?.getAttribute('style')).toMatch(/transition(?:-property)?: none !important/)
    expect(rect?.getAttribute('style')).not.toContain('spin')
  })
})

describe('preparePlayback', () => {
  it('keeps local links and embedded pictures, and drops everything remote', () => {
    const prepared = preparePlayback(
      open +
        '<style>@keyframes spin{to{opacity:0}}circle{animation:spin 1s}</style>' +
        '<image href="https://example.invalid/a.png"/><image href="data:image/png;base64,AA=="/>' +
        '<use href="https://example.invalid/b.svg#c"/><use href="#dot"/>' +
        '<circle id="dot" r="4" fill="url(https://example.invalid/c.svg#d)" stroke="url(#paint)"/>' +
        '<rect style="fill:u\\72l(https://example.invalid/e)"/>' +
        '<rect style="background:image-set(\'https://example.invalid/f\' 1x)"/></svg>',
    )
    if (prepared.kind !== 'playable') throw new Error('Expected a playable drawing')
    const markup = prepared.root.outerHTML
    expect(markup.match(/example\.invalid/g)).toBeNull()
    expect(markup).toContain('data:image/png;base64,AA==')
    expect(markup).toContain('href="#dot"')
    expect(markup).toContain('url(#paint)')
  })

  it.each([
    [fixture('pulse.svg'), 'playable'],
    [fixture('bounce.svg'), 'playable'],
    [css, 'playable'],
    [smil, 'playable'],
    [smil.replace('dur=', 'begin="click; 2s" dur='), 'playable'],
    [fixture('logo.svg'), 'static'],
    [smil.replace('dur=', 'begin="click" dur='), 'unsupported'],
    [css.replace(/@keyframes.*?<\/style>/, '</style>'), 'unsupported'],
    [open + '<script>spin()</script><circle r="4"/></svg>', 'unsupported'],
  ])('classifies %s as %s', (value, kind) => {
    expect(preparePlayback(value).kind).toBe(kind)
  })
})

describe('animation playback in the input', () => {
  it.each([css, smil, fixture('bounce.svg')])(
    'plays %s only on request and never patches',
    (value) => {
      const {container, onChange} = field(value)
      expect(animation()).toBeNull()
      for (const sample of samples(container)) expect(sample).not.toMatch(/<animate/)
      click('Play animation')
      expect(source(animation())).toMatch(/@keyframes|<animate/)
      expect(source(animation())).toContain('data-play="1"')
      for (const sample of samples(container)) expect(sample).not.toMatch(/<animate/)
      click('Stop animation')
      expect(animation()).toBeNull()
      click('Play animation')
      expect(source(animation())).toContain('data-play="2"')
      expect(onChange).not.toHaveBeenCalled()
    },
  )

  it('freezes the still and the size samples of a CSS animation', () => {
    const {container} = field(css)
    for (const still of [source(screen.getByAltText('SVG preview')), ...samples(container)])
      expect(still).toContain('animation:none!important')
  })

  it('changes nothing without the option', () => {
    const {container} = field(css, {playback: false})
    expect(screen.queryByRole('button', {name: 'Play animation'})).toBeNull()
    for (const still of [source(screen.getByAltText('SVG preview')), ...samples(container)]) {
      expect(still).toContain('@keyframes spin')
      expect(still).not.toContain('@layer')
    }
  })

  it('plays in a read-only field', () => {
    const {onChange} = field(smil, {readOnly: true})
    click('Play animation')
    expect(source(animation())).toContain('to="360 50 50"')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('returns to the still when the playback image fails', () => {
    const {container, onChange} = field(smil)
    click('Play animation')
    fireEvent.error(animation()!)
    expect(animation()).toBeNull()
    expect(
      screen.getByText('This Studio blocks the animation. You see the still picture.'),
    ).toBeTruthy()
    expect(container.querySelector('[data-background] svg path')).not.toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows the drawing inline without styles when even the still image fails', () => {
    const {container} = field(css)
    fireEvent.error(screen.getByAltText('SVG preview'))
    expect(container.querySelector('[data-background] svg path')).not.toBeNull()
    expect(container.querySelector('[data-background] style')).toBeNull()
  })

  it.each([
    ['value', smil, 'logo'],
    ['document', css, 'other'],
  ])('does not resume after the %s changes and changes back', (_change, next, id) => {
    const {replace, onChange} = field(css)
    click('Play animation')
    replace(next, id)
    expect(animation()).toBeNull()
    replace(css)
    expect(animation()).toBeNull()
    expect(screen.getByRole('button', {name: 'Play animation'})).toBeTruthy()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('stops when editing starts', () => {
    field(css, {editCode: true})
    click('Play animation')
    click('Edit code')
    click('Cancel')
    expect(animation()).toBeNull()
  })

  it('removes playback when a static drawing replaces a playing one', () => {
    const {replace} = field(css)
    click('Play animation')
    replace(fixture('logo.svg'))
    expect(animation()).toBeNull()
    expect(screen.queryByRole('button', {name: /animation/})).toBeNull()
    expect(screen.getByText(/no animation$/)).toBeTruthy()
  })

  it('explains a file that cannot play', () => {
    field(smil.replace('dur=', 'begin="click" dur='))
    expect(screen.queryByRole('button', {name: /animation/})).toBeNull()
    expect(
      screen.getByText(
        'This animation can’t play here. It may wait for a click or for the pointer.',
      ),
    ).toBeTruthy()
  })

  it('stops for reduced motion, stays stopped and removes its listener', () => {
    const preference = motionPreference(false)
    const {unmount, onChange} = field(css)
    click('Play animation')
    preference.change(true)
    expect(animation()).toBeNull()
    expect(screen.queryByRole('button', {name: /animation/})).toBeNull()
    expect(
      screen.getByText('The animation is off because your computer is set to reduce motion.'),
    ).toBeTruthy()
    preference.change(false)
    expect(animation()).toBeNull()
    expect(screen.getByRole('button', {name: 'Play animation'})).toBeTruthy()
    unmount()
    expect(preference.listeners.size).toBe(0)
    expect(onChange).not.toHaveBeenCalled()
  })
})
