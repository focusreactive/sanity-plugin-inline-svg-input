import {definePlugin} from 'sanity'

import {InlineSvgPreviewComponent} from './InlineSvgPreviewComponent'
import {InlineSvgPreviewItem} from './InlineSvgPreviewItem'
import {inlineSvgType} from './inlineSvgType'
import {svgAsset, svgReference} from './sharedSvgTypes'

export interface InlineSvgInputConfig {
  sharedSvg?: boolean
}

/**
 * Usage in `sanity.config.ts` (or .js)
 *
 * ```ts
 * import {defineConfig} from 'sanity'
 * import {inlineSvgInput} from '@focus-reactive/sanity-plugin-inline-svg-input'
 *
 * export default defineConfig({
 *   // ...
 *   plugins: [inlineSvgInput()],
 * })
 * ```
 */
export const inlineSvgInput = definePlugin<InlineSvgInputConfig | void>((config) => {
  return {
    name: 'sanity-plugin-inline-svg-input',
    schema: {
      types: config?.sharedSvg ? [inlineSvgType, svgAsset, svgReference] : [inlineSvgType],
    },
  }
})

export {InlineSvgPreviewComponent, InlineSvgPreviewItem}
