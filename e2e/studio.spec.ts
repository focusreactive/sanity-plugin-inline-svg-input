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
      await expect(page.getByRole('button', {name: 'Remove SVG'}).first()).toBeVisible()
      await expect(page.locator('svg title', {hasText: 'Test logo'}).first()).toBeAttached()
      await page.screenshot({path: join(shotsDirectory, `studio-logo-${colorScheme}-${width}.png`)})
    })
  }
}
