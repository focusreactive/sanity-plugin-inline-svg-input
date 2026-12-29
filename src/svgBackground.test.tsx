import {createHash, webcrypto} from 'node:crypto'

import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import type {StringInputProps} from 'sanity'
import {afterEach, expect, it, vi} from 'vitest'

import {InlineSvgInput} from './InlineSvgInput'

const client = vi.hoisted(() => ({getDocument: vi.fn(), createOrReplace: vi.fn(), delete: vi.fn()}))
vi.mock('sanity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('sanity')>()),
  useClient: () => client,
}))
afterEach(() => {
  cleanup()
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
  fireEvent.click(screen.getByText(label))
}
it('shares only a digest and choice and removes the preference on Studio', async () => {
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
  select('Studio')
  await waitFor(() => expect(client.delete).toHaveBeenCalledWith(identifier))
  expect(second.onChange).not.toHaveBeenCalled()
})
it('reads the shared choice but keeps read-only changes local', async () => {
  client.getDocument.mockResolvedValue({background: 'Light'})
  field(true)
  await screen.findByRole('button', {name: 'Light', pressed: true})
  select('Dark')
  expect(screen.getByRole('button', {name: 'Dark', pressed: true})).toBeTruthy()
  select('Studio')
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
  expect(screen.getByRole('button', {name: 'Studio', pressed: true})).toBeTruthy()
  await waitFor(() => expect(client.getDocument).toHaveBeenCalledTimes(2))
  expect(client.getDocument.mock.calls[1][0]).not.toBe(identifier)
})
it('keeps the selection local when sharing fails', async () => {
  client.createOrReplace.mockRejectedValue(new Error('denied'))
  field()
  select('Dark')
  await screen.findByText(/only here/i)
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
  select('Studio')
  pending.resolve({background: 'Dark'})
  await screen.findByRole('button', {name: 'Dark', pressed: true})
  expect(client.delete).not.toHaveBeenCalled()
})
