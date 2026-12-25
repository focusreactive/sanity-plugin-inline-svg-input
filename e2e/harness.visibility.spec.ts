import {expect, test} from '@playwright/test'

import {fixture} from '../test/fixture'

for (const file of [
  'white-fill',
  'white-style-block',
  'white-style-attribute',
  'white-use',
  'white-card',
  'tiny-circle',
  'tiny-path',
  'tiny-pair',
  'tiny-dimensions',
  'unscaled-style',
  'unscaled-stroke',
]) {
  for (const scheme of ['light', 'dark']) {
    test(`visibility of ${file} on ${scheme}`, async ({page}) => {
      await page.goto('/?scheme=' + scheme)
      const source = fixture(file + '.svg')
      await page.locator('input[type=file]').setInputFiles({
        name: file + '.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from(source),
      })
      const field = page.locator('[data-background]').first()
      const stored = page.getByTestId('stored-value')
      await expect(stored).toHaveJSProperty('textContent', source)
      await expect(field).toHaveAttribute('data-svg-measured', 'true')
      const thumbnail = page.getByTestId('array-preview').locator('[data-svg-thumbnail]').first()
      await expect(thumbnail).toHaveAttribute('data-svg-measured', 'true')
      await Promise.all(
        [field, thumbnail].map(async (preview) => {
          const drawing = preview.locator('svg, img')
          await expect(drawing).toBeVisible()
          await drawing.evaluate(async (element) => {
            if (element instanceof HTMLImageElement) await element.decode()
          })
          if (file.startsWith('white-')) {
            if (scheme === 'light') {
              await expect(preview).toHaveAttribute(
                'data-contrast',
                file === 'white-card' ? 'neutral' : 'dark',
              )
            } else {
              expect(await preview.getAttribute('data-contrast')).toBeNull()
            }
          }
        }),
      )
      if (file.startsWith('white-')) return
      const trim = file.startsWith('tiny-')
      await page.getByRole('button', {name: trim ? 'Trim empty space' : 'Add viewBox'}).click()
      await expect(stored).toHaveJSProperty('textContent', source)
      await page.getByRole('button', {name: 'Apply fix'}).click()
      const box = await stored.evaluate((element) =>
        new DOMParser()
          .parseFromString(element.textContent ?? '', 'image/svg+xml')
          .documentElement.getAttribute('viewBox'),
      )
      if (trim) {
        const [left, top, width, height] = (box ?? '').split(' ').map(Number)
        expect(left).toBeLessThan(480)
        expect(top).toBeLessThan(480)
        expect(left + width).toBeGreaterThan(file === 'tiny-pair' ? 525 : 520)
        expect(top + height).toBeGreaterThan(520)
        expect(Math.max(width, height)).toBeLessThan(70)
      } else {
        expect(box).toBe(file === 'unscaled-style' ? '0 0 16 16' : '0 0 24 24')
      }
      await page.getByRole('button', {name: 'Restore original'}).click()
      await expect(stored).toHaveJSProperty('textContent', source)
    })
  }
}

test('a failed pixel read leaves the Studio background and stored drawing alone', async ({
  page,
}) => {
  await page.addInitScript(() => {
    CanvasRenderingContext2D.prototype.getImageData = () => {
      throw new DOMException('Pixel read blocked', 'SecurityError')
    }
  })
  await page.goto('/')
  const source = fixture('white-fill.svg')
  await page.locator('input[type=file]').setInputFiles({
    name: 'white.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(source),
  })
  const field = page.locator('[data-background]').first()
  await expect(field).toHaveAttribute('data-svg-measured', 'true')
  expect(await field.getAttribute('data-contrast')).toBeNull()
  await expect(field.locator('svg')).toHaveAttribute('viewBox', '0 0 100 100')
  await expect(page.getByTestId('stored-value')).toHaveJSProperty('textContent', source)
})
