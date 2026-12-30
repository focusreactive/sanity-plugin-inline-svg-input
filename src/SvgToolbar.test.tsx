import {act, cleanup, fireEvent, render, screen, within} from '@testing-library/react'
import {useState} from 'react'
import {set, type StringInputProps} from 'sanity'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgInput} from './InlineSvgInput'

vi.mock('./sameAppearance', () => ({sameAppearance: async () => true}))

const everything = {
  edit: true,
  editCode: true,
  optimize: true,
  currentColor: true,
  playback: true,
}
const icon = '<svg viewBox="0 0 20 20">   <path fill="#112233" d="M5 5h10v10z"/>   </svg>'

let width = 0
// jsdom lays nothing out: every element is as wide as this test says.
beforeEach(() => {
  width = 0
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => width)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function field(original: string | undefined, props: Partial<StringInputProps> = {}) {
  const changed = vi.fn()
  let lock: (locked: boolean) => void = () => {}
  function Field() {
    const [value, setValue] = useState(original)
    const [readOnly, setReadOnly] = useState(false)
    lock = (locked) => act(() => setReadOnly(locked))
    const inputProps = {
      id: 'logo',
      value,
      readOnly,
      schemaType: {options: everything},
      onChange: (patch: {type: string; value?: string}) => {
        changed(patch)
        setValue(patch.type === 'set' ? patch.value : undefined)
      },
      ...props,
    } as unknown as StringInputProps
    return <InlineSvgInput {...inputProps} />
  }
  return {...render(<Field />), changed, lock: (locked: boolean) => lock(locked)}
}

const button = (name: string) => screen.getByRole('button', {name})
const more = () => button('More')
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), {target: {value}})
const paste = (text: string) =>
  fireEvent.paste(screen.getByLabelText('Replace SVG'), {clipboardData: {getData: () => text}})
const press = (key: string) => fireEvent.keyDown(document.activeElement!, {key})
const items = () => within(screen.getByRole('menu')).getAllByRole('menuitem')

