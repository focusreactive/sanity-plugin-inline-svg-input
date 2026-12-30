import {cleanup, render} from '@testing-library/react'
import type {StringInputProps} from 'sanity'
import {afterEach, expect, it} from 'vitest'

import {fixture} from '../test/fixture'
import {sharedIds} from '../test/sharedIds'
import {InlineSvgInput} from './InlineSvgInput'
import {InlineSvgPreviewItem} from './InlineSvgPreviewItem'
import {withOwnIds} from './ownIds'

afterEach(cleanup)

const input = {id: 'logo', schemaType: {}, onChange: () => {}}
const places = {
  field: (value: string) => (
    <InlineSvgInput {...({...input, value} as unknown as StringInputProps)} />
  ),
  list: (value: string) => <InlineSvgPreviewItem icon={value} title="Logo" />,
}

/** Every name a drawing calls, from url(#name), an href or an aria attribute. */
function calls(drawing: Element) {
  return [drawing, ...drawing.querySelectorAll('*')].flatMap((element) =>
    Array.from(element.attributes).flatMap(({name, value}) => {
      if (name === 'aria-labelledby') return value.split(/\s+/)
      if (name.endsWith('href')) return value.startsWith('#') ? [value.slice(1)] : []
      return Array.from(value.matchAll(/url\(\s*['"]?#([^'")]+)/g), ([, target]) => target)
    }),
  )
}

const drawings = Object.entries(sharedIds).filter(([kind]) => kind !== 'symbol')
it.each(
  Object.entries(places).flatMap(([place, show]) =>
    drawings.map(([kind, pair]) => ({place, kind, show, pair})),
  ),
)('keeps the $kind of two drawings apart in a $place', ({show, pair}) => {
  const {container} = render(
    <>
      {show(pair[0])}
      {show(pair[1])}
    </>,
  )
  const shown = Array.from(container.querySelectorAll('svg[viewBox^="0 0 100"]'))
  expect(shown).toHaveLength(2)
  for (const drawing of shown) {
    const names = calls(drawing)
    expect(names.length).toBeGreaterThan(0)
    // A browser takes the first element of that name on the page, whoever it belongs to.
    for (const name of names) expect(drawing.contains(document.getElementById(name))).toBe(true)
  }
})

it('never lets a drawing take a name from the page around it', () => {
  const {container} = render(places.field(fixture('logo.svg').replaceAll('logo-gradient', 'logo')))
  expect(container.querySelector('#logo')?.tagName).toBe('INPUT')
  expect(container.querySelectorAll('#logo')).toHaveLength(1)
})

it.each([
  ['fill="url(#a)"', 'fill="url(#x-0)"'],
  [`fill="url( '#a' ) red"`, 'fill="url(#x-0) red"'],
  ['fill=\'url("#a")\'', 'fill="url(#x-0)"'],
  ['style="mask: url(#a); filter: url(#my.b)"', 'style="mask: url(#x-0); filter: url(#x-1)"'],
  ['style="filter: url(#my\\.b) url(#a)"', 'style="filter: url(#x-1) url(#x-0)"'],
  ['mask="url(#%61)"', 'mask="url(#x-0)"'],
  ['aria-labelledby="a  my.b other"', 'aria-labelledby="x-0  x-1 other"'],
  // Neither a color nor a name the file does not have.
  ['fill="#a11" stroke="#a"', 'fill="#a11" stroke="#a"'],
  ['fill="url(#missing)" mask="url(#%)"', 'fill="url(#missing)" mask="url(#%)"'],
])('follows the call %s', (call, expected) => {
  const named = '<linearGradient id="a"></linearGradient><mask id="my.b"></mask>'
  expect(withOwnIds(`<svg>${named}<path ${call}></path></svg>`, 'x')).toBe(
    `<svg><linearGradient id="x-0"></linearGradient><mask id="x-1"></mask><path ${expected}></path></svg>`,
  )
})

it('leaves a drawing without ids alone and never lets a script back in', () => {
  const plain = '<svg><path d="M0 0h1"/></svg>'
  expect(withOwnIds(plain, 'x')).toBe(plain)
  expect(withOwnIds(fixture('unsafe/hostile.svg').replace('<svg', '<svg id="a"'), 'x')).not.toMatch(
    /<script|onload|onclick|javascript:|foreignObject/i,
  )
})
