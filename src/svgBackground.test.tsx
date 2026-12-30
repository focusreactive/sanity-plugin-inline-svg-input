import {createHash, webcrypto} from 'node:crypto'

import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import type {StringInputProps} from 'sanity'
import {afterEach, expect, it, vi} from 'vitest'

import {InlineSvgInput} from './InlineSvgInput'
vi.mock('./sameAppearance', () => ({sameAppearance: async () => true}))

const client = vi.hoisted(() => ({getDocument: vi.fn(), createOrReplace: vi.fn(), delete: vi.fn()}))
vi.mock('sanity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('sanity')>()),
  useClient: () => client,
}))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

const value = '<svg><circle r="1"/></svg>'
const identifier = 'inlineSvgBackground.' + createHash('sha256').update(value).digest('hex')
function field(readOnly = false) {
  vi.stubGlobal('crypto', webcrypto)
  const onChange = vi.fn()
  const props = {
    value,
    onChange,
    readOnly,
    schemaType: {},
    renderDefault: vi.fn(),
  } as unknown as StringInputProps
  return {...render(<InlineSvgInput {...props} />), onChange}
}
function select(label: string) {
  fireEvent.click(screen.getByRole('button', {name: label}))
}
it('shares only a digest and choice and removes the preference on Auto', async () => {
  const first = field()
  select('Dark')
  await waitFor(() =>
    expect(client.createOrReplace).toHaveBeenCalledWith({
      _id: identifier,
      _type: 'inlineSvgBackground',
      background: 'Dark',
    }),
  )
  expect(first.onChange).not.toHaveBeenCalled()
  first.unmount()
  client.getDocument.mockResolvedValue({background: 'Dark'})
  const second = field()
  await screen.findByRole('button', {name: 'Dark', pressed: true})
  expect(client.getDocument).toHaveBeenCalledWith(identifier)
  select('Auto')
  await waitFor(() => expect(client.delete).toHaveBeenCalledWith(identifier))
  expect(second.onChange).not.toHaveBeenCalled()
})
it('reads the shared choice but keeps read-only changes local', async () => {
  client.getDocument.mockResolvedValue({background: 'Light'})
  field(true)
  await screen.findByRole('button', {name: 'Light', pressed: true})
  select('Dark')
  expect(screen.getByRole('button', {name: 'Dark', pressed: true})).toBeTruthy()
  select('Auto')
  expect(client.createOrReplace).not.toHaveBeenCalled()
  expect(client.delete).not.toHaveBeenCalled()
})
it('keeps a newer selection when a read finishes late and resets on changed text', async () => {
  const pending = Promise.withResolvers<{background: string}>()
  client.getDocument.mockReturnValueOnce(pending.promise)
  const view = field()
  await waitFor(() => expect(client.getDocument).toHaveBeenCalledWith(identifier))
  select('Light')
  await act(async () => {
    pending.resolve({background: 'Dark'})
    await pending.promise
  })
  expect(screen.getByRole('button', {name: 'Light', pressed: true})).toBeTruthy()
  const props = {
    value: value + ' ',
    schemaType: {},
    renderDefault: vi.fn(),
  } as unknown as StringInputProps
  view.rerender(<InlineSvgInput {...props} />)
  expect(screen.getByRole('button', {name: 'Auto', pressed: true})).toBeTruthy()
  await waitFor(() => expect(client.getDocument).toHaveBeenCalledTimes(2))
  expect(client.getDocument.mock.calls[1][0]).not.toBe(identifier)
})
it('keeps the selection local when sharing fails', async () => {
  client.createOrReplace.mockRejectedValue(new Error('denied'))
  field()
  select('Dark')
  await screen.findByText('Dark background not saved. Only you see it.')
  expect(screen.getByRole('button', {name: 'Dark', pressed: true})).toBeTruthy()
})
it('waits for a save from a previously mounted field', async () => {
  const pending = Promise.withResolvers<void>()
  client.createOrReplace.mockReturnValue(pending.promise)
  const first = field()
  select('Dark')
  first.unmount()
  field()
  await waitFor(() => expect(client.createOrReplace).toHaveBeenCalled())
  expect(client.getDocument).not.toHaveBeenCalled()
  pending.resolve()
  await waitFor(() => expect(client.getDocument).toHaveBeenCalled())
})
it('does not erase a choice while loading Studio defaults', async () => {
  const pending = Promise.withResolvers<{background: string}>()
  client.getDocument.mockReturnValue(pending.promise)
  field()
  select('Auto')
  pending.resolve({background: 'Dark'})
  await screen.findByRole('button', {name: 'Dark', pressed: true})
  expect(client.delete).not.toHaveBeenCalled()
})

