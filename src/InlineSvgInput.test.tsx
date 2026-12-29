import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {set, unset, type StringInputProps} from 'sanity'
import {afterEach, describe, expect, it, vi} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgInput} from './InlineSvgInput'
import {sameAppearance} from './sameAppearance'

vi.mock('./sameAppearance', () => ({sameAppearance: vi.fn(async () => true)}))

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
  vi.clearAllMocks()
})

describe('InlineSvgInput', () => {
  const icon = '<svg>   <path fill="#123"/>  </svg>'
  const enabled = {
    name: 'inlineSvg',
    jsonType: 'string',
    options: {optimize: true, currentColor: true},
  } as unknown as StringInputProps['schemaType']

  it.each([{}, {readOnly: true, schemaType: enabled}])(
    'switches backgrounds without enabling edits or patching the value',
    (props) => {
      const {container, onChange} = renderInput({value: icon, ...props})
      for (const choice of ['Dark', 'Light', 'Studio']) {
        const button = screen.getByText(choice)
        fireEvent.click(button)
        expect(button.getAttribute('aria-pressed')).toBe('true')
        expect(container.querySelector('svg')?.parentElement?.dataset.background).toBe(choice)
      }
      expect(screen.queryByText('Optimize SVG')).toBeNull()
      expect(screen.queryByText('Use text color')).toBeNull()
      expect(onChange).not.toHaveBeenCalled()
    },
  )

  it('only writes a smaller result after acceptance', async () => {
    const {onChange} = renderInput({value: icon, schemaType: enabled})
    fireEvent.click(screen.getByText('Dark'))
    fireEvent.click(screen.getByText('Optimize SVG'))
    expect((await screen.findByRole('status')).textContent).toBe(
      '<0.1 KB optimized, 14.3% smaller (<0.1 KB saved)',
    )
    expect(screen.queryByText('<0.1 KB')).toBeNull()
    expect(screen.getByText('Dark').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByText('Keep original'))
    expect(screen.getByText('<0.1 KB')).toBeTruthy()
    fireEvent.click(screen.getByText('Optimize SVG'))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByText('Use smaller version'))
    expect(onChange).toHaveBeenCalledWith(set('<svg><path fill="#123"/></svg>'))
  })

  it('does not offer to save an unchanged drawing', async () => {
    const {onChange} = renderInput({value: '<svg/>', schemaType: enabled})
    fireEvent.click(screen.getByText('Optimize SVG'))
    await screen.findByText('No smaller version available.')
    expect(screen.queryByText('Use smaller version')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('rejects a smaller result when its rendering changes', async () => {
    vi.mocked(sameAppearance).mockResolvedValueOnce(false)
    renderInput({value: icon, schemaType: enabled})
    fireEvent.click(screen.getByText('Optimize SVG'))
    await screen.findByText('No smaller version available.')
    expect(sameAppearance).toHaveBeenCalledWith(icon, '<svg><path fill="#123"/></svg>')
    expect(screen.queryByText('Use smaller version')).toBeNull()
  })

  it('discards a comparison that finishes after a paste', async () => {
    const pending = Promise.withResolvers<boolean>()
    vi.mocked(sameAppearance).mockReturnValueOnce(pending.promise)
    renderInput({value: icon, schemaType: enabled})
    fireEvent.click(screen.getByText('Optimize SVG'))
    await waitFor(() => expect(vi.mocked(sameAppearance).mock.lastCall).toBeDefined())
    fireEvent.paste(screen.getByLabelText('Replace SVG'), {
      clipboardData: {getData: () => '<svg/>'},
    })
    await act(async () => pending.resolve(true))
    expect(screen.queryByText('Use smaller version')).toBeNull()
  })

  it('offers text color for a solid icon only', () => {
    const {onChange, unmount} = renderInput({value: icon, schemaType: enabled})
    fireEvent.click(screen.getByText('Use text color'))
    expect(onChange).toHaveBeenCalledWith(set(icon.replace('#123', 'currentColor')))
    unmount()
    renderInput({value: fixture('logo.svg'), schemaType: enabled})
    expect(screen.queryByText('Use text color')).toBeNull()
  })
  it('keeps the previous drawing after a disguised PNG or malformed paste', async () => {
    const {container, onChange} = renderInput({value: fixture('logo.svg')})
    const input = screen.getByLabelText('Replace SVG')
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'logo.svg', {type: 'image/svg+xml'})
    fireEvent.change(input, {target: {files: [file]}})
    expect((await screen.findByRole('alert')).textContent).toMatch(/valid SVG/)
    fireEvent.paste(input, {clipboardData: {getData: () => '<svg><g></svg>'}})
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelector('svg circle')).not.toBeNull()
  })

  it('accepts paste and drop without rewriting the text', async () => {
    const {onChange} = renderInput()
    const input = screen.getByLabelText('Upload SVG')
    const markup = '  <svg/>\n'
    fireEvent.paste(input, {clipboardData: {getData: () => markup}})
    expect(onChange).toHaveBeenCalledWith(set(markup))
    const drawing = fixture('unsafe/hostile.svg')
    fireEvent.drop(input, {dataTransfer: {files: [new File([drawing], 'drawing.svg')]}})
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(set(drawing)))
  })

  it('ignores paste and drop while read-only', async () => {
    const {onChange} = renderInput({readOnly: true})
    const input = screen.getByLabelText('Upload SVG')
    fireEvent.paste(input, {clipboardData: {getData: () => '<svg/>'}})
    fireEvent.drop(input, {dataTransfer: {files: [new File(['<svg/>'], 'drawing.svg')]}})
    await act(async () => {})
    expect(onChange).not.toHaveBeenCalled()
  })

  it('warns only above 100 KiB of UTF-8 text', () => {
    const value = '<svg>a</svg>'.padEnd(102400)
    renderInput({value})
    expect(screen.queryByText(/each query/)).toBeNull()
    cleanup()
    renderInput({value: value.replace('a', 'é')})
    expect(screen.getByText('102.4 KB')).toBeTruthy()
    expect(screen.getByText(/Consider optimizing/)).toBeTruthy()
  })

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
    const {container} = renderInput({value: fixture('unsafe/hostile.svg')})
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
