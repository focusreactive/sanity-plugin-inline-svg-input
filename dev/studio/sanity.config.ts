import {defineConfig, defineField, defineType, type ConditionalPropertyCallback} from 'sanity'
import {structureTool} from 'sanity/structure'

import {inlineSvgInput} from '../../src'
import {iconMedia} from './iconMedia'

const everyOption = {
  edit: true,
  editCode: true,
  optimize: true,
  currentColor: true,
  playback: true,
}

const libraryPage = defineType({
  name: 'libraryPage',
  title: 'Page',
  type: 'document',
  fields: [
    defineField({name: 'title', type: 'string'}),
    defineField({name: 'header', title: 'Header logo', type: 'svgReference'}),
    defineField({name: 'footer', title: 'Footer logo', type: 'svgReference'}),
  ],
})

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

const iconExample = defineType({
  name: 'iconExample',
  title: 'Icon',
  type: 'document',
  fields: [
    defineField({name: 'title', type: 'string'}),
    defineField({
      name: 'icon',
      type: 'inlineSvg',
      options: {optimize: true, currentColor: true},
    }),
  ],
})

const editableIcon = defineType({
  name: 'editableIcon',
  title: 'Editable icon',
  preview: {
    select: {title: 'name', icon: 'icon'},
    prepare({title, icon}) {
      return {
        title,
        subtitle: icon ? undefined : 'No SVG yet',
        media: icon ? iconMedia(icon) : undefined,
      }
    },
  },
  type: 'document',
  fields: [
    defineField({name: 'name', type: 'string'}),
    defineField({
      name: 'icon',
      type: 'inlineSvg',
      options: everyOption,
    }),
  ],
})

const isLocked: ConditionalPropertyCallback = ({document}) => document?.locked === true

// The field at each width the Studio gives it: a document, and half of one. In a side panel or a
// small window the two columns are the narrowest a field gets.
const fieldWidths = defineType({
  name: 'fieldWidths',
  title: 'Field widths',
  type: 'document',
  fieldsets: [{name: 'columns', title: 'Two columns', options: {columns: 2}}],
  fields: [
    defineField({name: 'title', type: 'string'}),
    defineField({name: 'locked', title: 'Read-only fields', type: 'boolean'}),
    defineField({
      name: 'wide',
      title: 'Whole width',
      type: 'inlineSvg',
      options: everyOption,
      readOnly: isLocked,
    }),
    defineField({
      name: 'half',
      title: 'Every option',
      type: 'inlineSvg',
      fieldset: 'columns',
      options: everyOption,
      readOnly: isLocked,
    }),
    defineField({
      name: 'plain',
      title: 'No options',
      type: 'inlineSvg',
      fieldset: 'columns',
      readOnly: isLocked,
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
  plugins: [structureTool(), inlineSvgInput({sharedSvg: true})],
  schema: {types: [inlineSvgTest, libraryPage, iconExample, editableIcon, fieldWidths]},
})
