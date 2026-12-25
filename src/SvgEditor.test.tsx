import {cleanup, fireEvent, render, screen} from '@testing-library/react'
import {set, type StringInputProps} from 'sanity'
import {afterEach, it, expect, vi} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgInput} from './InlineSvgInput'

afterEach(cleanup)

it.each([
  ['<svg><path d="M 0 0 L"/></svg>', /path/i],
  ['<svg><path d="M0 0L10"/></svg>', /path/i],
  ['<svg><circle r="-1"/></svg>', /radius/i],
  ['<svg><ellipse rx="-2px"/></svg>', /radius/i],
  ['<svg viewBox="0 0 10"/>', /viewBox/],
  ['<svg viewBox="0 0 -10 1"/>', /viewBox/],
  ['<svg viewBox="0,,0,10,10"/>', /viewBox/],
])('rejects invalid geometry in %s', (markup, message) => {
  const {onChange} = setup({editCode: true})
  fireEvent.click(screen.getByText('Edit code'))
  change('SVG code', markup)
  expect(screen.getByRole('alert').textContent).toMatch(message)
  fireEvent.click(screen.getByText('Apply'))
  expect(onChange).not.toHaveBeenCalled()
})

it.each([
  ['', 'Actual'],
  ['aria-labelledby="icon-name"', 'Referenced'],
])('uses the accessible name before the title %s', (reference, expected) => {
  const {onChange} = setup(
    {edit: true},
    `<svg ${reference} aria-label="Actual"><title>Displayed</title><desc id="icon-name">Referenced</desc></svg>`,
  )
  fireEvent.click(screen.getByText('Edit SVG'))
  expect(screen.getByDisplayValue(expected)).toBeTruthy()
  change('Title', 'Displayed')
  fireEvent.click(screen.getByText('Apply'))
  expect(onChange.mock.calls[0][0].value).toContain('aria-label="Displayed"')
  expect(onChange.mock.calls[0][0].value).not.toContain('aria-labelledby')
})

it.each([
  ['Edit SVG', 'Title', 'Cancel'],
  ['Edit code', 'SVG code', 'Apply'],
])('restores focus to %s', (button, field, action) => {
  setup({edit: true, editCode: true})
  fireEvent.click(screen.getByText(button))
  expect(document.activeElement).toBe(screen.getByLabelText(field))
  fireEvent.click(screen.getByText(action))
  expect(document.activeElement).toBe(screen.getByText(button))
})

it('explains unsupported visual edits before opening', () => {
  setup({edit: true, editCode: true}, '<svg><path style="fill:red"/></svg>')
  expect(screen.queryByText('Edit SVG')).toBeNull()
  expect(screen.getByText(/visual editing/i).textContent).toMatch(/styles/i)
  expect(screen.getByText('Edit code')).toBeTruthy()
  expect(screen.getByText('Replace SVG')).toBeTruthy()
})

it('isolates an existing stylesheet before and after cancelling edits', () => {
  const {container} = setup({editCode: true}, '<svg><style>body{display:none}</style></svg>')
  expect(container.querySelector('style')).toBeNull()
  fireEvent.click(screen.getByText('Edit code'))
  expect(screen.getByRole('alert')).toBeTruthy()
  fireEvent.click(screen.getByText('Cancel'))
  expect(container.querySelector('style')).toBeNull()
})

function setup(options: object, value = fixture('logo.svg')) {
  const onChange = vi.fn()
  const props = {id: 'logo', value, onChange, schemaType: {options}} as unknown as StringInputProps
  const view = render(<InlineSvgInput {...props} />)
  return {...view, props, onChange}
}

function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), {target: {value}})
}

it('edits a named gradient logo without exposing code or changing references', () => {
  const {onChange} = setup({edit: true})
  expect(screen.queryByText('Edit code')).toBeNull()
  fireEvent.click(screen.getByText('Edit SVG'))
  expect(screen.getByDisplayValue('Test logo')).toBeTruthy()
  change('Title', 'A & B')
  change('Color 1', '#112233')
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Apply'))
  expect(onChange).toHaveBeenCalledTimes(1)
  const markup = onChange.mock.calls[0][0].value
  expect(markup).toContain('<title id="logo-title">A &amp; B</title>')
  expect(markup).toContain('stop-color="#112233"')
  expect(markup).toContain('url(#logo-gradient)')
})

it('groups identical colors and updates an overriding accessible name', () => {
  const {onChange} = setup(
    {edit: true},
    '<svg aria-label="Old"><path fill="#abc" stroke="#aabbcc"/></svg>',
  )
  fireEvent.click(screen.getByText('Edit SVG'))
  change('Title', 'New')
  change('Color 1', '#abcdef')
  fireEvent.click(screen.getByText('Apply'))
  const markup = onChange.mock.calls[0][0].value
  expect(markup).toContain('aria-label="New"')
  expect(markup).toContain('<title>New</title>')
  expect(markup.match(/#abcdef/g)).toHaveLength(2)
})

it('keeps pasted code local and previews changes in an isolated image', () => {
  const {onChange, container} = setup({editCode: true})
  expect(screen.queryByText('Edit SVG')).toBeNull()
  fireEvent.click(screen.getByText('Edit code'))
  const markup = '<svg><circle r="10"/></svg>'
  fireEvent.paste(screen.getByLabelText('SVG code'), {clipboardData: {getData: () => markup}})
  change('SVG code', markup)
  expect(container.querySelector('svg')).toBeNull()
  expect(decodeURIComponent(screen.getByAltText('Draft preview').getAttribute('src')!)).toContain(
    'circle',
  )
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Apply'))
  expect(onChange).toHaveBeenCalledWith(set(markup))
})

it('blocks invalid and unsafe drafts and cancels without a patch', () => {
  const {onChange} = setup({editCode: true})
  fireEvent.click(screen.getByText('Edit code'))
  for (const markup of [
    '<svg>',
    '<html/>',
    '<svg onload="alert(1)"/>',
    '<svg><script/></svg>',
    '<svg><style>body{display:none}</style></svg>',
    '<svg><image href="https://example.org"/></svg>',
  ]) {
    change('SVG code', markup)
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText('Apply').hasAttribute('disabled')).toBe(true)
  }
  fireEvent.click(screen.getByText('Cancel'))
  expect(onChange).not.toHaveBeenCalled()
})

it.each([{readOnly: true}, {value: '<svg/>'}, {id: 'other'}, {schemaType: {options: {}}}])(
  'abandons stale drafts on %o',
  (update) => {
    const {rerender, props, onChange} = setup({edit: true})
    fireEvent.click(screen.getByText('Edit SVG'))
    change('Title', 'Stale')
    rerender(<InlineSvgInput {...props} {...(update as Partial<StringInputProps>)} />)
    expect(screen.queryByText('Apply')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  },
)
