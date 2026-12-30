import type {ReactNode, RefObject} from 'react'
import {css, styled} from 'styled-components'

import {useOwnIds} from './ownIds'
import {backdrop} from './svgVisibility'

/** How much room the field has: a document, a narrow pane, or half of a side panel. */
export type Room = 'wide' | 'narrow' | 'slim'

/** The ground that makes a faint drawing visible, or the one the editor chose. */
export const grounds = css`
  &[data-contrast='light'] {
    background-color: ${backdrop.light};
    color: #171717;
  }
  &[data-contrast='dark'] {
    background-color: ${backdrop.dark};
    color: white;
  }
  &[data-contrast='neutral'] {
    background-color: ${backdrop.neutral};
    color: white;
  }
  &[data-background='Light'] {
    background: white;
    color: #171717;
  }
  &[data-background='Dark'] {
    background: #171717;
    color: white;
  }
`

export type Surface = {[attribute: `data-${string}`]: string | undefined}

const Ground = styled.div`
  /* Derived from the surrounding Studio card, so the checkerboard follows light and dark mode
     without reading the theme in JavaScript. */
  --svg-bg-color: color-mix(in srgb, var(--card-fg-color, #171717) 7%, transparent);

  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 260px;
  overflow: hidden;
  contain: paint;
  background-image:
    linear-gradient(45deg, var(--svg-bg-color) 25%, transparent 25%),
    linear-gradient(-45deg, var(--svg-bg-color) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, var(--svg-bg-color) 75%),
    linear-gradient(-45deg, transparent 75%, var(--svg-bg-color) 75%);
  background-size: 20px 20px;
  background-position:
    0 0,
    0 10px,
    10px -10px,
    -10px 0;

  &[data-room='narrow'] {
    height: 200px;
  }
  &[data-room='slim'] {
    height: 220px;
  }
  ${grounds}
`

const Drawing = styled.div`
  flex: 1;
  min-height: 0;
  margin: 20px;

  /* The column of sizes stands on the right. In a wide field the drawing stays in the middle. */
  &[data-sizes='wide'] {
    margin: 20px 84px;
  }
  &[data-sizes='narrow'] {
    margin: 20px 84px 20px 12px;
  }
  &[data-sizes='slim'] {
    margin: 12px 12px 0;
  }

  > img,
  > svg {
    display: block;
    width: 100%;
    height: 100%;
  }
`

const Sizes = styled.fieldset`
  position: absolute;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column-reverse;
  align-items: flex-end;
  gap: 12px;
  min-width: 0;
  margin: 0;
  padding: 12px;
  border: 0;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;

  span {
    display: flex;
    flex-direction: row-reverse;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  /* The box is the size itself, so empty space inside a file reads as its own. */
  img {
    display: block;
    object-fit: contain;
    outline: 1px solid color-mix(in srgb, currentColor 28%, transparent);
  }

  &[data-room='slim'] {
    position: static;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    span {
      flex-direction: row;
    }
  }
`

export function SvgPicture({
  room,
  surface,
  host,
  markup,
  children,
  sample,
  onSampleError,
}: {
  room: Room
  surface: Surface
  host: RefObject<HTMLDivElement | null>
  /** Sanitized markup to set inline when there is no image to show as children. */
  markup: string
  children?: ReactNode
  sample: string | null | undefined
  onSampleError: () => void
}) {
  const sizes = sample ? room : undefined
  const drawing = useOwnIds(children ? '' : markup)
  return (
    <Ground ref={host} {...surface} data-room={room}>
      {children ? (
        <Drawing data-sizes={sizes}>{children}</Drawing>
      ) : (
        <Drawing data-sizes={sizes} dangerouslySetInnerHTML={{__html: drawing}} />
      )}
      {sample && (
        <Sizes aria-label="Actual sizes" data-room={room}>
          {[16, 24, 32].map((size) => (
            <span key={size}>
              <img
                alt=""
                data-svg-size={size}
                width={size}
                height={size}
                style={{width: size, height: size}}
                src={sample}
                onError={onSampleError}
              />
              {room === 'slim' ? size : `${size} px`}
            </span>
          ))}
        </Sizes>
      )}
    </Ground>
  )
}
