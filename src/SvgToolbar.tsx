import {useLayoutEffect, useRef, useState, type ComponentProps, type RefObject} from 'react'
import {styled} from 'styled-components'

import {Button, FileLabel, Hidden, Icon, MoreMenu, Tip, type MenuEntry} from './controls'
import {backgrounds} from './svgBackground'
import type {Room} from './SvgPicture'

export type Tool = MenuEntry & {
  key: 'edit' | 'editCode' | 'textColor' | 'trim' | 'optimize'
  /** The text in the bar, where there is less room than in the menu. */
  short?: string
  hint?: string
}

const Bar = styled.fieldset`
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding: 4px;
  border: 0;
  border-bottom: 1px solid var(--card-border-color, currentColor);

  &[data-empty] {
    flex-wrap: wrap;
    gap: 12px;
    padding: 12px;
    border: 0;
  }

  > button {
    flex: none;
  }
  input[type='file'] {
    position: absolute;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }
  input:focus-visible + label {
    outline: 2px solid var(--card-focus-ring-color, currentColor);
    outline-offset: 1px;
  }
  input:disabled + label {
    opacity: 0.45;
    cursor: default;
  }
`

const Hint = styled.span`
  color: var(--card-muted-fg-color, inherit);
`

const Divider = styled.i`
  flex: none;
  width: 1px;
  height: 17px;
  margin: 0 4px;
  background: var(--card-border-color, currentColor);

  /* It keeps its width, because the tools are counted by the room beside it. */
  &[data-off] {
    visibility: hidden;
  }
`

/* Both words lie in one cell, so the button is as wide as the longer one and nothing beside it
   moves. The word that is not shown is hidden from a screen reader too. */
const OneOf = styled.span`
  display: grid;
  justify-items: start;
  > * {
    grid-area: 1 / 1;
  }
  > [data-off] {
    visibility: hidden;
  }
`

const Swatches = styled.fieldset`
  display: flex;
  flex: none;
  gap: 2px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;

  button {
    padding: 4px;
  }
  button[aria-pressed='true'] {
    box-shadow: inset 0 0 0 2px var(--card-fg-color, #171717);
  }
  i {
    display: block;
    width: 17px;
    height: 17px;
    border-radius: 2px;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, #808080 60%, transparent);
  }
  [data-choice='Auto'] {
    background: conic-gradient(#b9bcc6 25%, #fff 0 50%, #b9bcc6 0 75%, #fff 0) 0 0 / 8.5px 8.5px;
  }
  [data-choice='Light'] {
    background: white;
  }
  [data-choice='Dark'] {
    background: #171717;
  }
`

const Row = styled.div`
  position: relative;
  display: flex;
  flex: 1;
  gap: 4px;
  min-width: 0;
  /* Six pixels, so that all five tools fit into the 600 px of a document. */
  button {
    padding: 0 6px;
  }
  /* A tool without room stays here unseen, so that its width is known when the field grows. */
  > [data-off] {
    position: absolute;
    visibility: hidden;
  }
`

