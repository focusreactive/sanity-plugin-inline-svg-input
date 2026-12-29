import {randomUUID} from 'node:crypto'
import {join} from 'node:path'

import {expect, test, type Locator} from '@playwright/test'

import {fixture} from '../test/fixture'

const shotsDirectory = process.env.SHOTS_DIR ?? 'e2e/screenshots'

async function request(endpoint: string, body: object) {
  const project = process.env.SANITY_E2E_PROJECT_ID
  if (!project || process.env.SANITY_E2E_DATASET !== 'e2e')
    throw new Error('Requires test dataset e2e')
  const url = new URL(`https://${project}.api.sanity.io/v2025-02-19/data/${endpoint}/e2e`)
  // The published perspective hides the draft saved by the input.
  if (endpoint === 'query') url.searchParams.set('perspective', 'raw')
  return fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.SANITY_E2E_SESSION_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

async function mutate(...mutations: object[]) {
  const response = await request('mutate', {mutations})
  expect(response.status).toBe(200)
}

async function queryDocuments(query: string, ids: string[]) {
  const response = await request('query', {query, params: {ids}})
  expect(response.status).toBe(200)
  return (await response.json()).result
}

const examples = [
  {file: 'white-logo.svg', title: 'White logo', box: '0 0 100 100'},
  {file: 'white-lettering.svg', title: 'White lettering', box: '0 0 220 60'},
  {file: 'small-icon.svg', title: 'Small icon', box: '0 0 16 16'},
  {
    file: 'missing-viewbox.svg',
    title: 'Missing viewBox',
    box: '0 0 16 16',
    action: 'Add viewBox',
    warning: /Without a viewBox/,
  },
  {
    file: 'empty-space.svg',
    title: 'Empty space',
    box: null,
    action: 'Trim empty space',
    warning: /Most of this SVG is empty space/,
  },
  {file: 'fine-lines.svg', title: 'Fine lines', box: '0 0 200 200'},
]
for (const colorScheme of ['light', 'dark'] as const) {
  for (const [index, asset] of examples.entries()) {
    test('@screenshot visibility ' + asset.title + ' ' + colorScheme, async ({page}) => {
      test.setTimeout(120_000)
      await page.emulateMedia({colorScheme})
      await page.setViewportSize({width: 1440, height: 1100})
      const id = randomUUID()
      const pageId = randomUUID()
      const artwork = fixture(asset.file)
      const title = asset.title + ' ' + id.slice(0, 6)
      const draft = 'drafts.' + id
      const ids = ['drafts.' + pageId, pageId, draft, id]
      await mutate(
        {create: {_id: id, _type: 'svgAsset', title, artwork}},
        {
          create: {
            _id: pageId,
            _type: 'libraryPage',
            title: 'Page ' + id,
            header: {_type: 'svgReference', _ref: id},
          },
        },
      )
      try {
        const capture = async (view: string, locator: Locator) => {
          await locator.screenshot({
            path: join(shotsDirectory, `${index + 1}-after-${colorScheme}-${view}.png`),
            animations: 'disabled',
            timeout: 5000,
          })
        }
        const picture = page
          .locator('[data-svg-thumbnail]')
          .filter({has: page.locator('title', {hasText: asset.title})})
        async function checkPreview(preview: Locator) {
          await expect(preview).toHaveAttribute('data-svg-measured', 'true')
          const box = await preview.locator('svg').getAttribute('viewBox')
          if (asset.box) expect(box).toBe(asset.box)
          else {
            // Field and thumbnail sample at different resolutions. Both need a small margin.
            const [left, top, width, height] = (box ?? '').split(' ').map(Number)
            expect(left).toBeLessThan(480)
            expect(top).toBeLessThan(480)
            expect(left + width).toBeGreaterThan(520)
            expect(top + height).toBeGreaterThan(520)
            expect(Math.max(width, height)).toBeLessThan(65)
          }
          return box
        }
        const needsContrast = asset.file.startsWith('white') === (colorScheme === 'light')
        async function checkThumbnail(container: Locator) {
          const thumbnail = container.locator(picture)
          await expect(thumbnail).toBeVisible({timeout: 15000})
          await checkPreview(thumbnail)
          // A selected Studio row can provide enough contrast on its own.
          const screenshot = await thumbnail.screenshot({animations: 'disabled', timeout: 5000})
          const visiblePixels = await page.evaluate(async (png) => {
            const image = new Image()
            image.src = 'data:image/png;base64,' + png
            await image.decode()
            const canvas = document.createElement('canvas')
            canvas.width = image.width
            canvas.height = image.height
            const context = canvas.getContext('2d')
            if (!context) throw new Error('Cannot read thumbnail')
            context.drawImage(image, 0, 0)
            const {data} = context.getImageData(0, 0, image.width, image.height)
            const padding = 4 * (image.width + 1)
            let count = 0
            for (let index = 0; index < data.length; index += 4) {
              // The red badge and Studio selection blue can have similar brightness.
              if (
                [0, 1, 2].some(
                  (channel) => Math.abs(data[index + channel] - data[padding + channel]) > 60,
                )
              )
                count++
            }
            return count
          }, screenshot.toString('base64'))
          expect(visiblePixels).toBeGreaterThan(3)
          if (asset.file === 'fine-lines.svg')
            expect(
              Number(await thumbnail.locator('path').getAttribute('stroke-width')),
            ).toBeGreaterThan(5)
        }
        await page.goto('/intent/edit/id=' + id + ';type=svgAsset/')
        const field = page.locator('[data-background]').first()
        await expect(field).toBeVisible({timeout: 60000})
        await expect(page.locator('input[name=inline-svg]')).toBeEnabled()
        const fieldBox = await checkPreview(field)
        expect(await field.getAttribute('data-contrast')).toBe(
          needsContrast ? (colorScheme === 'light' ? 'dark' : 'light') : null,
        )
        const samples = page.getByRole('group', {name: 'Actual sizes'})
        await Promise.all(
          [16, 24, 32].map(async (size) => {
            const image = samples.locator(`img[data-svg-size="${size}"]`)
            await image.evaluate((element: HTMLImageElement) => element.decode())
            const bounds = await image.boundingBox()
            expect(bounds?.width).toBe(size)
            expect(bounds?.height).toBeCloseTo(
              asset.file === 'white-lettering.svg' ? (size * 60) / 220 : size,
              1,
            )
          }),
        )
        const button = (name: string) => page.getByRole('button', {name, exact: true})
        if (asset.action) await expect(button(asset.action)).toBeEnabled()
        await capture('field', field.locator('..'))
        if (asset.file === 'white-logo.svg') {
          await page.getByRole('button', {name: 'Light', exact: true}).click()
          await expect(field).toHaveCSS('background-color', 'rgb(255, 255, 255)')
          await page.getByRole('button', {name: 'Dark', exact: true}).click()
          await expect(field).toHaveCSS('background-color', 'rgb(23, 23, 23)')
        }
        const row = page
          .locator('a[href*="' + id + '"]')
          .filter({has: picture})
          .first()
        await checkThumbnail(row)
        await capture('list', row)

        const readDraft = () => queryDocuments('*[_id in $ids].artwork', [draft])
        expect(await readDraft()).toEqual([])
        if (asset.action) {
          await expect(page.getByText(asset.warning)).toBeVisible()
          await button(asset.action).click()
          await expect(button('Apply fix')).toBeVisible()
          expect(await readDraft()).toEqual([])
          await capture('preview', field.locator('..'))
          await button('Cancel fix').click()
          await button(asset.action).click()
          await button('Apply fix').click()
          await expect
            .poll(readDraft, {timeout: 30000})
            .toEqual([expect.stringContaining(`viewBox="${fieldBox}"`)])
          await button('Restore original').click()
          await expect.poll(readDraft, {timeout: 30000}).toEqual([artwork])
        }
        await page.goto('/intent/edit/id=' + pageId + ';type=libraryPage/')
        await expect(picture.first()).toBeVisible({timeout: 30000})
        const reference = picture.locator('../../..')
        await checkThumbnail(reference)
        await capture('reference', reference)
        const picker = page.getByRole('combobox', {name: 'Footer logo'})
        await expect(picker).toBeEnabled()
        await picker.click()
        await picker.fill(title)
        await expect(picker).toHaveValue(title)
        const option = page.locator('[data-ui=AutocompleteOption]').filter({hasText: title})
        await checkThumbnail(option)
        await capture('picker', option)
      } finally {
        await mutate(...ids.map((id) => ({delete: {id}})))
        expect(await queryDocuments('*[_id in $ids]._id', ids)).toEqual([])
      }
    })
  }
}
