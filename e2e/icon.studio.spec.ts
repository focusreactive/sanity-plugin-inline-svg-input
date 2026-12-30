import {randomUUID} from 'node:crypto'
import {join} from 'node:path'

import {expect, test} from '@playwright/test'

import {formatComparison, formatSize} from '../src/fileSize'

const compass = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- Compass icon exported from the navigation toolbar -->
  <path fill="#172135" fill-rule="evenodd"
    d="M50 4a46 46 0 1 0 0 92 46 46 0 1 0 0-92zm0 7a39 39 0 1 0 0 78 39 39 0 1 0 0-78zM75 25 58 58 25 75 42 42zM50 45a5 5 0 1 0 0 10 5 5 0 1 0 0-10z"/>
</svg>`

async function request(endpoint: string, body: object) {
  const project = process.env.SANITY_E2E_PROJECT_ID
  if (!project || process.env.SANITY_E2E_DATASET !== 'e2e')
    throw new Error('Requires test dataset e2e')
  const response = await fetch(
    `https://${project}.api.sanity.io/v2025-02-19/data/${endpoint}/e2e${endpoint === 'query' ? '?perspective=raw' : ''}`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.SANITY_E2E_SESSION_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
  )
  expect(response.status).toBe(200)
  return (await response.json()).result
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`@screenshot icon options ${colorScheme}`, async ({page}) => {
    test.setTimeout(120_000)
    const id = randomUUID()
    const draft = 'drafts.' + id
    const ids = [id, draft]
    const capture = async (view: string) => {
      await page.mouse.move(0, 0)
      await page.screenshot({
        path: join(process.env.SHOTS_DIR ?? 'e2e/screenshots', `${view}-${colorScheme}.png`),
        animations: 'disabled',
      })
    }
    await request('mutate', {
      mutations: [{create: {_id: id, _type: 'iconExample', title: 'Compass', icon: compass}}],
    })
    try {
      await page.emulateMedia({colorScheme})
      await page.setViewportSize({width: 1440, height: 1000})
      await page.goto(`/intent/edit/id=${id};type=iconExample/`)
      await expect(page.getByText('Replace SVG', {exact: true})).toBeVisible({timeout: 60_000})
      await expect(page.getByRole('button', {name: 'Remove SVG'})).toBeEnabled({timeout: 30000})
      const button = (name: string) => page.getByRole('button', {name, exact: true})
      const savedIcon = () => request('query', {query: '*[_id == $draft][0].icon', params: {draft}})
      const preview = page.locator('svg[viewBox="0 0 100 100"] path')
      await button('Reduce file size').click()
      await expect(button('Apply')).toBeVisible()
      const comparison = await page
        .locator('output')
        .filter({hasText: 'It looks the same'})
        .innerText()
      await capture('size-comparison')
      await button('Cancel').click()
      await expect(button('Apply')).toBeHidden()
      expect(await savedIcon()).toBeNull()
      expect(await request('query', {query: '*[_id == $id][0].icon', params: {id}})).toBe(compass)

      await button('Reduce file size').click()
      await button('Apply').click()
      // Studio first creates the draft as a copy of the published document, then saves the change.
      let smaller = compass
      await expect
        .poll(async () => (smaller = (await savedIcon()) ?? compass), {timeout: 30000})
        .not.toBe(compass)
      expect(Buffer.byteLength(smaller)).toBeLessThan(Buffer.byteLength(compass))
      expect(comparison).toBe(
        formatComparison(Buffer.byteLength(compass), Buffer.byteLength(smaller)) +
          '. It looks the same.',
      )
      expect(smaller).toContain('#172135')
      await expect(page.getByText(formatSize(Buffer.byteLength(smaller)))).toBeVisible()
      await capture('size-after')
      await button('Restore original').click()
      await expect.poll(savedIcon, {timeout: 30000}).toBe(compass)
      await button('Reduce file size').click()
      await button('Apply').click()
      await expect.poll(savedIcon, {timeout: 30000}).toBe(smaller)

      await button('Dark').click()
      await expect(button('Dark')).toHaveAttribute('aria-pressed', 'true')
      await expect(preview).toHaveCSS('fill', 'rgb(23, 33, 53)')
      await capture('text-color-before')
      await button('Match text color').click()
      await expect
        .poll(savedIcon, {timeout: 30000})
        .toBe(smaller.replace('#172135', 'currentColor'))
      await expect(preview).toHaveAttribute('fill', 'currentColor')
      const darkFill = await preview.evaluate((element) => getComputedStyle(element).fill)
      await capture('text-color-after')
      await button('Light').click()
      await expect(button('Light')).toHaveAttribute('aria-pressed', 'true')
      await expect(preview).not.toHaveCSS('fill', darkFill)
      await capture('light-background')
      await page.setViewportSize({width: 420, height: 1000})
      await button('Dark').click()
      await expect(preview).toHaveCSS('fill', darkFill)
      await capture('text-color-mobile')

      await page.locator('input[name="inline-svg"]').setInputFiles('test/fixtures/logo.svg')
      await expect.poll(savedIcon, {timeout: 30000}).toContain('linearGradient')
      await expect(button('Match text color')).toBeHidden()

      const rotatingCompass = compass.replace(
        '/>',
        `>
        <animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="4s" repeatCount="indefinite"/>
      </path>`,
      )
      await page.locator('input[name="inline-svg"]').setInputFiles({
        name: 'rotating.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from(rotatingCompass),
      })
      await expect.poll(savedIcon, {timeout: 30000}).toBe(rotatingCompass)
      // At this width the menu holds the tools.
      await button('More').click()
      await page.getByRole('menuitem', {name: 'Reduce file size'}).click()
      await button('Apply').click()
      // The query can briefly return the previous upload while the draft is indexed.
      let optimizedAnimation = ''
      await expect
        .poll(
          async () => {
            optimizedAnimation = (await savedIcon()) ?? ''
            return (
              optimizedAnimation !== rotatingCompass &&
              optimizedAnimation.includes('animateTransform')
            )
          },
          {timeout: 30000},
        )
        .toBe(true)
      expect(optimizedAnimation).toContain('animateTransform')
      expect(Buffer.byteLength(optimizedAnimation)).toBeLessThan(Buffer.byteLength(rotatingCompass))
      // The Studio sanitizes previews. Check playback of the saved file in an isolated image.
      await page.goto('about:blank')
      const image = page.locator('img[alt="Rotating compass"]')
      await page.evaluate((markup) => {
        const element = new Image(100, 100)
        element.alt = 'Rotating compass'
        element.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)
        document.body.append(element)
        return element.decode()
      }, optimizedAnimation)
      const initial = await image.screenshot()
      await expect.poll(() => image.screenshot()).not.toEqual(initial)
    } finally {
      await request('mutate', {mutations: ids.map((documentId) => ({delete: {id: documentId}}))})
      expect(await request('query', {query: '*[_id in $ids]._id', params: {ids}})).toEqual([])
    }
  })
}