/** Counts the tools that fit into the row, in order. The others go into the menu. */
function useFit() {
  const row = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(Infinity)
  useLayoutEffect(() => {
    const element = row.current
    if (!element) return undefined
    const children = Array.from(element.children).filter((child) => child instanceof HTMLElement)
    const measure = () => {
      // Zero means a field group that is not shown, where nothing has a width yet.
      if (!element.clientWidth) return
      let used = -4
      setFit(
        children.filter((child) => (used += child.offsetWidth + 4) <= element.clientWidth).length,
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    // The tools change their width when the Studio's font arrives.
    const observer = new ResizeObserver(measure)
    for (const observed of [element, ...children]) observer.observe(observed)
    return () => observer.disconnect()
  })
  return {row, fit}
}

export function SvgToolbar({
  room,
  hasValue,
  readOnly,
  play,
  background,
  tools,
  use,
  remove,
  fileInput,
  moreButton,
}: {
  room: Room
  hasValue: boolean
  readOnly: boolean
  play: {playing: boolean; toggle: () => void} | null
  background: {
    choice: (typeof backgrounds)[number]
    shared: boolean
    choose: (choice: (typeof backgrounds)[number]) => void
  }
  tools: Tool[]
  use: (tool: Tool['key']) => void
  remove: () => void
  fileInput: ComponentProps<'input'> & {id: string; ref: RefObject<HTMLInputElement | null>}
  moreButton: RefObject<HTMLButtonElement | null>
}) {
  const {row, fit} = useFit()
  const slim = room === 'slim'
  const inBar = room === 'wide' ? tools : []
  const inMenu = room === 'wide' ? tools.slice(fit) : tools
  const menu = room !== 'wide' || inMenu.length > 0
  return (
    <Bar aria-label="SVG tools" data-empty={hasValue ? undefined : ''}>
      {hasValue && (
        <>
          {play && (
            <Button
              type="button"
              aria-label={play.playing ? 'Stop animation' : 'Play animation'}
              onClick={play.toggle}
            >
              <OneOf>
                <span data-off={play.playing ? '' : undefined}>
                  <Icon name="play" />
                </span>
                <span data-off={play.playing ? undefined : ''}>
                  <Icon name="stop" />
                </span>
              </OneOf>
              {!slim && (
                <OneOf>
                  <span data-off={play.playing ? '' : undefined}>Play</span>
                  <span data-off={play.playing ? undefined : ''}>Stop</span>
                </OneOf>
              )}
            </Button>
          )}
          {play && !slim && <Divider />}
          <Swatches
            aria-label={
              background.shared ? 'Preview background, for everyone' : 'Preview background'
            }
          >
            {backgrounds.map((choice) => (
              <Tip
                key={choice}
                text={`${choice} background${background.shared ? ', for everyone' : ''}`}
              >
                <Button
                  type="button"
                  aria-label={choice}
                  aria-pressed={background.choice === choice}
                  onClick={() => background.choose(choice)}
                >
                  <i data-choice={choice} />
                </Button>
              </Tip>
            ))}
          </Swatches>
          {inBar.length > 0 && <Divider data-off={fit > 0 ? undefined : ''} />}
          <Row ref={row}>
            {inBar.map((tool, index) => (
              <div key={tool.key} data-off={index < fit ? undefined : ''}>
                <Tip text={tool.reason ?? tool.hint}>
                  <Button
                    type="button"
                    data-tool={tool.key}
                    aria-label={tool.reason ? `${tool.label}. ${tool.reason}` : tool.label}
                    aria-disabled={tool.reason ? true : undefined}
                    onClick={() => {
                      if (!tool.reason) use(tool.key)
                    }}
                  >
                    {tool.short ?? tool.label}
                  </Button>
                </Tip>
              </div>
            ))}
          </Row>
        </>
      )}
      {/* One element with and without a file, so an upload does not take the focus away. */}
      <Tip text={hasValue && !readOnly ? 'Or drop a file here, or paste its code' : undefined}>
        <input
          accept=".svg"
          aria-describedby={readOnly ? undefined : fileInput.id + '-hint'}
          disabled={readOnly}
          name="inline-svg"
          // In half of a side panel the menu holds this control.
          tabIndex={hasValue && slim ? -1 : undefined}
          type="file"
          {...fileInput}
        />
        {/* The Studio labels the input with the title of the field. A label adds to that name,
            where an aria-label would replace it. */}
        {!hasValue ? (
          <FileLabel data-look="outline" htmlFor={fileInput.id}>
            Upload<Hidden> SVG</Hidden>
          </FileLabel>
        ) : readOnly || slim ? (
          <Hidden as="label" htmlFor={fileInput.id}>
            {readOnly ? 'SVG file' : 'Replace SVG'}
          </Hidden>
        ) : (
          <FileLabel htmlFor={fileInput.id}>
            Replace<Hidden> SVG</Hidden>
          </FileLabel>
        )}
      </Tip>
      {!hasValue && !readOnly && <Hint>or drop an SVG file here, or paste its code</Hint>}
      {hasValue &&
        !readOnly &&
        (menu ? (
          <MoreMenu
            buttonRef={moreButton}
            entries={[
              ...(slim ? [{key: 'replace', label: 'Replace'}] : []),
              ...inMenu,
              {key: 'remove', label: 'Remove', critical: true},
            ]}
            select={(key) => {
              const tool = inMenu.find((entry) => entry.key === key)
              if (tool) use(tool.key)
              else if (key === 'remove') remove()
              else fileInput.ref.current?.click()
            }}
          />
        ) : (
          <Tip text="Remove">
            <Button type="button" aria-label="Remove SVG" onClick={remove}>
              <Icon name="remove" />
            </Button>
          </Tip>
        ))}
      {!readOnly && (
        <Hidden id={fileInput.id + '-hint'}>
          You can also drop an SVG file here or paste SVG code.
        </Hidden>
      )}
    </Bar>
  )
}
