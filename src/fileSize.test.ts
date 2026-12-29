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
  expect(formatComparison(10000, 9999)).toBe(
    'Original 10 KB, optimized 10 KB (saved <0.1 KB, <0.1%)',
  )
  expect(formatComparison(2000000, 1500000)).toBe(
    'Original 2 MB, optimized 1.5 MB (saved 500 KB, 25%)',
  )
})
