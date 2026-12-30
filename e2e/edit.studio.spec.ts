import {randomUUID} from 'node:crypto'
import {join} from 'node:path'

import {expect, test} from '@playwright/test'

const pin = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img">
  <title>Location</title>
  <path fill="#f97316" fill-rule="evenodd"
    d="M50 96Q14 58 14 40a36 36 0 1 1 72 0Q86 58 50 96ZM50 25a15 15 0 1 0 0 30 15 15 0 1 0 0-30Z"/>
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
  test(`@screenshot edit an icon in ${colorScheme}`, async ({page}) => {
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
      mutations: [{create: {_id: id, _type: 'editableIcon', name: 'Store locator', icon: pin}}],
    })
    try {
      await page.emulateMedia({colorScheme})
      await page.setViewportSize({width: 1440, height: 1000})
      await page.goto(`/intent/edit/id=${id};type=editableIcon/`)
      await expect(page.getByText('Replace SVG', {exact: true})).toBeVisible({timeout: 60_000})
      await expect(page.getByRole('button', {name: 'Remove SVG'})).toBeEnabled({timeout: 30000})
      const button = (name: string) => page.getByRole('button', {name, exact: true})
      const savedIcon = () => request('query', {query: '*[_id == $draft][0].icon', params: {draft}})
      const revision = () => request('query', {query: '*[_id == $draft][0]._rev', params: {draft}})
      async function expectPinColor(red: number, green: number, blue: number) {
        const preview = page.getByRole('img', {name: 'Draft preview'})
        await expect(preview).toBeVisible()
        // Sample the pin below its cutout to prove the rendered preview changed before Apply.
        await expect
          .poll(() =>
            preview.evaluate(async (element: HTMLImageElement) => {
              await element.decode()
              const canvas = document.createElement('canvas')
              const context = canvas.getContext('2d')!
              context.drawImage(element, 0, 0, 100, 100)
              return Array.from(context.getImageData(50, 65, 1, 1).data)
            }),
          )
          .toEqual([red, green, blue, 255])
      }

      await expect(button('Edit title and colors')).toBeEnabled()
      await button('Edit title and colors').press('Enter')
      const title = page.getByLabel('Title', {exact: true})
      const color = page.getByLabel('Color 1', {exact: true})
      const code = page.getByRole('textbox', {name: 'SVG code', exact: true})
      await expect(title).toBeFocused()
      await button('Cancel').press('Enter')
      await expect(button('Edit title and colors')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(title).toHaveValue('Location')
      await expect(color).toHaveValue('#f97316')
      await expect(code).toBeHidden()
      await expectPinColor(249, 115, 22)
      await capture('edit-before')
      await title.fill('Find a store')
      await color.fill('#0d9488')
      await expect(color).toHaveValue('#0d9488')
      await expectPinColor(13, 148, 136)
      await capture('edit-after')
      await button('Apply').press('Enter')
      await expect(button('Edit title and colors')).toBeFocused()
      await expect.poll(savedIcon, {timeout: 30000}).toContain('#0d9488')
      const edited = await savedIcon()
      expect(edited).toContain('<title>Find a store</title>')
      expect(edited).toContain('role="img"')
      await expect(
        page.getByTestId('form-view').locator('svg[viewBox="0 0 100 100"] path'),
      ).toHaveCSS('fill', 'rgb(13, 148, 136)')
      const savedRevision = await revision()

      await button('Edit code').press('Enter')
      await expect(code).toBeFocused()
      await expect(code).toHaveValue(edited)
      async function expectRejected(invalid: string) {
        await code.fill(invalid)
        await code.press('Tab')
        await expect(button('Apply')).toBeDisabled()
        await expect(page.getByRole('alert')).toBeVisible()
        expect(await revision()).toBe(savedRevision)
      }
      await expectRejected('<svg><path></svg>')
      await expectRejected('<svg><path d="M 0 0 L"/></svg>')
      await expectRejected('<svg viewBox="0 0 10 10"><circle r="-1"/></svg>')
      await capture('edit-code-invalid')
      await button('Cancel').press('Enter')
      await expect(button('Edit code')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(code).toHaveValue(edited)
      const updated = edited.replace('#0d9488', '#8b5cf6')
      await code.fill(updated)
      await expect(button('Apply')).toBeEnabled()
      await expectPinColor(139, 92, 246)
      await capture('edit-code')
      expect(await revision()).toBe(savedRevision)
      expect(await savedIcon()).toBe(edited)
      await button('Apply').press('Enter')
      await expect(button('Edit code')).toBeFocused()
      await expect.poll(savedIcon, {timeout: 30000}).toBe(updated)
      await capture('edit-applied')
      await button('Restore original').press('Enter')
      await expect(button('Edit code')).toBeFocused()
      await expect.poll(savedIcon, {timeout: 30000}).toBe(edited)
      await expect(button('Restore original')).toBeHidden()
    } finally {
      await request('mutate', {mutations: ids.map((documentId) => ({delete: {id: documentId}}))})
      expect(await request('query', {query: '*[_id in $ids]._id', params: {ids}})).toEqual([])
    }
  })
}
