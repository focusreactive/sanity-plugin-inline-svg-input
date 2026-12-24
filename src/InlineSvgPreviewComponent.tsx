import type {CSSProperties} from 'react'

import {sanitizeSvg} from './svg'

export const InlineSvgPreviewComponent = ({
  value,
  className,
  style,
}: {
  value?: string
  className?: string
  style?: CSSProperties
}) => {
  if (!value) {
    return null
  }

  return (
    <>
      <style href="inline-svg-preview" precedence="default">
        {'[data-inline-svg-preview] svg { width: 100%; height: 100%; }'}
      </style>
      <div
        data-inline-svg-preview=""
        dangerouslySetInnerHTML={{__html: sanitizeSvg(value)}}
        className={className}
        style={style}
      />
    </>
  )
}
