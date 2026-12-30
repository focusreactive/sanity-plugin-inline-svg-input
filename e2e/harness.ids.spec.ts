import {expect, test} from '@playwright/test'

import {sharedIds} from '../test/sharedIds'

test('shared CSS classes resolve to the gradient in their own logo', async ({page}) => {
  await page.goto('/?gradients=class')
  const logos = page.locator('[data-inline-svg-preview] svg')
  await expect(logos).toHaveCount(2)
  const fills = await logos.evaluateAll((elements) =>
    elements.map((logo) => ({
      actual: getComputedStyle(logo.querySelector('rect')!).fill,
      expected: `url("#${logo.querySelector('linearGradient')!.id}")`,
    })),
  )
  for (const {actual, expected} of fills) expect(actual).toBe(expected)
})

test('each inline logo paints with its own gradient', async ({page}) => {
  await page.goto('/?gradients')
  const logos = page.locator('[data-inline-svg-preview] svg')
  await expect(logos).toHaveCount(2)
  async function expectColor(index: number, color: string) {
    const logo = logos.nth(index)
    const gradient = await logo.screenshot()
    await logo
      .locator('rect')
      .evaluate((rectangle, fill) => rectangle.setAttribute('fill', fill), color)
    expect(gradient.equals(await logo.screenshot()), color).toBe(true)
  }
  await expectColor(0, 'red')
  await expectColor(1, 'blue')
})

for (const place of ['field', 'list'] as const) {
  for (const [kind, drawings] of Object.entries(sharedIds)) {
    test(`the second drawing in a ${place} keeps its own ${kind}`, async ({page}) => {
      async function picture(values: string[]) {
        await page.goto('/')
        await expect(page.getByTestId('field')).toBeVisible()
        await page.evaluate(
          async ({url, values, place}) => {
            const {mountDrawings} = await import(url)
            mountDrawings(values, place)
          },
          {url: '/@fs/' + process.cwd() + '/e2e/mountField.tsx', values, place},
        )
        const shown = page.getByTestId('mounted').locator('[data-svg-measured=true]')
        await expect(shown).toHaveCount(values.length)
        return shown.last().screenshot({animations: 'disabled'})
      }
      const [first, second] = drawings
      const alone = await picture([second])
      expect(alone.equals(await picture([first])), 'the drawings look different').toBe(false)
      expect(alone.equals(await picture([first, second])), 'it looks as it does alone').toBe(true)
    })
  }
}
