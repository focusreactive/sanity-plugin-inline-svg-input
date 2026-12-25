import {expect, test} from '@playwright/test'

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