describe('the bar', () => {
  it('names every tool in full, whatever is written on it', () => {
    field(icon)
    expect(button('Edit title and colors').textContent).toBe('Edit')
    expect(button('Edit code')).toBeTruthy()
    expect(button('Match text color')).toBeTruthy()
    expect(button('Reduce file size')).toBeTruthy()
    expect(button('Remove SVG')).toBeTruthy()
    expect(screen.queryByRole('button', {name: 'More'})).toBeNull()
  })

  it('keeps the words Play and Stop in one place and reads out only the one that applies', () => {
    field(fixture('bounce.svg'))
    const play = button('Play animation')
    const [playWord, stopWord] = ['Play', 'Stop'].map((word) => within(play).getByText(word))
    expect(playWord.parentElement).toBe(stopWord.parentElement)
    expect(getComputedStyle(playWord).visibility).not.toBe('hidden')
    expect(getComputedStyle(stopWord).visibility).toBe('hidden')
    fireEvent.click(play)
    expect(button('Stop animation')).toBe(play)
    expect(getComputedStyle(playWord).visibility).toBe('hidden')
    expect(getComputedStyle(stopWord).visibility).not.toBe('hidden')
  })

  it('keeps the tools in place while a question waits for its answer', async () => {
    const {changed} = field(icon)
    fireEvent.click(button('Reduce file size'))
    await screen.findByText(/It looks the same/)
    const waiting = button('Edit code. Choose below first')
    expect(waiting.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(waiting)
    expect(screen.queryByLabelText('SVG code')).toBeNull()
    expect(changed).not.toHaveBeenCalled()
    fireEvent.click(button('Cancel'))
    expect(document.activeElement).toBe(button('Reduce file size'))
  })

  it('restores the color that Match text color replaced', () => {
    const {changed} = field(icon)
    fireEvent.click(button('Match text color'))
    expect(changed).toHaveBeenLastCalledWith(
      expect.objectContaining({value: expect.stringContaining('fill="currentColor"')}),
    )
    expect(screen.getByText('The icon now takes the color of the text around it.')).toBeTruthy()
    // It keeps its place and the focus, so a second press hits nothing else.
    const used = button('Match text color. It takes the text color now')
    expect(document.activeElement).toBe(used)
    expect(used.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button('Restore original'))
    expect(changed).toHaveBeenLastCalledWith(set(icon))
    expect(button('Match text color')).toBeTruthy()
  })

  it.each([
    ['Edit title and colors', 'Changes applied.', () => type('Title', 'Arrow')],
    ['Edit code', 'Changes applied.', () => type('SVG code', icon.replace('#112233', '#445566'))],
    ['Reduce file size', 'File size reduced.', () => screen.findByText(/It looks the same/)],
  ])('restores the file that %s replaced', async (tool, done, answer) => {
    const {changed} = field(icon)
    fireEvent.click(button(tool))
    await answer()
    fireEvent.click(button('Apply'))
    expect(changed).toHaveBeenCalledOnce()
    expect(changed.mock.lastCall?.[0].value).not.toBe(icon)
    expect(screen.getByText(done)).toBeTruthy()
    expect(document.activeElement).toBe(button(tool))
    fireEvent.click(button('Restore original'))
    expect(changed).toHaveBeenLastCalledWith(set(icon))
    expect(screen.queryByRole('button', {name: 'Restore original'})).toBeNull()
    expect(document.activeElement).toBe(button(tool))
  })

  it('offers nothing to restore when the code was applied as it was', () => {
    field(icon)
    fireEvent.click(button('Edit code'))
    fireEvent.click(button('Apply'))
    expect(screen.queryByRole('button', {name: 'Restore original'})).toBeNull()
  })

  function recolor(from: string, to: string) {
    fireEvent.click(button('Edit code'))
    type('SVG code', from.replace('#112233', to))
    fireEvent.click(button('Apply'))
  }

  it('restores the last file only, and nothing after a new upload', () => {
    const {changed} = field(icon)
    recolor(icon, '#445566')
    recolor(icon, '#778899')
    fireEvent.click(button('Restore original'))
    expect(changed).toHaveBeenLastCalledWith(set(icon.replace('#112233', '#445566')))
    paste(icon.replace('#112233', '#778899'))
    expect(screen.queryByRole('button', {name: 'Restore original'})).toBeNull()
    recolor(icon, '#112233')
    expect(button('Restore original')).toBeTruthy()
    paste(fixture('logo.svg'))
    expect(screen.queryByRole('button', {name: 'Restore original'})).toBeNull()
  })

  it.each([
    [
      'a code panel that was cancelled',
      () => {
        fireEvent.click(button('Edit code'))
        fireEvent.click(button('Cancel'))
      },
    ],
    [
      'the same code applied again',
      () => {
        fireEvent.click(button('Edit code'))
        fireEvent.click(button('Apply'))
      },
    ],
    ['a paste that was no SVG', () => paste('hello')],
  ])('keeps the way back after %s', (_, between) => {
    const {changed} = field(icon)
    recolor(icon, '#445566')
    between()
    fireEvent.click(button('Restore original'))
    expect(changed).toHaveBeenLastCalledWith(set(icon))
  })

  it('hides the way back while the document is locked, and brings it back', () => {
    const {lock} = field(icon)
    recolor(icon, '#445566')
    lock(true)
    expect(screen.queryByRole('button', {name: 'Restore original'})).toBeNull()
    lock(false)
    expect(button('Restore original')).toBeTruthy()
  })

  it('shows a tip on hover, and Escape closes only the tip', () => {
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    field(icon)
    const dark = button('Dark')
    // jsdom has no pointer events, so the type has to be set by hand.
    const enter = new MouseEvent('pointerover', {bubbles: true})
    Object.defineProperty(enter, 'pointerType', {value: 'mouse'})
    fireEvent(dark, enter)
    expect(screen.getByText('Dark background')).toBeTruthy()
    fireEvent.keyDown(dark, {key: 'Escape'})
    expect(screen.queryByText('Dark background')).toBeNull()
    expect(outside).not.toHaveBeenCalled()
    // A control without a tip leaves the key to the dialog around the field.
    const code = button('Edit code')
    vi.spyOn(code, 'matches').mockReturnValue(true)
    fireEvent.focus(code)
    fireEvent.keyDown(code, {key: 'Escape'})
    expect(outside).toHaveBeenCalledOnce()
    window.removeEventListener('keydown', outside)
  })

  it('keeps the title of the field in the name of the file input', () => {
    render(<label htmlFor="logo">Company logo</label>)
    field(icon)
    expect(screen.getByLabelText('Company logo')).toBe(screen.getByLabelText('Replace SVG'))
    expect(screen.getByLabelText('Replace SVG').getAttribute('aria-label')).toBeNull()
  })

  it('leaves the focus alone when the editor moved on before the smaller file came', async () => {
    const large = icon.replace('</svg>', `${' '.repeat(110_000)}</svg>`)
    field(large)
    const inMessage = () => screen.getAllByRole('button', {name: 'Reduce file size'}).at(-1)!
    inMessage().focus()
    fireEvent.click(inMessage())
    button('Dark').focus()
    await screen.findByText(/It looks the same/)
    expect(document.activeElement).toBe(button('Dark'))
    fireEvent.click(button('Cancel'))
    inMessage().focus()
    fireEvent.click(inMessage())
    await screen.findByText(/It looks the same/)
    expect(document.activeElement).toBe(button('Reduce file size. Choose below first'))
  })
})

describe('the menu of a narrow field', () => {
  beforeEach(() => {
    width = 280
  })

  it('holds the tools and Remove, and keeps Replace in the bar', () => {
    field(icon)
    expect(screen.queryByRole('button', {name: 'Edit code'})).toBeNull()
    expect(screen.getByText('Replace').matches('label')).toBe(true)
    fireEvent.click(more())
    expect(items().map((item) => item.textContent)).toEqual([
      'Edit title and colors',
      'Edit code',
      'Match text color',
      expect.stringMatching(/^Trim empty space/),
      'Reduce file size',
      'Remove',
    ])
  })

  it('also holds Replace in half of a side panel', () => {
    width = 174
    const {container} = field(icon)
    expect(screen.queryByText('Replace')).toBeNull()
    const input = container.querySelector<HTMLInputElement>('input[type=file]')!
    expect(input.tabIndex).toBe(-1)
    const chooser = vi.spyOn(input, 'click')
    fireEvent.click(more())
    fireEvent.click(items()[0])
    expect(chooser).toHaveBeenCalledOnce()
  })

  it('works with the keys of a native menu', () => {
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    field(icon)
    more().focus()
    press('ArrowDown')
    expect(document.activeElement).toBe(items()[0])
    press('ArrowDown')
    expect(document.activeElement?.textContent).toBe('Edit code')
    press('End')
    expect(document.activeElement?.textContent).toBe('Remove')
    press('ArrowDown')
    expect(document.activeElement).toBe(items()[0])
    press('ArrowUp')
    expect(document.activeElement?.textContent).toBe('Remove')
    press('Home')
    press('r')
    expect(document.activeElement?.textContent).toBe('Reduce file size')
    outside.mockClear()
    press('Escape')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(more())
    // A Studio dialog listens on the window and would close with the menu.
    expect(outside).not.toHaveBeenCalled()
    window.removeEventListener('keydown', outside)
  })

  it('closes when the focus leaves it', () => {
    field(icon)
    fireEvent.click(more())
    fireEvent.blur(document.activeElement!, {relatedTarget: button('Dark')})
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('names the reason of a tool that is off and does nothing on a click', () => {
    field('<svg viewBox="0 0 9 9"><path style="fill:red" d="M0 0h9v9z"/></svg>')
    fireEvent.click(more())
    const edit = items()[0]
    expect(edit.textContent).toBe('Edit title and colorsNot possible in this file')
    expect(edit.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(edit)
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(screen.queryByLabelText('Title')).toBeNull()
  })

  it('gives the focus back to its button after an edit', () => {
    field(icon)
    fireEvent.click(more())
    fireEvent.click(items()[1])
    expect(document.activeElement).toBe(screen.getByLabelText('SVG code'))
    fireEvent.click(button('Cancel'))
    expect(document.activeElement).toBe(more())
  })

  it('removes only after a confirmation and leaves the focus on Upload', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const {changed} = field(icon)
    fireEvent.click(more())
    fireEvent.click(items().at(-1)!)
    expect(changed).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    fireEvent.click(more())
    fireEvent.click(items().at(-1)!)
    expect(changed).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(screen.getByLabelText('Upload SVG'))
  })
})

describe('blocked pictures', () => {
  it('hides the sizes that cannot be shown and says why', () => {
    const {container} = field(fixture('logo.svg'))
    const size = () => container.querySelector('img[data-svg-size]')
    fireEvent.error(size()!)
    expect(size()).toBeNull()
    expect(screen.getByText('This Studio blocks the small sizes.')).toBeTruthy()
  })

  it('names both when the animation is blocked too', () => {
    const {container} = field(fixture('bounce.svg'))
    fireEvent.error(container.querySelector('img[data-svg-size]')!)
    fireEvent.click(button('Play animation'))
    fireEvent.error(screen.getByAltText('SVG animation'))
    expect(
      screen.getByText(
        'This Studio blocks the animation and the small sizes. You see the still picture.',
      ),
    ).toBeTruthy()
    expect(container.querySelector('[data-background] svg')).not.toBeNull()
  })
})

it('says where a dragged file lands', () => {
  const {container} = field(icon)
  const root = container.firstElementChild!
  const leave = (to: Element) => {
    // jsdom has no drag events, so the element the pointer enters has to be set by hand.
    const event = new Event('dragleave', {bubbles: true})
    Object.defineProperty(event, 'relatedTarget', {value: to})
    fireEvent(root, event)
  }
  fireEvent.dragOver(root, {dataTransfer: {types: ['text/plain']}})
  expect(screen.queryByText('Drop to replace')).toBeNull()
  fireEvent.dragOver(root, {dataTransfer: {types: ['Files']}})
  expect(screen.getByText('Drop to replace')).toBeTruthy()
  leave(screen.getByText('Drop to replace'))
  expect(screen.getByText('Drop to replace')).toBeTruthy()
  leave(document.body)
  expect(screen.queryByText('Drop to replace')).toBeNull()
})
