import {randomUUID} from 'node:crypto'
import {join} from 'node:path'

import {expect, test, type Locator, type Page} from '@playwright/test'

import {fixture} from '../test/fixture'

const shotsDirectory = process.env.SHOTS_DIR ?? 'e2e/screenshots'

async function mutate(...mutations: object[]) {
  const project = process.env.SANITY_E2E_PROJECT_ID
  if (!project || process.env.SANITY_E2E_DATASET !== 'e2e')
    throw new Error('Requires test dataset e2e')
  const response = await fetch(
    `https://${project}.api.sanity.io/v2025-02-19/data/mutate/e2e?visibility=sync`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.SANITY_E2E_SESSION_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({mutations}),
    },
  )
  expect(response.status).toBe(200)
}

const visible = (field: Locator, name: string) =>
  field.getByRole('button', {name, exact: true}).first()

/** Uses a tool from the bar, or from the menu when the field is narrow. */
async function choose(field: Locator, name: string) {
  if (await visible(field, name).isVisible()) return visible(field, name).click()
  await visible(field, 'More').click()
  return field.getByRole('menuitem', {name, exact: true}).click()
}

type State = {
  value?: string
  locked?: boolean
  /** The field without options, which stands beside the one with every option. */
  plain?: boolean
  reducedMotion?: boolean
  before?: (page: Page) => Promise<unknown>
  act?: (field: Locator) => Promise<unknown>
  shows: (field: Locator) => Promise<unknown>
}

const text = (words: string | RegExp) => (field: Locator) =>
  expect(field.getByText(words).first()).toBeVisible()
const bounce = fixture('bounce.svg')
const logo = fixture('logo.svg')

const states: Record<string, State> = {
  'moving': {
    value: bounce,
    shows: (field) => expect(visible(field, 'Play animation')).toBeVisible(),
  },
  'playing': {
    value: bounce,
    act: (field) => visible(field, 'Play animation').click(),
    async shows(field) {
      await expect(visible(field, 'Stop animation')).toBeVisible()
      const picture = field.getByAltText('SVG animation')
      const first = await picture.screenshot()
      await expect.poll(async () => (await picture.screenshot()).equals(first)).toBe(false)
    },
  },
  'reduced-motion': {
    value: bounce,
    reducedMotion: true,
    async shows(field) {
      await text('The animation is off because your computer is set to reduce motion.')(field)
      await expect(field.getByRole('button', {name: /animation/})).toHaveCount(0)
    },
  },
  'blocked': {
    value: bounce,
    // A strict Studio sends this with its page, so it holds before the first picture loads.
    before: (page) =>
      page.route('**/intent/**', async (route) => {
        const response = await route.fetch()
        const headers = {...response.headers(), 'content-security-policy': "img-src 'none'"}
        await route.fulfill({response, headers})
      }),
    act: (field) => visible(field, 'Play animation').click(),
    async shows(field) {
      await text(
        'This Studio blocks the animation and the small sizes. You see the still picture.',
      )(field)
      await expect(field.locator('[data-background] svg')).toBeVisible()
      await expect(field.locator('img')).toHaveCount(0)
    },
  },
  'needs-a-click': {
    value: bounce.replace('dur="2s"', 'dur="2s" begin="click"'),
    shows: text(/can’t play here/),
  },
  'still': {value: logo, shows: text(/120\s×\s120, no\sanimation/)},
  'one-color': {
    value: fixture('arrow.svg'),
    async act(field) {
      await choose(field, 'Match text color')
    },
    shows: text('The icon now takes the color of the text around it.'),
  },
  'tiny': {
    value: fixture('empty-space.svg'),
    async act(field) {
      await text(/Most of this SVG is empty space/)(field)
      await choose(field, 'Trim empty space')
    },
    shows: text(/1000\s×\s1000 becomes 48\s×\s48/),
  },
  'faint': {
    value: fixture('white-lettering.svg'),
    shows: (field) =>
      expect(field.locator('[data-background]')).toHaveAttribute('data-svg-measured', 'true'),
  },
  'large': {
    value: fixture('blue-marble.svg'),
    shows: text('This file is large and can slow down your site.'),
  },
  'huge': {value: fixture('oversized.svg'), shows: text(/MB, /)},
  'empty': {shows: text('or drop an SVG file here, or paste its code')},
  'read-only': {
    value: bounce,
    locked: true,
    async shows(field) {
      await expect(visible(field, 'Play animation')).toBeVisible()
      await expect(field.getByText('Replace SVG', {exact: true})).toHaveCount(0)
      await expect(visible(field, 'More')).toHaveCount(0)
    },
  },
  'wrong-file': {
    value: logo,
    act: (field) =>
      field.locator('input[type=file]').setInputFiles({
        name: 'photo.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from([137, 80, 78, 71]),
      }),
    async shows(field) {
      await expect(field.getByRole('alert')).toContainText('That was not a valid SVG.')
      await expect(field.locator('[data-background] svg circle')).toBeVisible()
    },
  },
  'smaller-version': {
    value: fixture('honeybee.svg'),
    act: (field) => choose(field, 'Reduce file size'),
    shows: (field) => expect(visible(field, 'Apply')).toBeVisible({timeout: 20_000}),
  },
  'edited': {
    value: logo,
    async act(field) {
      await choose(field, 'Edit title and colors')
      await field.getByLabel('Title', {exact: true}).fill('Two shapes')
      await visible(field, 'Apply').click()
    },
    async shows(field) {
      await text('Changes applied.')(field)
      await expect(visible(field, 'Restore original')).toBeVisible()
    },
  },
  'background-not-saved': {
    value: logo,
    before: (page) =>
      page.route('**/data/mutate/**', (route) =>
        route.request().postData()?.includes('inlineSvgBackground')
          ? route.fulfill({status: 403, json: {error: {description: 'Insufficient permissions'}}})
          : route.continue(),
      ),
    act: (field) => visible(field, 'Dark').click(),
    async shows(field) {
      await text('Dark background not saved. Only you see it.')(field)
      await expect(visible(field, 'Try again')).toBeVisible()
    },
  },
  'no-options': {
    value: logo,
    plain: true,
    async shows(field) {
      await expect(field.getByRole('button', {name: /Edit|Reduce|Match|Play/})).toHaveCount(0)
    },
  },
}

