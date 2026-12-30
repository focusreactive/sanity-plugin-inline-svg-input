import {randomUUID} from 'node:crypto'
import {join} from 'node:path'

import {expect, test, type Locator} from '@playwright/test'

import {fixture} from '../test/fixture'

const shotsDirectory = process.env.SHOTS_DIR ?? 'e2e/screenshots'

async function mutate(...mutations: object[]) {
  const project = process.env.SANITY_E2E_PROJECT_ID
  if (!project || process.env.SANITY_E2E_DATASET !== 'e2e')
    throw new Error('Requires test dataset e2e')
  const response = await fetch(
    `https://${project}.api.sanity.io/v2025-02-19/data/mutate/e2e?visibility=sync`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.SANITY_E2E_SESSION_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({mutations}),
    },
  )
  expect(response.status).toBe(200)
}

/** The color of the badge near its upper left edge, where its gradient starts. */
async function badge(field: Locator) {
  const picture = await field.locator('[data-background] svg').screenshot()
  return field.page().evaluate(async (png) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + png
    await image.decode()
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Cannot read the picture')
    canvas.width = image.width
    canvas.height = image.height
    context.drawImage(image, 0, 0)
    const size = Math.min(image.width, image.height)
    const [red, green, blue] = context.getImageData(
      image.width / 2 - size * 0.24,
      image.height / 2 - size * 0.24,
      1,
      1,
    ).data
    return red > green && red > blue ? 'red' : green > red && green > blue ? 'green' : 'other'
  }, picture.toString('base64'))
}

test('@screenshot a new color shows in the second field that holds the same logo', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const id = `ids-${randomUUID()}`
  const logo = fixture('logo.svg')
  await mutate({create: {_id: id, _type: 'fieldWidths', title: 'Logos', wide: logo, half: logo}})
  try {
    await page.setViewportSize({width: 1440, height: 1200})
    await page.goto(`/intent/edit/id=${id};type=fieldWidths/`)
    const field = (path: string) => page.locator(`[data-testid="field-${path}"]`)
    const half = field('half')
    await expect(half.locator('input[type=file]')).toBeEnabled({timeout: 60_000})
    await expect(half.locator('[data-background]')).toHaveAttribute('data-svg-measured', 'true')
    expect(await badge(half)).toBe('red')
    await half.getByRole('button', {name: 'More'}).click()
    await half.getByRole('menuitem', {name: 'Edit title and colors', exact: true}).click()
    await half.getByLabel('Color 1', {exact: true}).fill('#00bb44')
    await half.getByRole('button', {name: 'Apply', exact: true}).click()
    await expect(half.getByText('Changes applied.')).toBeVisible()
    await expect.poll(() => badge(half)).toBe('green')
    expect(await badge(field('wide'))).toBe('red')
    await page.screenshot({path: join(shotsDirectory, 'studio-ids.png')})
    await half.getByRole('button', {name: 'Restore original'}).click()
    await expect.poll(() => badge(half)).toBe('red')
  } finally {
    await mutate({delete: {query: `*[_id in ["${id}", "drafts.${id}"]]`}})
  }
})
