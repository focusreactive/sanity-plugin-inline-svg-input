import {cleanup, fireEvent, render, screen} from '@testing-library/react'
import {useState} from 'react'
import {type StringInputProps} from 'sanity'
import {afterEach, expect, it, vi} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgInput} from './InlineSvgInput'
import {InlineSvgPreviewItem} from './InlineSvgPreviewItem'

afterEach(cleanup)

const fixed = fixture('missing-viewbox.svg')
const empty = fixture('empty-space.svg')
const white = fixture('white-logo.svg')
const letters = fixture('white-lettering.svg')
const small = fixture('small-icon.svg')
const thin = fixture('fine-lines.svg')

function field(original: string, readOnly = false) {
  const changed = vi.fn()
  function Field() {
    const [value, setValue] = useState(original)
    const props = {
      id: 'logo',
      value,
      readOnly,
      schemaType: {},
      onChange: (patch: {value: string}) => {
        changed(patch.value)
        setValue(patch.value)
      },
    } as unknown as StringInputProps
    return <InlineSvgInput {...props} />
  }
  return {...render(<Field />), changed}
}

it.each([white, letters, small, fixed, empty, thin])(
  'shows %s at actual sizes and in a list',
  (value) => {
    const {container, changed} = field(value)
    for (const size of [16, 24, 32]) {
      expect(container.querySelector(`img[data-svg-size="${size}"]`)?.getAttribute('width')).toBe(
        String(size),
      )
    }
    const thumbnail = render(<InlineSvgPreviewItem icon={value} />).container.querySelector(
      '[data-svg-thumbnail] svg',
    )
    expect(thumbnail?.getAttribute('viewBox')).toBe(
      container.querySelector('svg')?.getAttribute('viewBox'),
    )
    if (value === thin)
      expect(
        Number(thumbnail?.querySelector('path')?.getAttribute('stroke-width')),
      ).toBeGreaterThan(5)
    if (value === white || value === letters)
      expect(container.querySelector('[data-background]')?.getAttribute('data-contrast')).toBe(
        'dark',
      )
    expect(changed).not.toHaveBeenCalled()
  },
)

it.each([
  [fixed, 'Add viewBox', '0 0 16 16'],
  [empty, 'Trim empty space', '480 480 40 40'],
] as const)('previews, cancels and restores %s', (value, action, box) => {
  const {container, changed} = field(value)
  expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe(box)
  function click(name: string) {
    fireEvent.click(screen.getByRole('button', {name}))
  }
  function sample() {
    return decodeURIComponent(
      container.querySelector('img[data-svg-size="32"]')?.getAttribute('src') ?? '',
    )
  }
  expect(sample()).not.toContain('viewBox="' + box + '"')
  click(action)
  expect(sample()).toContain('viewBox="' + box + '"')
  click('Cancel fix')
  expect(sample()).not.toContain('viewBox="' + box + '"')
  click(action)
  expect(changed).not.toHaveBeenCalled()
  click('Apply fix')
  expect(changed).toHaveBeenCalledWith(expect.stringContaining('viewBox="' + box + '"'))
  click('Restore original')
  expect(changed).toHaveBeenLastCalledWith(value)
})

it.each([
  fixed.replace('16', '100%'),
  fixed.replace('r="7"', 'r="7" onclick="alert(1)"'),
  empty.replace('<circle', '<circle stroke="red"'),
  empty.replace('<circle', '<circle transform="translate(40)"'),
])('does not offer an uncertain repair for %s', (value) => {
  field(value)
  expect(screen.queryByText(/Add viewBox|Trim empty space/)).toBeNull()
})

it('keeps warnings read-only and leaves ordinary artwork alone', () => {
  const {unmount} = field(fixed, true)
  expect(screen.getByText(/Without a viewBox/)).toBeTruthy()
  expect(screen.queryByText('Add viewBox')).toBeNull()
  unmount()
  const {container} = field(fixture('logo.svg'))
  expect(container.querySelector('[data-contrast]')).toBeNull()
})

