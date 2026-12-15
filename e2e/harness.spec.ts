import {readFileSync} from 'node:fs'
import {join} from 'node:path'

import {expect, test} from '@playwright/test'

const fixturePath = (name: string) => join(process.cwd(), 'test/fixtures', name)

test.describe('inline SVG input in the harness', () => {
  test('uploading a file stores its text and previews it', async ({page}) => {
    await page.goto('/')
    const field = page.getByTestId('field')
    await expect(field.getByText('Upload SVG')).toBeVisible()

    await field.locator('input[type="file"]').setInputFiles(fixturePath('logo.svg'))

    await expect(page.getByTestId('stored-value')).toHaveText(
      readFileSync(fixturePath('logo.svg'), 'utf8'),
    )
    await expect(field.locator('svg circle')).toBeVisible()
    await expect(field.getByRole('button', {name: 'Remove SVG'})).toBeVisible()
  })

  test('removing asks first and unsets the value only after confirming', async ({page}) => {
    await page.goto('/?value=logo')
    const field = page.getByTestId('field')

    page.once('dialog', (dialog) => void dialog.dismiss())
    await field.getByRole('button', {name: 'Remove SVG'}).click()
    await expect(field.locator('svg circle')).toBeVisible()

    page.once('dialog', (dialog) => void dialog.accept())
    await field.getByRole('button', {name: 'Remove SVG'}).click()
    await expect(page.getByTestId('stored-value')).toHaveText('(unset)')
    await expect(field.getByText('Upload SVG')).toBeVisible()
  })

  test('a hostile SVG runs no script in the Studio, but is stored as uploaded', async ({page}) => {
    await page.goto('/')
    const field = page.getByTestId('field')
    await field.locator('input[type="file"]').setInputFiles(fixturePath('hostile.svg'))
    await expect(field.locator('svg circle')).toBeVisible()
    await field.locator('svg circle').click({force: true})
    await field.locator('svg rect').click({force: true})

    expect(await page.evaluate(() => (window as {__pwned?: string}).__pwned)).toBeUndefined()
    await expect(field.locator('script, foreignObject, iframe')).toHaveCount(0)
    // The stored value keeps the script: anything that renders it without sanitizing is exposed.
    await expect(page.getByTestId('stored-value')).toContainText('<script>')
  })

  test('the field picks up the Studio focus ring through --card-focus-ring-color', async ({
    page,
  }) => {
    await page.goto('/')
    const container = page.getByTestId('field').locator('> div')
    const before = await container.evaluate((element) => getComputedStyle(element).borderColor)
    await page.getByTestId('field').locator('input[type="file"]').focus()
    await expect
      .poll(() => container.evaluate((element) => getComputedStyle(element).borderColor))
      .not.toBe(before)
  })

  for (const width of [1440, 640, 520, 420]) {
    for (const value of ['logo', 'wordmark']) {
      test(`the remove button does not cover the ${value} at ${width} wide`, async ({page}) => {
        await page.setViewportSize({width, height: 1000})
        await page.goto(`/?value=${value}`)
        const field = page.getByTestId('field')
        const button = await field.getByRole('button', {name: 'Remove SVG'}).boundingBox()
        const image = await field.locator('svg').boundingBox()
        if (!button || !image) throw new Error('Expected both the button and the image on screen')

        expect(image.height).toBeGreaterThan(50)
        const apart =
          button.y + button.height <= image.y ||
          image.y + image.height <= button.y ||
          button.x + button.width <= image.x ||
          image.x + image.width <= button.x
        expect(apart, JSON.stringify({button, image})).toBe(true)
      })
    }
  }
})
