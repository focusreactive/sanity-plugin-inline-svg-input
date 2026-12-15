import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {set, unset, type StringInputProps} from 'sanity'
import {afterEach, describe, expect, it, vi} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgInput} from './InlineSvgInput'

function renderInput(props: Partial<StringInputProps> = {}) {
  const onChange = vi.fn()
  const inputProps = {
    id: 'logo',
    value: undefined,
    focused: false,
    onChange,
    schemaType: {name: 'inlineSvg', jsonType: 'string'},
    ...props,
  } as unknown as StringInputProps
  const view = render(<InlineSvgInput {...inputProps} />)
  return {...view, onChange}
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('InlineSvgInput', () => {
  it('offers an upload button tied to the file input when the field is empty', () => {
    const {container} = renderInput()
    const label = screen.getByText('Upload SVG')
    expect(label.tagName).toBe('LABEL')
    expect(label.getAttribute('for')).toBe('logo')
    const fileInput = container.querySelector('input[type="file"]')
    expect(fileInput?.id).toBe('logo')
    expect(fileInput?.getAttribute('accept')).toBe('.svg')
    expect(screen.queryByText('Remove SVG')).toBeNull()
  })

  it('stores the uploaded file text unchanged as a set patch', async () => {
    const {container, onChange} = renderInput()
    const markup = fixture('logo.svg')
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, {
      target: {files: [new File([markup], 'logo.svg', {type: 'image/svg+xml'})]},
    })
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenCalledWith(set(markup))
  })

  it('stores nothing when the file dialog is cancelled', async () => {
    const {container, onChange} = renderInput()
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, {target: {files: []}})
    await act(async () => {})
    expect(onChange).not.toHaveBeenCalled()
  })

  it('renders the stored value sanitized, never the raw markup', () => {
    const {container} = renderInput({value: fixture('hostile.svg')})
    expect(container.querySelector('svg circle')).not.toBeNull()
    expect(container.querySelector('script, foreignObject, iframe')).toBeNull()
    expect(container.innerHTML).not.toMatch(/javascript:|\sonload=|\sonclick=/i)
    expect(screen.queryByText('Upload SVG')).toBeNull()
  })

  it('unsets the value after the editor confirms removal', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const {onChange} = renderInput({value: fixture('logo.svg')})
    fireEvent.click(screen.getByText('Remove SVG'))
    expect(window.confirm).toHaveBeenCalledWith('Are you sure you want to remove the SVG?')
    expect(onChange).toHaveBeenCalledWith(unset())
  })

  it('keeps the value when the editor cancels removal', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const {onChange} = renderInput({value: fixture('logo.svg')})
    fireEvent.click(screen.getByText('Remove SVG'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('accepts no upload while the field is read-only', () => {
    const {container} = renderInput({readOnly: true})
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(fileInput.disabled).toBe(true)
  })

  it('shows a read-only value but does not remove it', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const {container, onChange} = renderInput({value: fixture('logo.svg'), readOnly: true})
    expect(container.querySelector('svg circle')).not.toBeNull()
    fireEvent.click(screen.getByText('Remove SVG'))
    expect(window.confirm).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('moves focus to the file input when the Studio focuses the field', () => {
    const {container} = renderInput({focused: true})
    expect(document.activeElement).toBe(container.querySelector('input[type="file"]'))
  })
})
