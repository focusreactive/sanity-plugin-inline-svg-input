import {readdirSync, statSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'

import {expect, it} from 'vitest'

import {fixture} from '../test/fixture'
import {formatSize} from './fileSize'
import {inspectSvg} from './svg'

it('catalogues each SVG once and previews only safe files', () => {
  const gallery = new DOMParser().parseFromString(fixture('index.html'), 'text/html')
  const files = readdirSync('test/fixtures', {recursive: true, encoding: 'utf8'})
    .filter((name) => name.endsWith('.svg'))
    .map((name) => name.replaceAll('\\', '/'))
  const rows = Array.from(gallery.querySelectorAll('article'))
  expect(rows).toHaveLength(files.length)
  expect(new Set(rows.map((row) => row.querySelector('a,b')?.textContent))).toEqual(new Set(files))
  for (const row of rows) {
    const name = row.querySelector('a,b')!.textContent
    const bytes = statSync(join('test/fixtures', name)).size
    expect(inspectSvg(fixture(name))?.bytes, name).toBe(bytes)
    expect(row.querySelector('small')?.textContent).toBe(formatSize(bytes))
    expect(row.querySelector('footer')?.textContent).toMatch(/Source:\s+\S.+Licence:\s+\S/s)
    if (name.startsWith('unsafe/')) {
      expect(row.closest('#unsafe')).toBeTruthy()
      expect(row.querySelector('img,a,button,[data-svg]')).toBeNull()
    } else {
      expect(row.closest('#unsafe')).toBeNull()
      const button = row.querySelector('button')
      expect(button?.textContent.trim()).toBe('Copy SVG')
      const compressed = Buffer.from(button!.dataset.svg!, 'base64')
      expect(gunzipSync(compressed).toString('utf8') === fixture(name), name).toBe(true)
      expect(row.querySelector('a[download]')?.getAttribute('href')).toBe(name)
      expect(Array.from(row.querySelectorAll('img'), (image) => image.getAttribute('src'))).toEqual(
        [name, name],
      )
    }
  }
})
