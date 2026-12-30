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
// The painted part of the canvas, as shares of its width and height.
let painted: {left: number; top: number; right: number; bottom: number} | undefined
beforeEach(() => {
  pigment = 34
  tiny = false
  painted = undefined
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
        const inset = tiny ? 0.48 : 0
        const area = painted ?? {left: inset, top: inset, right: 1 - inset, bottom: 1 - inset}
        for (let y = Math.round(area.top * width); y < Math.round(area.bottom * width); y++)
          for (let x = Math.round(area.left * width); x < Math.round(area.right * width); x++)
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

function field(original: string, readOnly = false, options = {}) {
  const changed = vi.fn()
  function Field() {
    const [value, setValue] = useState(original)
    const props = {
      id: 'logo',
      value,
      readOnly,
      schemaType: {options},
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
      container.querySelector('[data-background] svg')?.getAttribute('viewBox'),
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
  [fixed, 'Make it resize', '0 0 16 16'],
  [empty, 'Trim empty space', '476 476 48 48'],
] as const)('previews, cancels and restores %s', async (value, action, box) => {
  tiny = value === empty
  const {container, changed} = field(value)
  await screen.findByText(action)
  expect(container.querySelector('[data-background] svg')?.getAttribute('viewBox')).toBe(box)
  function click(name: string) {
    // The warning and the tool in the bar both offer the trim. The warning comes last.
    fireEvent.click(screen.getAllByRole('button', {name}).at(-1)!)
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
  click('Cancel')
  expect(sample()).not.toContain('viewBox="' + box + '"')
  await screen.findByText(action)
  click(action)
  expect(changed).not.toHaveBeenCalled()
  click('Apply')
  expect(changed).toHaveBeenCalledWith(expect.stringContaining('viewBox="' + box + '"'))
  click('Restore original')
  expect(changed).toHaveBeenLastCalledWith(value)
})

it('keeps the way back from the last change while a preview is open and after it is cancelled', async () => {
  const {changed} = field(fixed, false, {edit: true})
  const press = (name: string) => fireEvent.click(screen.getByRole('button', {name}))
  press('Edit title and colors')
  fireEvent.change(screen.getByLabelText('Title'), {target: {value: 'Dot'}})
  press('Apply')
  fireEvent.click(await screen.findByRole('button', {name: 'Make it resize'}))
  expect(screen.queryByRole('button', {name: 'Restore original'})).toBeNull()
  press('Cancel')
  press('Restore original')
  expect(changed).toHaveBeenLastCalledWith(fixed)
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
  expect(screen.queryByText(/Make it resize|Trim empty space/)).toBeNull()
})

it('keeps warnings read-only and leaves ordinary artwork alone', () => {
  const {unmount} = field(fixed, true)
  expect(screen.getByText(/may not resize/)).toBeTruthy()
  expect(screen.queryByText('Make it resize')).toBeNull()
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
  fireEvent.click(screen.getByRole('button', {name: 'Dark'}))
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
    fireEvent.click(await screen.findByText('Make it resize'))
    rerender(<InlineSvgInput {...props} {...update} />)
    expect(screen.queryByText('Apply')).toBeNull()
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
  fireEvent.click(screen.getByText('Apply'))
  expect(changed).toHaveBeenCalledWith(
    expect.stringContaining('width="1000" height="1000" viewBox="476 476 48 48"'),
  )
})

it('leaves the preview alone when decoding fails', async () => {
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockRejectedValue(new Error('blocked'))
  const {container} = field(empty)
  await vi.waitFor(() => expect(container.querySelector('[data-svg-measured=true]')).toBeTruthy())
  expect(container.querySelector('[data-background] svg')?.getAttribute('viewBox')).toBe(
    '0 0 1000 1000',
  )
  expect(screen.queryByText('Trim empty space')).toBeNull()
})

it('copies the selected text color into each standalone sample', () => {
  const {container} = field(fixture('currentcolor-icon.svg'))
  for (const choice of ['Dark', 'Light']) {
    fireEvent.click(screen.getByRole('button', {name: choice}))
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
  expect(await screen.findByText('Make it resize')).toBeTruthy()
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
    const box = preview
      .querySelector('[data-background] svg, [data-svg-thumbnail] svg')
      ?.getAttribute('viewBox')
    if (box) expect(box).toBe('0 0 1000 1000')
    else expect(decodeURIComponent(image ?? '')).toContain('viewBox="0 0 1000 1000"')
  }
  expect(screen.queryByText('Trim empty space')).toBeNull()
})

const canvas = (attributes: string) =>
  `<svg ${attributes} viewBox="0 0 200 200"><path fill="#112233" d="M40 84h120v32H40z"/></svg>`
const trim = () => screen.getByRole('button', {name: /^Trim empty space/})
const off = 'Trim empty space. No empty space to cut'

it.each([
  // The margin is a tenth of the drawing, and the outer size takes the new shape.
  ['width="200" height="200"', {left: 0.2, top: 0.42, right: 0.8, bottom: 0.58}, '28 72 144 56'],
  // A drawing that touches two edges gets no margin, so nothing is added there.
  ['', {left: 0, top: 0.35, right: 1, bottom: 0.65}, '0 70 200 60'],
  // The tightest side sets the margin on every side.
  ['', {left: 0.02, top: 0.02, right: 0.62, bottom: 0.62}, '0 0 128 128'],
])('trims the empty space of a drawing that is not tiny %s %o', async (size, area, box) => {
  painted = area
  const {container, changed} = field(canvas(size))
  await vi.waitFor(() => expect(trim().getAttribute('aria-disabled')).toBeNull())
  // Offered as a tool, without a warning and without touching the preview.
  expect(screen.queryByText(/empty space\./)).toBeNull()
  expect(container.querySelector('[data-background] svg')?.getAttribute('viewBox')).toBe(
    '0 0 200 200',
  )
  fireEvent.click(trim())
  expect(changed).not.toHaveBeenCalled()
  const [, , width, height] = box.split(' ')
  const [oldSize, newSize] = size
    ? ['200 × 200', '200 × 78']
    : ['200 × 200', `${width} × ${height}`]
  expect(screen.getByText(new RegExp(`${oldSize} becomes ${newSize}\\.$`))).toBeTruthy()
  fireEvent.click(screen.getByRole('button', {name: 'Apply'}))
  expect(changed).toHaveBeenCalledWith(expect.stringContaining(`viewBox="${box}"`))
  if (size) expect(changed).toHaveBeenCalledWith(expect.stringContaining('width="200" height="78"'))
  fireEvent.click(screen.getByRole('button', {name: 'Restore original'}))
  expect(changed).toHaveBeenLastCalledWith(canvas(size))
})

it.each([
  ['a drawing that fills its canvas', {left: 0, top: 0, right: 1, bottom: 1}],
  ['the usual margin of an icon', {left: 0.08, top: 0.08, right: 0.92, bottom: 0.92}],
  ['a drawing that reaches across', {left: 0, top: 0.02, right: 1, bottom: 0.98}],
])('switches Trim off for %s', async (_name, area) => {
  painted = area
  const {changed} = field(canvas(''))
  const tool = await screen.findByRole('button', {name: off})
  expect(tool.getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(tool)
  expect(screen.queryByRole('button', {name: 'Apply'})).toBeNull()
  expect(changed).not.toHaveBeenCalled()
})

it('sends a drawing of fixed size to the other repair first', async () => {
  const {changed} = field(fixed)
  const repair = await screen.findByRole('button', {name: 'Make it resize'})
  const tool = screen.getByRole('button', {name: 'Trim empty space. Make it resize first'})
  fireEvent.click(tool)
  expect(screen.queryByRole('button', {name: 'Apply'})).toBeNull()
  expect(changed).not.toHaveBeenCalled()
  fireEvent.click(repair)
  expect(screen.getByRole('button', {name: 'Apply'})).toBeTruthy()
})

const refused = 'Trim empty space. Not possible in this file'
const shape = '<path fill="#112233" d="M40 84h120v32H40z"/>'
it.each([
  ['a nested drawing', '', `<svg viewBox="0 0 9 9">${shape}</svg>`],
  ['a reused symbol', '', `<symbol id="a" viewBox="0 0 9 9">${shape}</symbol><use href="#a"/>`],
  [
    'a gradient across the canvas',
    '',
    `<linearGradient id="a" gradientUnits="userSpaceOnUse"><stop/></linearGradient>${shape}`,
  ],
  ['a mask across the canvas', '', `<mask id="a" maskUnits="userSpaceOnUse">${shape}</mask>`],
  ['text in a font of the site', '', `${shape}<text x="40" y="90">Logo</text>`],
  ['a picture from another server', '', `${shape}<image href="https://example.com/a.png"/>`],
  ['a size in CSS', 'style="width:300px;height:300px"', shape],
  ['a size in a style rule', 'class="i"', `<style>.i{width:300px;height:300px}</style>${shape}`],
  ['a picture that is a drawing itself', '', `${shape}<image href="data:image/svg+xml,a"/>`],
  ['a style from another server', '', `<style>@import "a.css";</style>${shape}`],
  [
    'a line that keeps its width on a site',
    '',
    '<path vector-effect="non-scaling-stroke" d="M9 9h9"/>',
  ],
  ['a stretched drawing', 'preserveAspectRatio="none"', shape],
  ['two units', 'width="2in" height="50mm"', shape],
])('does not trim %s, which a trim could cut', async (_name, attributes, body) => {
  painted = {left: 0.2, top: 0.42, right: 0.8, bottom: 0.58}
  const {changed} = field(`<svg ${attributes} viewBox="0 0 200 200">${body}</svg>`)
  fireEvent.click(await screen.findByRole('button', {name: refused}))
  expect(screen.queryByRole('button', {name: 'Apply'})).toBeNull()
  expect(changed).not.toHaveBeenCalled()
})

// Percentages of the shape, embedded pictures and harmless words that design tools write.
it.each([
  [
    'a mask and a reused shape with sizes of their own',
    `<mask id="a" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">${shape}</mask><g id="b" mask="url(#a)">${shape}</g><use href="#b"/>`,
  ],
  [
    'a gradient across a shape',
    `<linearGradient id="a" x1="50%" y1="0%" x2="50%" y2="100%"><stop offset="0%"/></linearGradient>${shape}`,
  ],
  [
    'a shadow',
    `<filter id="a" x="-20%" y="-20%" width="140%" height="140%" filterUnits="objectBoundingBox"/>${shape}`,
  ],
  [
    'a gradient that takes its size from another one',
    `<linearGradient id="a" x2="9"/><linearGradient id="b" href="#a" gradientUnits="userSpaceOnUse"/>${shape}`,
  ],
  ['an embedded picture', `${shape}<image href="data:image/png;base64,3vh+9vw="/>`],
  ['a style for lines', `<style>.svg-line,svg path{stroke-width:2}</style>${shape}`],
  ['a reference in quotes', `<path style="fill:url(&quot;#g&quot;)" d="M0 0h9v9z"/>`],
  ['a link', `<a href="https://example.com">${shape}</a>`],
  ['a label with a percentage', `<g aria-label="100% cotton">${shape}</g>`],
])('trims a file with %s', async (_name, body) => {
  painted = {left: 0.2, top: 0.42, right: 0.8, bottom: 0.58}
  field(`<svg viewBox="0 0 200 200">${body}</svg>`)
  await vi.waitFor(() => expect(trim().getAttribute('aria-disabled')).toBeNull())
})

it('reads a stylesheet that repeats itself without freezing', async () => {
  painted = {left: 0.2, top: 0.42, right: 0.8, bottom: 0.58}
  field(`<svg viewBox="0 0 200 200"><style>${'svg '.repeat(100_000)}</style>${shape}</svg>`)
  await vi.waitFor(() => expect(trim().getAttribute('aria-disabled')).toBeNull(), 3000)
})

it('gives an outer size in millimetres the new shape', async () => {
  painted = {left: 0.2, top: 0.42, right: 0.8, bottom: 0.58}
  const {changed} = field(canvas('width="100mm" height="100mm"'))
  await vi.waitFor(() => expect(trim().getAttribute('aria-disabled')).toBeNull())
  fireEvent.click(trim())
  fireEvent.click(screen.getByRole('button', {name: 'Apply'}))
  expect(changed).toHaveBeenCalledWith(expect.stringContaining('width="100mm" height="38.89mm"'))
})

it('says that a moving file or an unread one cannot be trimmed', async () => {
  const {unmount} = field(fixture('bounce.svg'))
  expect(
    screen.getByRole('button', {name: 'Trim empty space. Not possible in a moving file'}),
  ).toBeTruthy()
  unmount()
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockRejectedValue(new Error('blocked'))
  field(canvas(''))
  expect(screen.getByRole('button', {name: 'Trim empty space. Checking the file'})).toBeTruthy()
  expect(
    await screen.findByRole('button', {name: 'Trim empty space. Could not check this file'}),
  ).toBeTruthy()
})
