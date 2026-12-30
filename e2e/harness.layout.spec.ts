import {join} from 'node:path'

import {expect, test, type Locator, type Page} from '@playwright/test'

import {fixture} from '../test/fixture'
import {mount} from './field'
import type {FieldSetup} from './mountField'

const shotsDirectory = process.env.SHOTS_DIR ?? join(process.cwd(), 'e2e/screenshots')
const everything = {
  edit: true,
  editCode: true,
  optimize: true,
  currentColor: true,
  playback: true,
}
// A document, a narrow pane, and half of a side panel, as the Studio measures them.
const widths = [600, 280, 174]

async function open(page: Page, setup: FieldSetup, query = '') {
  await page.emulateMedia({reducedMotion: 'no-preference'})
  await page.goto('/' + query)
  await expect(page.getByTestId('field')).toBeVisible()
  // Not the Studio's font, which would arrive from the network while a test measures.
  await page.addStyleTag({content: 'body {font-family: Arial, sans-serif}'})
  return mount(page, {options: everything, ...setup})
}

/** The place of every control that can be seen, by its name. */
function places(field: Locator) {
  return field.evaluate((root) => {
    const from = root.getBoundingClientRect()
    return Array.from(root.querySelectorAll('button, label'))
      .filter((control) => getComputedStyle(control).visibility !== 'hidden')
      .map((control) => {
        const {left, right, top, bottom} = control.getBoundingClientRect()
        const name = control.getAttribute('aria-label') ?? control.textContent
        return {
          name: name.replace('Stop', 'Play'),
          left: left - from.left,
          right: right - from.left,
          top: top - from.top,
          bottom: bottom - from.top,
        }
      })
  })
}

async function choose(field: Locator, name: string) {
  const tool = field.getByRole('button', {name, exact: true})
  if (await tool.first().isVisible()) return tool.first().click()
  await field.getByRole('button', {name: 'More'}).click()
  return field.getByRole('menuitem', {name, exact: true}).click()
}

for (const width of widths) {
  test(`nothing in the bar moves between Play and Stop at ${width}`, async ({page}) => {
    const field = await open(page, {value: fixture('bounce.svg'), width})
    const before = await places(field)
    expect(before.length).toBeGreaterThan(4)
    await field.getByRole('button', {name: 'Play animation'}).click()
    await expect(field.getByRole('button', {name: 'Stop animation'})).toBeVisible()
    expect(await places(field)).toEqual(before)
  })

  test(`the edit panel keeps its colors and its buttons on one line each at ${width}`, async ({
    page,
  }) => {
    const field = await open(page, {value: fixture('logo.svg'), width})
    await choose(field, 'Edit title and colors')
    const tops = (controls: Locator) =>
      controls.evaluateAll((all) => all.map((control) => control.getBoundingClientRect().top))
    const colors = await tops(field.locator('input[type=color]'))
    expect(colors).toHaveLength(3)
    expect(new Set(colors).size).toBe(1)
    const buttons = await tops(field.getByRole('button'))
    expect(buttons).toHaveLength(2)
    expect(new Set(buttons).size).toBe(1)
    expect(await field.evaluate((root) => root.scrollWidth - root.clientWidth)).toBe(0)
  })

  test(`trims a logo on a large artboard at ${width}`, async ({page}) => {
    const original = fixture('artboard-logo.svg')
    const field = await open(page, {value: original, width})
    const stored = field.getByTestId('mounted-value')
    await choose(field, 'Trim empty space')
    await expect(field.getByText(/200\s×\s200 becomes/)).toBeVisible()
    await expect(stored).toHaveJSProperty('textContent', original)
    await field.getByRole('button', {name: 'Apply'}).click()
    const [box, outer] = await stored.evaluate((element) => {
      const root = new DOMParser().parseFromString(
        element.textContent,
        'image/svg+xml',
      ).documentElement
      const numbers = (...names: string[]) =>
        names.flatMap((name) => (root.getAttribute(name) ?? '').split(' ').map(Number))
      return [numbers('viewBox'), numbers('width', 'height')]
    })
    // The drawing is 120 by 32 at 40, 84. The margin is a tenth of its longer side.
    expect(box).toEqual([28, 72, 144, 56])
    expect(outer[0]).toBe(200)
    expect(outer[0] / outer[1]).toBeCloseTo(144 / 56, 1)
    await field.getByRole('button', {name: 'Restore original'}).click()
    await expect(stored).toHaveJSProperty('textContent', original)
  })
}