// One document shows two widths at once: 600 and 283 px in a large window, 174 px in a small one.
const windows = [
  {width: 1440, fields: {600: 'wide', 280: 'half'}},
  {width: 420, fields: {174: 'half'}},
]

for (const [name, state] of Object.entries(states)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`@screenshot the field in a Studio: ${name} ${colorScheme}`, async ({browser}, info) => {
      test.setTimeout(90_000)
      const id = `layout-${randomUUID()}`
      const {value} = state
      await mutate({
        create: {
          _id: id,
          _type: 'fieldWidths',
          title: `Layout ${name}`,
          locked: state.locked ?? false,
        },
      })
      try {
        // One field per request, because three copies of the huge drawing pass the size limit.
        if (value) {
          await mutate({patch: {id, set: {wide: value}}})
          await mutate({patch: {id, set: {[state.plain ? 'plain' : 'half']: value}}})
        }
        await Promise.all(
          windows.map(async ({width, fields}) => {
            const context = await browser.newContext({
              ...info.project.use,
              colorScheme,
              reducedMotion: state.reducedMotion ? 'reduce' : 'no-preference',
              viewport: {width, height: 1600},
            })
            const page = await context.newPage()
            await state.before?.(page)
            await page.goto(`/intent/edit/id=${id};type=fieldWidths/`)
            const field = (path: string) => page.locator(`[data-testid="field-${path}"]`)
            await expect(field('wide').getByRole('group', {name: 'SVG tools'})).toBeVisible({
              timeout: 60_000,
            })
            if (!state.locked)
              await expect(field('wide').locator('input[type=file]')).toBeEnabled({timeout: 30_000})
            const paths = Object.entries(fields).map(([size, path]) => ({
              size,
              path: state.plain && path === 'half' ? 'plain' : path,
            }))
            await Promise.all(
              paths.map(async ({size, path}, order) => {
                if (state.plain && path === 'wide') return
                const target = field(path)
                // One after the other, because an open menu closes when another field takes focus.
                await page.waitForTimeout(order * 1500)
                await target.scrollIntoViewIfNeeded()
                await state.act?.(target)
                await state.shows(target)
                const root = target.getByRole('group', {name: 'SVG tools'}).locator('..')
                const box = await root.boundingBox()
                expect(Math.abs((box?.width ?? 0) - Number(size))).toBeLessThan(5)
                // Nothing is cut off, runs out of the field or falls into a second line of the bar.
                expect(
                  await root.evaluate((element) => element.scrollWidth - element.clientWidth),
                ).toBe(0)
                const outside = await root.evaluate((element) => {
                  const from = element.getBoundingClientRect()
                  return Array.from(element.querySelectorAll('button, label, output, img'))
                    .filter((child) => getComputedStyle(child).visibility !== 'hidden')
                    .filter((child) => {
                      const inner = child.getBoundingClientRect()
                      return inner.left < from.left || inner.right > from.right
                    })
                    .map((child) => child.textContent)
                })
                expect(outside).toEqual([])
                await root.screenshot({
                  path: join(shotsDirectory, `studio-layout-${name}-${colorScheme}-${size}.png`),
                })
              }),
            )
            await context.close()
          }),
        )
      } finally {
        await mutate({delete: {query: `*[_id in ["${id}", "drafts.${id}"]]`}})
      }
    })
  }
}