it.each([
  ['#fff', 'dark'],
  ['#111', 'light'],
])('keeps an edge-to-edge %s square visible', (fill, background) => {
  const value = '<svg viewBox="0 0 16 16"><rect width="16" height="16" fill="' + fill + '"/></svg>'
  const {container} = field(value)
  expect(container.querySelector('[data-background]')?.getAttribute('data-contrast')).toBe(
    background,
  )
  fireEvent.click(screen.getByText('Dark'))
  expect(container.querySelector('[data-background]')?.getAttribute('data-background')).toBe('Dark')
})

it.each([{readOnly: true}, {value: small}, {id: 'other'}])(
  'drops a pending repair after %o',
  (update) => {
    const props = {
      id: 'logo',
      value: fixed,
      schemaType: {},
      onChange: vi.fn(),
    } as unknown as StringInputProps
    const {rerender} = render(<InlineSvgInput {...props} />)
    fireEvent.click(screen.getByText('Add viewBox'))
    rerender(<InlineSvgInput {...props} {...update} />)
    expect(screen.queryByText('Apply fix')).toBeNull()
    expect(props.onChange).not.toHaveBeenCalled()
  },
)

it('does not let the image element scale a fixed-size drawing before adding a viewBox', () => {
  const {container} = field(fixed)
  const sample = decodeURIComponent(
    container.querySelector('img[data-svg-size="32"]')?.getAttribute('src') ?? '',
  )
  expect(sample).not.toContain('width="16"')
  expect(sample).not.toContain('height="16"')
})

it('zooms measured path artwork without offering to crop it', () => {
  const prototype = SVGSVGElement.prototype
  Object.defineProperty(prototype, 'getBBox', {
    configurable: true,
    value: () => ({x: 490, y: 490, width: 20, height: 20}),
  })
  try {
    const value = '<svg viewBox="0 0 1000 1000"><g><path d="M490 490h20v20h-20z"/></g></svg>'
    const {container, changed} = field(value)
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('488 488 24 24')
    expect(screen.getByText(/Most of this SVG/)).toBeTruthy()
    expect(screen.queryByText('Trim empty space')).toBeNull()
    expect(
      render(<InlineSvgPreviewItem icon={value} />)
        .container.querySelector('svg')
        ?.getAttribute('viewBox'),
    ).toBe('488 488 24 24')
    expect(changed).not.toHaveBeenCalled()
  } finally {
    Reflect.deleteProperty(prototype, 'getBBox')
  }
})

it.each(['rgb(255,255,255)', 'rgb(100% 100% 100%)', '#ffffffff', '#ffff', 'white'])(
  'backs an opaque white square in %s with dark contrast',
  (fill) => {
    const value =
      '<svg viewBox="0 0 16 16"><rect width="16" height="16" fill="' + fill + '"/></svg>'
    const {container} = field(value)
    expect(container.querySelector('[data-background]')?.getAttribute('data-contrast')).toBe('dark')
    const thumbnail = render(
      <InlineSvgPreviewItem icon={value} />,
    ).container.querySelector<HTMLElement>('[data-svg-thumbnail]')
    expect(thumbnail?.style.backgroundColor).toBe('rgb(48, 54, 65)')
  },
)

it('copies the selected text color into each standalone sample', () => {
  const {container} = field(fixture('currentcolor-icon.svg'))
  for (const choice of ['Dark', 'Light']) {
    fireEvent.click(screen.getByText(choice))
    const color = getComputedStyle(container.querySelector('[data-background]')!).color
    expect(color).toBe(choice === 'Dark' ? 'rgb(255, 255, 255)' : 'rgb(23, 23, 23)')
    for (const sample of container.querySelectorAll('img[data-svg-size]'))
      expect(decodeURIComponent(sample.getAttribute('src') ?? '')).toContain(
        'color="' + color + '"',
      )
  }
})
