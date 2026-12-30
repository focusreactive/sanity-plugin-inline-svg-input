import {expect, type Page} from '@playwright/test'

import type {FieldSetup} from './mountField'

/** Mounts a field with its own options and width beside the one in the harness. */
export async function mount(page: Page, setup: FieldSetup) {
  await page.evaluate(
    async ({url, setup}) => {
      const {mountField} = await import(url)
      mountField(setup)
    },
    {url: '/@fs/' + process.cwd() + '/e2e/mountField.tsx', setup},
  )
  // Each mount lands directly after the harness field, so the newest one comes first.
  const field = page.getByTestId('mounted').first()
  if (setup.value)
    await expect(field.locator('[data-background]')).toHaveAttribute('data-svg-measured', 'true')
  return field
}
