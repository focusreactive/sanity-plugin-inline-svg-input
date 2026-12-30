import {mkdirSync} from 'node:fs'
import {join} from 'node:path'

import {expect, test} from '@playwright/test'

// Runs only in the `studio` Playwright project, which exists only when SANITY_E2E_PROJECT_ID
// and SANITY_E2E_SESSION_TOKEN are set. Each run creates a draft in the test dataset.
const shotsDirectory = process.env.SHOTS_DIR ?? join(process.cwd(), 'e2e/screenshots')
mkdirSync(shotsDirectory, {recursive: true})
const logoPath = join(process.cwd(), 'test/fixtures/logo.svg')

for (const width of [1440, 420] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`@screenshot studio upload ${colorScheme} ${width}`, async ({page}) => {
      // The Studio follows the system colour scheme unless the editor picked one.
      await page.emulateMedia({colorScheme})
      await page.setViewportSize({width, height: 1000})
      await page.goto('/intent/create/type=inlineSvgTest/')

      const fileInput = page.locator('input[type="file"][name="inline-svg"]').first()
      // The input stays disabled until the Studio has opened the new document for editing.
      await expect(fileInput).toBeEnabled({timeout: 60_000})
      await page.screenshot({
        path: join(shotsDirectory, `studio-empty-${colorScheme}-${width}.png`),
      })

      await fileInput.setInputFiles(logoPath)
      const bar = page.getByRole('group', {name: 'SVG tools'}).first()
      const preview = page
        .locator('svg')
        .filter({has: page.locator('title', {hasText: 'Test logo'})})
        .first()
      await expect(bar.getByText('Replace SVG', {exact: true})).toBeVisible()
      await expect(preview).toBeVisible()
      await expect(page.getByText(/KB, 120\s×\s120/).first()).toBeVisible()
      await expect(async () => {
        const drawing = await preview.boundingBox()
        const tools = await bar.boundingBox()
        if (!drawing || !tools) throw new Error('Missing the drawing or its bar')
        expect(tools.y + tools.height).toBeLessThanOrEqual(drawing.y)
        expect(tools.x).toBeGreaterThanOrEqual(0)
        expect(tools.x + tools.width).toBeLessThanOrEqual(width)
      }).toPass({timeout: 5000})
      await page.screenshot({path: join(shotsDirectory, `studio-logo-${colorScheme}-${width}.png`)})
    })
  }
}
