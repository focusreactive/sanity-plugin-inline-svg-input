import {useLayoutEffect} from 'react'
import type {PreviewProps} from 'sanity'
import {styled} from 'styled-components'

import {InlineSvgPreviewComponent} from './InlineSvgPreviewComponent'
import {useOwnIds} from './ownIds'
import {backdrop, useSvgVisibility, prepareThumbnail} from './svgVisibility'

const Container = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;

  * {
    box-sizing: border-box;
  }
`

const IconSlot = styled.div`
  width: 35px;
  height: 35px;
  flex-shrink: 0;
`

const Icon = styled.div`
  padding: 2px;
  overflow: hidden;
  box-sizing: border-box;
  width: 100%;
  height: 100%;

  /* Studio gives SVGs inside list media the dimensions of a toolbar icon. */
  & > img,
  & > [data-inline-svg-preview] > svg {
    display: block;
    width: 100% !important;
    height: 100% !important;
    max-width: none;
    max-height: none;
  }
`

const Title = styled.span<{$empty?: boolean}>`
  display: block;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  overflow: clip;
  font-size: 1rem;
  line-height: calc(21 / 16);
  color: ${({$empty}) => ($empty ? '#6e7683' : 'inherit')};
`

const Subtitle = styled.span`
  display: block;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  overflow: clip;
  font-size: 0.8125rem;
  line-height: calc(17 / 13);
  color: #6e7683;
`

const TextContainer = styled.div`
  overflow: hidden;
`

export function SvgThumbnail({icon}: {icon: string}) {
  const thumbnail = useSvgVisibility(icon || undefined, true)
  const drawing = useOwnIds(thumbnail.image ? '' : thumbnail.markup)
  useLayoutEffect(() => {
    prepareThumbnail(thumbnail.host.current)
  })
  return (
    <Icon
      ref={thumbnail.host}
      {...thumbnail.attributes}
      data-svg-thumbnail=""
      style={{backgroundColor: thumbnail.contrast ? backdrop[thumbnail.contrast] : undefined}}
    >
      {thumbnail.image ? (
        <img alt="" src={thumbnail.image} style={{width: '100%', height: '100%'}} />
      ) : (
        <InlineSvgPreviewComponent style={{width: '100%', height: '100%'}} value={drawing} />
      )}
    </Icon>
  )
}

export const InlineSvgPreviewItem = ({
  icon,
  title,
  subtitle,
}: {
  icon?: string | null
} & Pick<PreviewProps, 'title' | 'subtitle'>) => {
  if ((title && typeof title !== 'string') || (subtitle && typeof subtitle !== 'string')) {
    return (
      <Container>
        `InlineSvgPreviewItem` supports only string values for `title` and `subtitle` props.
      </Container>
    )
  }

  return (
    <Container>
      <IconSlot>{icon && <SvgThumbnail icon={icon} />}</IconSlot>

      <TextContainer>
        {title ? <Title>{title}</Title> : <Title $empty>Untitled</Title>}
        {subtitle && <Subtitle>{subtitle}</Subtitle>}
      </TextContainer>
    </Container>
  )
}
