import {cleanup, fireEvent, render, screen} from '@testing-library/react'
import {StrictMode, useState} from 'react'
import {type StringInputProps} from 'sanity'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgInput} from './InlineSvgInput'
import {InlineSvgPreviewItem} from './InlineSvgPreviewItem'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(HTMLImageElement.prototype, 'decode')
})

// jsdom cannot rasterize SVGs. Browser tests exercise real paint and CSS.
let pigment = 34
let tiny = false
beforeEach(() => {
  pigment = 34
  tiny = false
  Object.defineProperty(HTMLImageElement.prototype, 'decode', {
    configurable: true,
    value: async () => {},
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const width = this.width
    return {
      drawImage: vi.fn(),
      getImageData() {
        const data = new Uint8ClampedArray(width * width * 4)
        const inset = tiny ? width * 0.48 : 0
        for (let y = inset; y < width - inset; y++)
          for (let x = inset; x < width - inset; x++)
            data.set([pigment, pigment, pigment, 255], 4 * (y * width + x))
        return {data}
      },
    } as unknown as CanvasRenderingContext2D
  })
})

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
  async (value) => {
    if (value === white || value === letters) pigment = 255
    const {container, changed} = field(value)
    for (const size of [16, 24, 32]) {
      expect(container.querySelector(`img[data-svg-size="${size}"]`)?.getAttribute('width')).toBe(
        String(size),
      )
    }
    await vi.waitFor(() => expect(container.querySelector('[data-svg-measured=true]')).toBeTruthy())
    const thumbnail = render(<InlineSvgPreviewItem icon={value} />).container.querySelector(
      '[data-svg-thumbnail]',
    )
    await vi.waitFor(() => expect(thumbnail?.getAttribute('data-svg-measured')).toBe('true'))
    expect(thumbnail?.querySelector('svg')?.getAttribute('viewBox')).toBe(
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
  [empty, 'Trim empty space', '476 476 48 48'],
] as const)('previews, cancels and restores %s', async (value, action, box) => {
  tiny = value === empty
  const {container, changed} = field(value)
  await screen.findByText(action)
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
  await screen.findByText(action)
  click(action)
  expect(sample()).toContain('viewBox="' + box + '"')
  click('Cancel fix')
  expect(sample()).not.toContain('viewBox="' + box + '"')
  await screen.findByText(action)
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
  empty.replace('<circle', '<style>circle { animation: pulse 2s }</style><circle'),
  empty.replace('<circle', '<animate attributeName="r"/><circle'),
])('does not offer an uncertain repair for %s', async (value) => {
  tiny = true
  const {container} = field(value)
  await vi.waitFor(() => expect(container.querySelector('[data-svg-measured=true]')).toBeTruthy())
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
  ['#111', null],
])('keeps an edge-to-edge %s square visible', async (fill, background) => {
  pigment = fill === '#fff' ? 255 : 17
  const value = '<svg viewBox="0 0 16 16"><rect width="16" height="16" fill="' + fill + '"/></svg>'
  const {container} = field(value)
  await vi.waitFor(() => expect(container.querySelector('[data-svg-measured=true]')).toBeTruthy())
  expect(container.querySelector('[data-background]')?.getAttribute('data-contrast')).toBe(
    background,
  )
  fireEvent.click(screen.getByText('Dark'))
  expect(container.querySelector('[data-background]')?.getAttribute('data-background')).toBe('Dark')
})

