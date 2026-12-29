import {useLayoutEffect} from 'react'
import {defineField, defineType} from 'sanity'

import {backdrop, useSvgVisibility, prepareThumbnail} from './svgVisibility'

function renderThumbnail(element: HTMLDivElement, markup: string, image?: string | null) {
  const root = element.shadowRoot ?? element.attachShadow({mode: 'open'})
  root.innerHTML = `<style>svg,img { width: 100%; height: 100%; display: block; }</style>${markup}`
  if (image) {
    const picture = new Image()
    picture.src = image
    picture.alt = ''
    root.append(picture)
  }
  prepareThumbnail(root)
}

function SharedSvgThumbnail({artwork}: {artwork?: string}) {
  const {host, attributes, markup, contrast, image} = useSvgVisibility(artwork, true)
  useLayoutEffect(() => {
    const element = host.current
    if (!element || !artwork) return
    renderThumbnail(element, markup, image)
  }, [host, artwork, markup, image])
  if (!artwork) return null
  return (
    <div
      data-svg-thumbnail=""
      ref={host}
      {...attributes}
      style={{
        backgroundColor: contrast ? backdrop[contrast] : undefined,
        boxSizing: 'border-box',
        padding: 2,
        overflow: 'hidden',
        width: '100%',
        height: '100%',
      }}
    />
  )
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
        // Without a drawing Studio shows its own document icon, so the box never looks broken.
        subtitle: artwork ? undefined : 'No SVG yet',
        media: artwork ? <SharedSvgThumbnail artwork={artwork} /> : undefined,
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
