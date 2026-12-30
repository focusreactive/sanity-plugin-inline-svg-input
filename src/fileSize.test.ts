import {expect, it} from 'vitest'

import {formatComparison, formatSize} from './fileSize'

it.each([
  [0, '0 KB'],
  [1, '<0.1 KB'],
  [1000, '1 KB'],
  [2150, '2.2 KB'],
  [999950, '1 MB'],
  [2100000, '2.1 MB'],
])('formats %i bytes', (bytes, expected) => {
  expect(formatSize(bytes)).toBe(expected)
})

it('measures savings before rounding', () => {
  expect(formatComparison(10000, 9999)).toBe('10 KB instead of 10 KB, <0.1% smaller (<0.1 KB less)')
  expect(formatComparison(2000000, 1500000)).toBe(
    '1.5 MB instead of 2 MB, 25% smaller (500 KB less)',
  )
})