it.each([{readOnly: true}, {value: small}, {id: 'other'}])(
  'drops a pending repair after %o',
  async (update) => {
    const props = {
      id: 'logo',
      value: fixed,
      schemaType: {},
      onChange: vi.fn(),
    } as unknown as StringInputProps
    const {rerender} = render(<InlineSvgInput {...props} />)
    fireEvent.click(await screen.findByText('Add viewBox'))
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

it('uses painted bounds for transformed strokes and keeps explicit dimensions', async () => {
  tiny = true
  const {changed} = field(
    '<svg width="1000" height="1000" viewBox="0 0 1000 1000"><g transform="translate(480 480)"><path stroke="red" d="M0 0L40 40"/></g></svg>',
  )
  fireEvent.click(await screen.findByText('Trim empty space'))
  fireEvent.click(screen.getByText('Apply fix'))
  expect(changed).toHaveBeenCalledWith(
    expect.stringContaining('width="1000" height="1000" viewBox="476 476 48 48"'),
  )
})

it('leaves the preview alone when decoding fails', async () => {
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockRejectedValue(new Error('blocked'))
  const {container} = field(empty)
  await vi.waitFor(() => expect(container.querySelector('[data-svg-measured=true]')).toBeTruthy())
  expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 1000 1000')
  expect(screen.queryByText('Trim empty space')).toBeNull()
})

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

it('restarts pending measurement on cancelling an edit of the same value', async () => {
  const decode = vi
    .spyOn(HTMLImageElement.prototype, 'decode')
    .mockReturnValueOnce(new Promise<void>(() => {}))
  const props = {
    id: 'logo',
    value: fixed,
    schemaType: {options: {editCode: true}},
    onChange: vi.fn(),
  } as unknown as StringInputProps
  render(
    <StrictMode>
      <InlineSvgInput {...props} />
    </StrictMode>,
  )
  await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce())
  fireEvent.click(screen.getByText('Edit code'))
  fireEvent.click(screen.getByText('Cancel'))
  expect(await screen.findByText('Add viewBox')).toBeTruthy()
})

it('ignores a late thumbnail result after replacement', async () => {
  const first = Promise.withResolvers<void>()
  const decode = vi.spyOn(HTMLImageElement.prototype, 'decode').mockReturnValueOnce(first.promise)
  const {container, rerender} = render(<InlineSvgPreviewItem icon={fixed} />)
  await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce())
  rerender(<InlineSvgPreviewItem icon={small} />)
  await vi.waitFor(() => expect(container.querySelector('[data-svg-measured=true]')).toBeTruthy())
  pigment = 255
  first.resolve()
  await first.promise
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(container.querySelector('[data-contrast]')).toBeNull()
})

it.each([
  '<svg viewBox="0,,0,16,16"><rect width="16" height="16"/></svg>',
  '<svg viewBox="0 0 16 16"><path></svg>',
])('does not measure invalid input %s', async (value) => {
  const decode = vi.spyOn(HTMLImageElement.prototype, 'decode')
  const {container} = field(value)
  await vi.waitFor(() => expect(container.querySelector('[data-svg-measured=true]')).toBeTruthy())
  expect(decode).not.toHaveBeenCalled()
})

it('keeps only local reuse inside an isolated image', () => {
  const {container} = field(
    '<svg viewBox="0 0 16 16"><defs><circle id="circle" r="2"/></defs><use href="#circle"/><use href="https://example.org/logo.svg#circle"/></svg>',
  )
  const url = container.querySelector('[data-background] img')?.getAttribute('src')
  expect(container.querySelector('use')).toBeNull()
  expect(decodeURIComponent(url ?? '')).toContain('href="#circle"')
  expect(decodeURIComponent(url ?? '')).not.toContain('example.org')
})

it.each([
  '<circle cx="50%" cy="50%" r="40"/>',
  '<circle style="cx:50%;cy:50%" r="40"/>',
  '<style>circle {cx:50%;cy:50%}</style><circle r="40"/>',
  '<rect x="48vw" y="48vh" width="40" height="40"/>',
])('keeps the original viewport for relative geometry in %s', async (drawing) => {
  tiny = true
  const value = '<svg viewBox="0 0 1000 1000">' + drawing + '</svg>'
  const {container} = field(value)
  const list = render(<InlineSvgPreviewItem icon={value} />)
  await vi.waitFor(() =>
    expect(document.querySelectorAll('[data-svg-measured=true]')).toHaveLength(2),
  )
  for (const preview of [container, list.container]) {
    const image = preview.querySelector('img')?.getAttribute('src')
    const box = preview.querySelector('svg')?.getAttribute('viewBox')
    if (box) expect(box).toBe('0 0 1000 1000')
    else expect(decodeURIComponent(image ?? '')).toContain('viewBox="0 0 1000 1000"')
  }
  expect(screen.queryByText('Trim empty space')).toBeNull()
})
