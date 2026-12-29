import {mkdirSync} from 'node:fs'
import {join} from 'node:path'

import {expect, test, type Locator, type Page} from '@playwright/test'

import {fixture} from '../test/fixture'

const shotsDirectory = process.env.SHOTS_DIR ?? join(process.cwd(), 'e2e/screenshots')
mkdirSync(shotsDirectory, {recursive: true})

const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
// A quarter arc is asymmetric, so every angle paints a different frame.
const arc = 'd="M50 10a40 40 0 0 1 40 40" fill="none" stroke="#ee6040" stroke-width="14"'
const spinners = {
  CSS:
    open +
    '<style>path{transform-origin:50px 50px;animation:spin 1.3s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}</style>' +
    `<path ${arc}/></svg>`,
  SMIL:
    open +
    `<path ${arc}><animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="1.3s" repeatCount="indefinite"/></path></svg>`,
}

const blocked = 'Playback was blocked. The still preview is shown.'
const reduced = 'Playback is off because your system asks for reduced motion.'

async function mount(page: Page, value: string) {
  await page.evaluate(
    async ({url, markup}) => {
      const {mountPlayback} = await import(url)
      mountPlayback(markup)
    },
    {url: '/@fs/' + process.cwd() + '/e2e/mountPlayback.tsx', markup: value},
  )
  // Each mount lands directly after the harness field, so the newest one comes first.
  const field = page.getByTestId('playback').first()
  await expect(field.locator('[data-background]')).toHaveAttribute('data-svg-measured', 'true')
  return field
}

async function openField(page: Page, value: string, query = '') {
  await page.goto('/' + query)
  await expect(page.getByTestId('field')).toBeVisible()
  return mount(page, value)
}

async function decodeImages(field: Locator) {
  await field
    .locator('img')
    .evaluateAll((images) =>
      Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
    )
}

async function expectStill(target: Locator) {
  const first = await target.screenshot()
  await target.page().waitForTimeout(350)
  expect((await target.screenshot()).equals(first)).toBe(true)
}

async function expectMoving(target: Locator) {
  const first = await target.screenshot()
  await expect.poll(async () => (await target.screenshot()).equals(first)).toBe(false)
}

test.beforeEach(async ({page}) => {
  // Playwright asks for reduced motion by default, which would turn playback off.
  await page.emulateMedia({reducedMotion: 'no-preference'})
})

for (const [kind, spinner] of Object.entries(spinners)) {
  test(`plays and stops a ${kind} spinner by keyboard without patching`, async ({page}) => {
    const field = await openField(page, spinner)
    const preview = field.locator('[data-background]')
    const sizes = field.getByRole('group', {name: 'Actual sizes'})
    await decodeImages(field)
    await expectStill(preview)
    await expectStill(sizes)
    const play = field.getByRole('button', {name: 'Play animation'})
    await play.focus()
    await page.keyboard.press('Enter')
    const stop = field.getByRole('button', {name: 'Stop animation'})
    await expect(stop).toBeFocused()
    await decodeImages(field)
    await expectMoving(preview)
    await expectStill(sizes)
    await page.keyboard.press('Enter')
    await expect(play).toBeFocused()
    await decodeImages(field)
    await expectStill(preview)
    await expect(field.getByTestId('patch-count')).toHaveText('0')
    await expect(field.getByTestId('playback-stored')).toHaveJSProperty('textContent', spinner)
  })

  test(`keeps a ${kind} spinner visible when images are blocked`, async ({page}) => {
    await page.goto('/')
    await expect(page.getByTestId('field')).toBeVisible()
    await page.evaluate(() => {
      const policy = document.createElement('meta')
      policy.httpEquiv = 'Content-Security-Policy'
      policy.content = "img-src 'none'"
      document.head.append(policy)
    })
    const field = await mount(page, spinner)
    const drawing = field.locator('[data-background] svg path')
    await expect(drawing).toBeVisible()
    await field.getByRole('button', {name: 'Play animation'}).click()
    await expect(field.getByText(blocked)).toBeVisible()
    await expect(drawing).toBeVisible()
  })
}

