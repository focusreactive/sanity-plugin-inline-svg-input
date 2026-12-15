import {mkdirSync} from 'node:fs'
import {join} from 'node:path'

import {expect, test} from '@playwright/test'

// Screenshots for a person to judge the UI. They are not compared against a baseline.
const shotsDirectory = process.env.SHOTS_DIR ?? join(process.cwd(), 'e2e/screenshots')
mkdirSync(shotsDirectory, {recursive: true})

const widths = [1440, 420] as const
const schemes = ['light', 'dark'] as const
const states = [
  {name: 'empty', query: ''},
  {name: 'logo', query: 'value=logo'},
] as const

for (const width of widths) {
  for (const scheme of schemes) {
    for (const state of states) {
      test(`@screenshot ${state.name} ${scheme} ${width}`, async ({page}) => {
        await page.setViewportSize({width, height: 1000})
        await page.goto(`/?scheme=${scheme}&${state.query}`)
        await expect(page.getByTestId('field')).toBeVisible()
        await page.screenshot({
          path: join(shotsDirectory, `harness-${state.name}-${scheme}-${width}.png`),
          fullPage: true,
        })
      })
    }
  }
}
