import {afterEach, expect, it, vi} from 'vitest'

import {sameAppearance} from './sameAppearance'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('declines the copy if image decoding stalls', async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'Image',
    class {
      decode() {
        return new Promise<void>(() => {})
      }
    },
  )
  const comparison = sameAppearance('<svg/>', '<svg/>')
  await vi.advanceTimersByTimeAsync(3000)
  expect(await comparison).toBe(false)
})

it('declines the copy if image decoding fails and cancels the timeout', async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'Image',
    class {
      decode() {
        return Promise.reject(new Error('Cannot decode'))
      }
    },
  )
  expect(await sameAppearance('<svg/>', '<svg/>')).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})
