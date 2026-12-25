import {useCallback} from 'react'
import {defineField, defineType} from 'sanity'

import {sanitizeSvg} from './svg'

function SharedSvgThumbnail({artwork}: {artwork?: string}) {
  const renderThumbnail = useCallback(
    (host: HTMLDivElement | null) => {
      if (!host || !artwork) return
      // Different uploads can reuse the same gradient and accessible label IDs.
      const root = host.shadowRoot ?? host.attachShadow({mode: 'open'})
      root.innerHTML = `<style>svg { width: 100%; height: 100%; display: block; }</style>${sanitizeSvg(artwork)}`
    },
    [artwork],
  )

  if (!artwork) return null
  return <div ref={renderThumbnail} style={{width: '100%', height: '100%'}} />
}

export const svgAsset = defineType({
  name: 'svgAsset',
  title: 'SVG asset',
  type: 'document',
  fields: [
    defineField({name: 'title', type: 'string', validation: (rule) => rule.required()}),
    defineField({name: 'artwork', type: 'inlineSvg', validation: (rule) => rule.required()}),
  ],
  preview: {
    select: {title: 'title', artwork: 'artwork'},
    prepare({title, artwork}) {
      return {
        title,
        media: <SharedSvgThumbnail artwork={artwork} />,
      }
    },
  },
})

export const svgReference = defineType({
  name: 'svgReference',
  title: 'Shared SVG',
  type: 'reference',
  to: [{type: 'svgAsset'}],
})
