import {expect, test} from '@playwright/test'

test('compares isolated image pixels and preserves motion even from a transparent first frame', async ({
  page,
}) => {
  await page.goto('/')
  const comparisons = await page.evaluate(
    async (moduleUrl) => {
      const {sameAppearance} = await import(moduleUrl)
      const drawing = '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/></svg>'
      const animation =
        '<animate attributeName="opacity" values="0;1" dur="1s" repeatCount="indefinite"/>'
      const moving = drawing.replace('/></svg>', '>' + animation + '</rect></svg>')
      const styled = drawing.replace(
        '<rect',
        '<style>rect{animation:pulse 1s infinite}@keyframes pulse{from{opacity:0}to{opacity:1}}</style><rect',
      )
      const active = drawing.replace('<svg ', '<svg onload="document.title=123" ')
      return {
        equivalent: await sameAppearance(drawing, drawing.replace('red', '#f00')),
        recolored: await sameAppearance(drawing, drawing.replace('red', 'blue')),
        missing: await sameAppearance(drawing, drawing.replace('10" height', '9" height')),
        malformed: await sameAppearance(drawing, '<svg>'),
        isolated: (await sameAppearance(active, drawing)) && document.title !== '123',
        moving: await sameAppearance('<!-- export -->' + moving, moving),
        changedUnderFade: await sameAppearance(moving, moving.replace('red', 'blue')),
        styled: await sameAppearance('<!-- export -->' + styled, styled),
        removedStyle: await sameAppearance(styled, drawing),
        stopped: await sameAppearance(moving, drawing),
        slower: await sameAppearance(moving, moving.replace('1s', '2s')),
      }
    },
    '/@fs/' + process.cwd() + '/src/sameAppearance.ts',
  )
  expect(comparisons).toEqual({
    equivalent: true,
    recolored: false,
    missing: false,
    malformed: false,
    isolated: true,
    moving: true,
    changedUnderFade: false,
    styled: true,
    removedStyle: false,
    stopped: false,
    slower: false,
  })
})