test('reduced motion stops playback and keeps it off after a reload', async ({page}) => {
  let field = await openField(page, spinners.CSS)
  await field.getByRole('button', {name: 'Play animation'}).click()
  await page.emulateMedia({reducedMotion: 'reduce'})
  await expect(field.getByRole('button', {name: 'Play animation'})).toBeDisabled()
  await expect(field.getByText(reduced)).toBeVisible()
  await decodeImages(field)
  await expectStill(field.locator('[data-background]'))
  await page.reload()
  await expect(page.getByTestId('field')).toBeVisible()
  field = await mount(page, spinners.CSS)
  await expect(field.getByRole('button', {name: 'Play animation'})).toBeDisabled()
  await decodeImages(field)
  await expectStill(field.locator('[data-background]'))
})

test('replacing a playing spinner with a static logo removes playback', async ({page}) => {
  const field = await openField(page, spinners.SMIL)
  await field.getByRole('button', {name: 'Play animation'}).click()
  await expect(field.getByAltText('SVG animation')).toBeVisible()
  await field.locator('input[type="file"]').setInputFiles({
    name: 'logo.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(fixture('logo.svg')),
  })
  await expect(field.getByText('No animation found in this SVG.')).toBeVisible()
  await expect(field.getByAltText('SVG animation')).toHaveCount(0)
  await expect(field.getByRole('button', {name: /animation/})).toHaveCount(0)
  await expect(field.locator('[data-background] svg circle')).toBeVisible()
})

test('a hostile drawing runs no script, loads nothing and leaves Studio styles alone', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('example.invalid')) requests.push(request.url())
  })
  const hostile = fixture('unsafe/hostile.svg').replace(
    '</svg>',
    '<style>@import url(https://example.invalid/import.css);' +
      '@keyframes blink{50%{opacity:0}}' +
      'circle{animation:blink 1s infinite;background:url(https://example.invalid/css.png)}' +
      'body,div{display:none;color:red}</style>' +
      '<image href="https://example.invalid/image.png" width="10" height="10"/>' +
      '<rect width="10" height="10" fill="url(https://example.invalid/paint.svg#a)">' +
      '<animate attributeName="x" values="0;50" dur="1s" repeatCount="indefinite"/></rect></svg>',
  )
  await page.goto('/')
  const card = page.getByTestId('field')
  await expect(card).toBeVisible()
  const styles = () =>
    card.evaluate((element) =>
      [document.body, element].map((target) => {
        const {display, color, backgroundColor} = getComputedStyle(target)
        return {display, color, backgroundColor}
      }),
    )
  const before = await styles()
  const field = await mount(page, hostile)
  await field.getByRole('button', {name: 'Play animation'}).click()
  await expect(field.getByAltText('SVG animation')).toBeVisible()
  await decodeImages(field)
  await page.waitForTimeout(350)
  await mount(page, fixture('unsafe/external.svg'))
  await page.waitForTimeout(350)
  expect(await page.evaluate(() => '__pwned' in window)).toBe(false)
  expect(requests).toEqual([])
  expect(await styles()).toEqual(before)
})

for (const width of [1440, 420]) {
  for (const scheme of ['light', 'dark']) {
    for (const state of ['still', 'playing', 'message']) {
      test(`@screenshot playback ${state} ${scheme} ${width}`, async ({page}) => {
        await page.setViewportSize({width, height: 1000})
        if (state === 'message') await page.emulateMedia({reducedMotion: 'reduce'})
        const field = await openField(page, spinners.CSS, '?scheme=' + scheme)
        if (state === 'playing') await field.getByRole('button', {name: 'Play animation'}).click()
        await decodeImages(field)
        expect(
          await field.evaluate((element) => element.scrollWidth - element.clientWidth),
        ).toBeLessThanOrEqual(0)
        await field.screenshot({
          path: join(shotsDirectory, `harness-playback-${state}-${scheme}-${width}.png`),
        })
      })
    }
  }
}