it.each([
  'Reduce file size',
  'Edit code',
  'Color 1',
  'Title',
  'Trim empty space',
  'Make it resize',
  'Match text color',
])('copies Dark only to the result of %s', async (action) => {
  vi.stubGlobal('crypto', webcrypto)
  const original =
    '<svg viewBox="0 0 20 20"><!-- an editable circle with a long descriptive comment for optimization -->   <circle fill="#112233" cx="10" cy="10" r="3"/>   </svg>'
  const onChange = vi.fn()
  const props = {
    value: original,
    onChange,
    schemaType: {options: {edit: true, editCode: true, optimize: true, currentColor: true}},
    renderDefault: vi.fn(),
  } as unknown as StringInputProps
  if (action === 'Trim empty space' || action === 'Make it resize') {
    const visibility = await import('./svgVisibility')
    const useVisibility = visibility.useSvgVisibility
    vi.spyOn(visibility, 'useSvgVisibility').mockImplementation((...args) => {
      const result = useVisibility(...args)
      if (!('image' in result) || !result.sample) return result
      return {
        ...result,
        problem: action === 'Make it resize' ? ('fixedSize' as const) : ('tiny' as const),
        repair: original.replace('20 20', '15 15'),
      }
    })
  }
  const view = render(<InlineSvgInput {...props} />)
  select('Dark')
  if (action === 'Reduce file size') {
    select(action)
    fireEvent.click(await screen.findByText('Apply'))
  } else if (action === 'Match text color') select(action)
  else if (action === 'Trim empty space' || action === 'Make it resize') {
    fireEvent.click(screen.getByText(action))
    select('Apply')
  } else {
    select(action === 'Edit code' ? action : 'Edit title and colors')
    fireEvent.change(screen.getByLabelText(action === 'Edit code' ? 'SVG code' : action), {
      target: {value: action === 'Edit code' ? value : action === 'Title' ? 'Sun' : '#abcdef'},
    })
    select('Apply')
  }
  expect(onChange).toHaveBeenCalledOnce()
  const next = onChange.mock.calls[0][0].value
  expect(next).not.toBe(original)
  view.rerender(<InlineSvgInput {...props} value={next} />)
  expect(screen.getByRole('button', {name: 'Dark', pressed: true})).toBeTruthy()
  await waitFor(() =>
    expect(client.createOrReplace).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: 'inlineSvgBackground.' + createHash('sha256').update(next).digest('hex'),
        background: 'Dark',
      }),
    ),
  )
  expect(client.delete).not.toHaveBeenCalled()
})

it('restores the original with its own background and writes nothing to it', async () => {
  vi.stubGlobal('crypto', webcrypto)
  client.getDocument.mockResolvedValue({background: 'Dark'})
  const onChange = vi.fn()
  const props = {
    value,
    onChange,
    schemaType: {options: {editCode: true}},
    renderDefault: vi.fn(),
  } as unknown as StringInputProps
  const view = render(<InlineSvgInput {...props} />)
  await screen.findByRole('button', {name: 'Dark', pressed: true})
  select('Edit code')
  const next = '<svg><circle r="3"/></svg>'
  fireEvent.change(screen.getByLabelText('SVG code'), {target: {value: next}})
  select('Apply')
  view.rerender(<InlineSvgInput {...props} value={next} />)
  select('Light')
  await waitFor(() => expect(client.createOrReplace).toHaveBeenCalledTimes(2))
  select('Restore original')
  view.rerender(<InlineSvgInput {...props} />)
  await screen.findByRole('button', {name: 'Dark', pressed: true})
  expect(client.createOrReplace.mock.calls.map(([saved]) => saved._id)).not.toContain(identifier)
})

