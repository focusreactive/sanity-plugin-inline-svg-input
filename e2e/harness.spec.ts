import {readFileSync} from 'node:fs'
import {join} from 'node:path'

import {expect, test} from '@playwright/test'

const fixturePath = (name: string) => join(process.cwd(), 'test/fixtures', name)

test.describe('inline SVG input in the harness', () => {
  test('keyboard users can choose and remove a drawing', async ({page}) => {
    await page.goto('/')
    const field = page.getByTestId('field')
    const input = field.locator('input[type="file"]')
    await expect(input).toBeEnabled()
    await page.keyboard.press('Tab')
    await expect(input).toBeFocused()
    await expect(field.getByText('Upload SVG')).toHaveCSS('outline-style', 'solid')
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('Enter')
    await (await chooser).setFiles(fixturePath('logo.svg'))
    const remove = field.getByRole('button', {name: 'Remove SVG'})
    await expect(remove).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(remove).toBeFocused()
    page.once('dialog', (dialog) => void dialog.accept())
    await page.keyboard.press('Space')
    await expect(page.getByTestId('stored-value')).toHaveText('(unset)')
  })

  test('legacy stored markup renders safely in both the field and the array', async ({page}) => {
    await page.goto('/?value=hostile')
    const field = page.getByTestId('field')
    const array = page.getByTestId('array-preview')
    await expect(field.locator('svg circle')).toBeVisible()
    await expect(array.locator('svg circle')).toBeVisible()
    await expect(
      field.or(array).locator('script, foreignObject, iframe, [onclick], [onload]'),
    ).toHaveCount(0)
    await expect(page.getByTestId('stored-value')).toHaveJSProperty(
      'textContent',
      readFileSync(fixturePath('hostile.svg'), 'utf8'),
    )
  })

  test('pasting replaces the value exactly while stripping scripts from the preview', async ({
    page,
  }) => {
    await page.goto('/?value=logo')
    const field = page.getByTestId('field')
    const input = field.locator('input[type="file"]')
    const markup = '  ' + readFileSync(fixturePath('hostile.svg'), 'utf8') + '\n'
    await input.focus()
    await input.evaluate((element, text) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      element.dispatchEvent(
        new ClipboardEvent('paste', {clipboardData, bubbles: true, cancelable: true}),
      )
    }, markup)
    await expect(page.getByTestId('stored-value')).toHaveJSProperty('textContent', markup)
    await expect(field.locator('svg rect')).toBeVisible()
    await expect(field.locator('script, [onclick], [onload]')).toHaveCount(0)
  })

  test('a renamed PNG leaves the previous drawing intact until a valid file is dropped', async ({
    page,
  }) => {
    await page.goto('/?value=logo')
    const field = page.getByTestId('field')
    await field.locator('input[type="file"]').setInputFiles({
      name: 'fake.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    })
    await expect(field.getByRole('alert')).toContainText(/valid SVG/i)
    await expect(field.locator('svg circle')).toBeVisible()
    await expect(page.getByTestId('stored-value')).toHaveJSProperty(
      'textContent',
      readFileSync(fixturePath('logo.svg'), 'utf8'),
    )
    const markup = '<svg width="32" height="16"><rect width="32" height="16"/></svg>'
    const dataTransfer = await page.evaluateHandle((text) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([text], 'drawing.svg', {type: 'image/svg+xml'}))
      return transfer
    }, markup)
    const preview = field.locator('svg')
    await preview.dispatchEvent('dragover', {dataTransfer})
    await preview.dispatchEvent('drop', {dataTransfer})
    await dataTransfer.dispose()
    await expect(page.getByTestId('stored-value')).toHaveJSProperty('textContent', markup)
    await expect(field.getByRole('alert')).toHaveCount(0)
    await expect(field.getByText(/32 × 16/)).toBeVisible()
  })

  test('the query size warning starts one UTF-8 byte above 100 KiB', async ({page}) => {
    await page.goto('/')
    const field = page.getByTestId('field')
    const limit = '<svg viewBox="0 0 24 12"><title>a</title></svg>'.padEnd(102400)
    const upload = async (markup: string) => {
      await field
        .locator('input[type="file"]')
        .setInputFiles({name: 'large.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(markup)})
      await expect(field.getByText(Buffer.byteLength(markup) + ' bytes, 24 × 12')).toBeVisible()
    }
    const warning = field.getByText(/each query/)
    await upload(limit)
    await expect(warning).toHaveCount(0)
    await upload(limit.replace('>a<', '>é<'))
    await expect(warning).toBeVisible()
  })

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
        expect(button.y).toBeGreaterThanOrEqual(image.y + image.height)
        expect(button.x).toBeGreaterThanOrEqual(0)
        expect(button.x + button.width).toBeLessThanOrEqual(width)
      })
    }
  }
})
