import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

import {expect, test, type Page} from '@playwright/test'

const original = readFileSync('test/fixtures/logo.svg', 'utf8')
const updated = original.replace('#f03e2f', '#00bb88').replace('Test logo', 'Updated logo')
const shotsDirectory = process.env.SHOTS_DIR ?? 'e2e/screenshots'

async function request(endpoint: string, body: object) {
  const project = process.env.SANITY_E2E_PROJECT_ID
  if (!project || process.env.SANITY_E2E_DATASET !== 'e2e')
    throw new Error('Requires test dataset e2e')
  const url = new URL(`https://${project}.api.sanity.io/v2025-02-19/data/${endpoint}/e2e`)
  // The published perspective hides the draft saved by the reference picker.
  if (endpoint === 'query') url.searchParams.set('perspective', 'raw')
  return fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.SANITY_E2E_SESSION_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

async function mutate(...mutations: object[]) {
  const response = await request('mutate', {mutations})
  expect(response.status).toBe(200)
}

async function queryDocuments(query: string, ids: string[]) {
  const response = await request('query', {query, params: {ids}})
  expect(response.status).toBe(200)
  return (await response.json()).result
}

function thumbnail(page: Page, title: string) {
  return page.locator('svg').filter({has: page.locator('title', {hasText: title})})
}

for (const width of [1440, 420]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`@screenshot shared logo ${colorScheme} ${width}`, async ({page, context}) => {
      test.setTimeout(180_000)
      const asset = randomUUID()
      const pages = [randomUUID(), randomUUID()]
      const legacy = randomUUID()
      const draft = `drafts.${pages[0]}`
      const ids = [draft, ...pages, legacy, asset]
      const title = `Brand mark ${asset.slice(0, 8)}`
      const projection = '*[_id in $ids] | order(title){_rev, "logo": header->artwork}'
      const capture = async (view: string) => {
        await page.screenshot({
          path: join(shotsDirectory, `${view}-${colorScheme}-${width}.png`),
          animations: 'disabled',
        })
      }
      const second = await context.newPage()
      await mutate(
        {create: {_id: asset, _type: 'svgAsset', title, artwork: original}},
        ...pages.map((id, index) => ({
          create: {
            _id: id,
            _type: 'libraryPage',
            title: index ? 'Home' : 'About',
            header: {_type: 'svgReference', _ref: asset},
          },
        })),
        {create: {_id: legacy, _type: 'inlineSvgTest', title: 'Inline example', logo: original}},
      )
      try {
        const before = await queryDocuments(projection, pages)
        expect(before).toEqual(pages.map(() => ({_rev: expect.any(String), logo: original})))
        const tabs = [page, second]
        await Promise.all(
          tabs.map(async (tab, index) => {
            await tab.emulateMedia({colorScheme})
            await tab.setViewportSize({width, height: 1000})
            await tab.goto(`/intent/edit/id=${pages[index]};type=libraryPage/`)
            await expect(thumbnail(tab, 'Test logo')).toBeVisible({timeout: 60_000})
          }),
        )
        await mutate({patch: {id: asset, set: {artwork: updated}}})
        await expect
          .poll(() => queryDocuments(projection, pages))
          .toEqual(before.map((entry: {_rev: string}) => ({_rev: entry._rev, logo: updated})))
        await Promise.all(
          tabs.map((tab) => expect(thumbnail(tab, 'Updated logo')).toBeVisible({timeout: 30_000})),
        )
        await capture('field')

        const refused = await request('mutate', {mutations: [{delete: {id: asset}}]})
        expect(refused.status).toBe(409)
        expect((await refused.json()).error.description).toMatch(/referenc/i)

        await page.getByRole('combobox').last().click()
        await page.keyboard.type(title)
        const option = page.getByRole('option').filter({hasText: title})
        await expect(option.locator(thumbnail(page, 'Updated logo'))).toBeVisible()
        await capture('picker')
        await option.click()
        await expect(option).toBeHidden()
        await expect(thumbnail(page, 'Updated logo')).toHaveCount(2)
        await expect(thumbnail(page, 'Updated logo').last()).toBeVisible()
        await expect
          .poll(() => queryDocuments('*[_id in $ids].footer', [draft]), {timeout: 30_000})
          .toEqual([{_type: 'svgReference', _ref: asset}])
        await page.goto('/structure/svgAsset')
        await expect(
          page.locator(`a[href*="${asset}"]`).filter({has: thumbnail(page, 'Updated logo')}),
        ).toBeVisible({timeout: 30_000})
        await capture('list')
        await page.goto(`/intent/edit/id=${legacy};type=inlineSvgTest/`)
        await expect(thumbnail(page, 'Test logo')).toBeVisible({timeout: 30_000})
        expect(await queryDocuments('*[_id in $ids].logo', [legacy])).toEqual([original])
      } finally {
        await mutate(...ids.map((id) => ({delete: {id}})))
        expect(await queryDocuments('*[_id in $ids]._id', ids)).toEqual([])
      }
    })
  }
}