/** Applies a change with the background as it is, then the steps, then brings the original back. */
async function restore(between?: () => Promise<void>) {
  vi.stubGlobal('crypto', webcrypto)
  const props = {
    value,
    onChange: vi.fn(),
    schemaType: {options: {editCode: true}},
    renderDefault: vi.fn(),
  } as unknown as StringInputProps
  const view = render(<InlineSvgInput {...props} />)
  const saved = client.getDocument.getMockImplementation()
  if (saved) await screen.findByRole('button', {name: 'Light', pressed: true})
  else select('Dark')
  if (!saved) await screen.findByText(/background not saved/)
  select('Edit code')
  const next = '<svg><circle r="3"/></svg>'
  fireEvent.change(screen.getByLabelText('SVG code'), {target: {value: next}})
  select('Apply')
  view.rerender(<InlineSvgInput {...props} value={next} />)
  await between?.()
  await screen.findByText(/background not saved/)
  client.createOrReplace.mockClear()
  select('Restore original')
  view.rerender(<InlineSvgInput {...props} />)
}
const onlyOriginal = async (id: string) => (id === identifier ? {background: 'Light'} : null)

it('keeps a choice that could not be saved when the original has none of its own', async () => {
  client.createOrReplace.mockRejectedValue(new Error('denied'))
  await restore()
  await waitFor(() => expect(client.getDocument).toHaveBeenCalledWith(identifier))
  expect(screen.getByText(/background not saved/)).toBeTruthy()
  expect(screen.getByRole('button', {name: 'Dark', pressed: true})).toBeTruthy()
  expect(client.createOrReplace).not.toHaveBeenCalled()
})

it('returns to the saved background of the original after a failed choice for the new file', async () => {
  client.getDocument.mockImplementation(onlyOriginal)
  await restore(async () => {
    await waitFor(() => expect(client.createOrReplace).toHaveBeenCalledOnce())
    client.createOrReplace.mockRejectedValue(new Error('offline'))
    select('Dark')
  })
  await screen.findByText('Light background saved for everyone')
  expect(client.createOrReplace).not.toHaveBeenCalled()
})

it('does not warn about the original when only the copy for the new file failed', async () => {
  client.getDocument.mockImplementation(onlyOriginal)
  client.createOrReplace.mockRejectedValue(new Error('denied'))
  await restore()
  await screen.findByText('Light background saved for everyone')
  expect(screen.queryByText(/not saved/)).toBeNull()
  expect(client.createOrReplace).not.toHaveBeenCalled()
})

it.each(['upload', 'paste', 'drop'])('loads the replacement background on %s', async (source) => {
  const view = field()
  select('Dark')
  await waitFor(() => expect(client.createOrReplace).toHaveBeenCalledOnce())
  const replacement = '<svg><rect width="8" height="8"/></svg>'
  const input = view.container.querySelector('input')!
  const files = [new File([replacement], 'square.svg', {type: 'image/svg+xml'})]
  if (source === 'paste') fireEvent.paste(input, {clipboardData: {getData: () => replacement}})
  else if (source === 'drop') fireEvent.drop(input, {dataTransfer: {files}})
  else fireEvent.change(input, {target: {files}})
  await waitFor(() => expect(view.onChange).toHaveBeenCalledOnce())
  client.getDocument.mockResolvedValue({background: 'Light'})
  const props = {
    value: replacement,
    schemaType: {},
    renderDefault: vi.fn(),
  } as unknown as StringInputProps
  view.rerender(<InlineSvgInput {...props} />)
  await screen.findByRole('button', {name: 'Light', pressed: true})
  expect(client.createOrReplace).toHaveBeenCalledOnce()
  expect(client.delete).not.toHaveBeenCalled()
})
it('preserves the inherited choice locally if writing over an existing preference fails', async () => {
  vi.stubGlobal('crypto', webcrypto)
  client.getDocument
    .mockResolvedValueOnce({background: 'Dark'})
    .mockResolvedValue({background: 'Light'})
  client.createOrReplace.mockRejectedValue(new Error('denied'))
  const onChange = vi.fn()
  const props = {
    value,
    onChange,
    schemaType: {options: {editCode: true}},
    renderDefault: vi.fn(),
  } as unknown as StringInputProps
  const view = render(<InlineSvgInput {...props} />)
  await screen.findByRole('button', {name: 'Dark', pressed: true})
  select('Edit code')
  fireEvent.change(screen.getByLabelText('SVG code'), {
    target: {value: '<svg><circle r="3"/></svg>'},
  })
  select('Apply')
  view.rerender(<InlineSvgInput {...props} value={onChange.mock.calls[0][0].value} />)
  await screen.findByText(/background not saved/)
  expect(client.getDocument).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', {name: 'Dark', pressed: true})).toBeTruthy()
})
