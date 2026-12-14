import {defineConfig, defineField, defineType} from 'sanity'
import {structureTool} from 'sanity/structure'

import {inlineSvgInput} from '../../src'

const inlineSvgTest = defineType({
  name: 'inlineSvgTest',
  title: 'Inline SVG test',
  type: 'document',
  fields: [
    defineField({name: 'title', title: 'Title', type: 'string'}),
    defineField({name: 'logo', title: 'Logo', type: 'inlineSvg'}),
    defineField({
      name: 'icons',
      title: 'Icons',
      type: 'array',
      of: [{type: 'inlineSvg'}],
    }),
  ],
})

export default defineConfig({
  name: 'inline-svg-dev',
  title: 'Inline SVG dev Studio',
  // The Studio bundle only sees SANITY_STUDIO_* variables; playwright.config.ts maps the
  // SANITY_E2E_* ones onto these when it starts this Studio.
  projectId: process.env.SANITY_STUDIO_PROJECT_ID ?? 'e2e-unset',
  dataset: process.env.SANITY_STUDIO_DATASET ?? 'e2e',
  plugins: [structureTool(), inlineSvgInput()],
  schema: {types: [inlineSvgTest]},
})