for (const width of widths) {
  for (const [tool, value] of [
    ['Edit title and colors', fixture('logo.svg')],
    ['Edit code', fixture('logo.svg')],
    ['Reduce file size', fixture('empty-space.svg')],
  ]) {
    test(`${tool} can be taken back at ${width}`, async ({page}) => {
      const field = await open(page, {value, width})
      const stored = field.getByTestId('mounted-value')
      await choose(field, tool)
      if (tool === 'Edit title and colors') await field.getByLabel('Title').fill('Two shapes')
      if (tool === 'Edit code')
        await field.getByLabel('SVG code').fill(value.replace(/#[\da-f]{6}/i, '#445566'))
      await field.getByRole('button', {name: 'Apply'}).click()
      await expect(stored).not.toHaveJSProperty('textContent', value)
      const restore = field.getByRole('button', {name: 'Restore original'})
      await expect(restore).toBeVisible()
      expect(await field.evaluate((root) => root.scrollWidth - root.clientWidth)).toBe(0)
      await restore.click()
      await expect(stored).toHaveJSProperty('textContent', value)
      await expect(restore).toHaveCount(0)
    })
  }
}

test('the sizes stand in one row under the drawing in half of a side panel', async ({page}) => {
  const field = await open(page, {value: fixture('logo.svg'), width: 174})
  const boxes = await field
    .locator('img[data-svg-size]')
    .evaluateAll((all) => all.map((image) => image.getBoundingClientRect().toJSON()))
  const middles = boxes.map((box) => box.y + box.height / 2)
  for (const middle of middles) expect(middle).toBeCloseTo(middles[0], 0)
  expect(boxes.map((box) => box.width)).toEqual([16, 24, 32])
  const drawing = await field.locator('[data-background] svg').boundingBox()
  const bounds = await field.boundingBox()
  if (!drawing || !bounds) throw new Error('Missing the drawing or its field')
  expect(drawing.y + drawing.height).toBeLessThanOrEqual(Math.min(...boxes.map((box) => box.y)))
  // The drawing has the whole width, so it stands in the middle.
  expect(drawing.x - bounds.x).toBeCloseTo(bounds.x + bounds.width - drawing.x - drawing.width, 0)
})

const states: Record<string, FieldSetup> = {
  moving: {value: fixture('bounce.svg')},
  icon: {value: fixture('empty-space.svg')},
  photo: {value: fixture('blue-marble.svg')},
  fixed: {value: fixture('missing-viewbox.svg')},
  readonly: {value: fixture('bounce.svg'), readOnly: true},
  plain: {value: fixture('logo.svg'), options: {}},
  empty: {},
}
for (const [state, setup] of Object.entries(states)) {
  // Both sides of each change in the layout, and a width where some tools do not fit.
  for (const width of [600, 500, 441, 439, 280, 270, 269, 174]) {
    test(`every control stays inside the field and on one line: ${state} ${width}`, async ({
      page,
    }) => {
      const field = await open(page, {...setup, width})
      for (const place of await places(field)) {
        expect(place.left, place.name).toBeGreaterThan(0)
        expect(place.right, place.name).toBeLessThan(width)
      }
      if (setup.value) {
        const bar = field.getByRole('group', {name: 'SVG tools'})
        expect((await bar.boundingBox())?.height).toBe(34)
      }
      expect(await field.evaluate((root) => root.scrollWidth - root.clientWidth)).toBe(0)
      // No control is squeezed below the width its own words need.
      const squeezed = await field.locator('button').evaluateAll((all) =>
        all
          .filter((control) => {
            const {width} = control.getBoundingClientRect()
            control.style.minWidth = 'max-content'
            const needed = control.getBoundingClientRect().width
            control.style.minWidth = ''
            return needed > width + 0.5
          })
          .map((control) => control.textContent),
      )
      expect(squeezed).toEqual([])
    })
  }
}

test('a field that becomes narrow by its own scrollbar does not switch back', async ({page}) => {
  const field = await open(page, {value: fixture('logo.svg'), width: 445})
  const ground = field.locator('[data-background]')
  await expect(ground).toHaveAttribute('data-room', 'wide')
  await field.evaluate((root) => (root.style.width = '430px'))
  await expect(ground).toHaveAttribute('data-room', 'narrow')
  await field.evaluate((root) => (root.style.width = '445px'))
  await expect.poll(() => field.evaluate((root) => root.getBoundingClientRect().width)).toBe(445)
  await expect(ground).toHaveAttribute('data-room', 'narrow')
  await field.evaluate((root) => (root.style.width = '600px'))
  await expect(ground).toHaveAttribute('data-room', 'wide')
})

test('a tool without room moves into the menu and comes back', async ({page}) => {
  const field = await open(page, {value: fixture('empty-space.svg'), width: 600})
  const optimize = field.getByRole('button', {name: 'Reduce file size'})
  await expect(optimize).toBeVisible()
  await field.evaluate((root) => (root.style.width = '500px'))
  await expect(optimize).toBeHidden()
  await field.getByRole('button', {name: 'More'}).click()
  await expect(field.getByRole('menuitem')).toHaveText(['Reduce file size', 'Remove'])
  await page.keyboard.press('Escape')
  await expect(field.getByRole('button', {name: 'More'})).toBeFocused()
  await field.evaluate((root) => (root.style.width = '600px'))
  await expect(optimize).toBeVisible()
  await expect(field.getByRole('button', {name: 'Remove SVG'})).toBeVisible()
})

test('the menu and the tips lie above a pane that cuts everything else off', async ({page}) => {
  const field = await open(page, {value: fixture('logo.svg'), width: 280})
  await field.evaluate((root) => {
    root.style.height = '60px'
    root.style.overflow = 'hidden'
  })
  await field.getByRole('button', {name: 'Dark', exact: true}).hover()
  await expect(field.getByText('Dark background')).toBeVisible()
  await field.getByRole('button', {name: 'More'}).click()
  await expect(field.getByText('Dark background')).toHaveCount(0)
  const remove = field.getByRole('menuitem', {name: 'Remove'})
  const box = await remove.boundingBox()
  if (!box) throw new Error('Missing the last entry of the menu')
  expect(
    await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.textContent,
      [box.x + 20, box.y + box.height / 2],
    ),
  ).toBe('Remove')
  // A press outside closes it.
  await page.mouse.click(5, 5)
  await expect(remove).toHaveCount(0)
})

for (const scheme of ['light', 'dark']) {
  for (const width of widths) {
    test(`@screenshot layout ${scheme} ${width}`, async ({page}) => {
      const field = await open(
        page,
        {value: fixture('empty-space.svg'), width},
        '?scheme=' + scheme,
      )
      const capture = (state: string) =>
        field.screenshot({path: join(shotsDirectory, `harness-${state}-${scheme}-${width}.png`)})
      await capture('tiny')
      await choose(field, 'Trim empty space')
      await capture('trim')
      await field.getByRole('button', {name: 'Cancel'}).click()
      await choose(field, 'Edit title and colors')
      await capture('edit')
    })
  }
}
