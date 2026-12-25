import {type CSSProperties, useId} from 'react'

import {previewMarkup} from './previewMarkup'

export const InlineSvgPreviewComponent = ({
  value,
  className,
  style,
}: {
  value?: string
  className?: string
  style?: CSSProperties
}) => {
  const instance = useId().replace(
    /[^a-zA-Z0-9_-]/g,
    (character) => '_' + character.charCodeAt(0) + '_',
  )
  if (!value) {
    return null
  }

  return (
    <>
      <style href="inline-svg-preview" precedence="default">
        {'[data-inline-svg-preview] svg { width: 100%; height: 100%; }'}
      </style>
      <div
        data-inline-svg-preview={instance}
        dangerouslySetInnerHTML={{__html: previewMarkup(value, instance)}}
        className={className}
        style={style}
      />
    </>
  )
}
