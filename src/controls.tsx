import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import {css, keyframes, styled} from 'styled-components'

// Small controls in the look of the Studio. Sanity UI would ship to every frontend that imports the
// preview component, and its major version would have to match the Studio's.

const button = css`
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 25px;
  min-height: 25px;
  margin: 0;
  padding: 0 8px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }
  &:focus-visible {
    outline: 2px solid var(--card-focus-ring-color, currentColor);
    outline-offset: 1px;
  }
  &[data-look='outline'] {
    background: color-mix(in srgb, currentColor 4%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 16%, transparent);
  }
  &[data-look='outline']:hover {
    background: color-mix(in srgb, currentColor 10%, transparent);
  }
  &[data-look='solid'] {
    background: var(--card-fg-color, #171717);
    color: var(--card-bg-color, white);
  }
  &[data-look='solid']:hover {
    background: color-mix(in srgb, var(--card-fg-color, #171717) 85%, transparent);
  }
  &:disabled,
  &[aria-disabled='true'] {
    background: transparent;
    opacity: 0.45;
    cursor: default;
  }
  &[data-look='solid']:disabled {
    background: var(--card-fg-color, #171717);
  }
`

export const Button = styled.button`
  ${button}
`

/** The visible half of a file input, which cannot be styled itself. */
export const FileLabel = styled.label`
  ${button}
`

export const Hidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
`

const icons = {
  play: <path d="M8 5.5v14l11-7z" fill="currentColor" />,
  stop: <path d="M7 7h11v11H7z" fill="currentColor" />,
  remove: (
    <path
      d="M5 7.5h15M9.8 7.3V5h5.4v2.3M6.8 7.5l.9 12.5h9.6l.9-12.5M10.7 11v5.7M14.3 11v5.7"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    />
  ),
  more: (
    <path
      d="M5 11.2h2.6v2.6H5zM11.2 11.2h2.6v2.6h-2.6zM17.4 11.2H20v2.6h-2.6z"
      fill="currentColor"
    />
  ),
}

const Glyph = styled.svg`
  display: block;
  flex: none;
  width: 21px;
  height: 21px;
  margin: 0 -4px;
`

export function Icon({name}: {name: keyof typeof icons}) {
  return (
    <Glyph aria-hidden viewBox="0 0 25 25">
      {icons[name]}
    </Glyph>
  )
}

const Layer = styled.div`
  position: fixed;
  inset: auto;
  z-index: 1000;
  box-sizing: border-box;
  width: max-content;
  max-width: calc(100vw - 8px);
  margin: 0;
  padding: 4px 0;
  border: 0;
  overflow: visible;
  background: none;
  color: var(--card-fg-color, #171717);
  font-size: 13px;
  line-height: 1.3;

  > div {
    border-radius: 4px;
    background: var(--card-bg-color, white);
    box-shadow:
      0 0 0 1px var(--card-border-color, #ccc),
      0 6px 18px rgb(0 0 0 / 16%);
  }
`

// Without popovers the layer is an ordinary fixed element. The attribute alone would hide it.
const hasPopover = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype

/**
 * Something that opens beside a control. It uses the browser's top layer, because the Studio's
 * scrolling panes would cut it off, and stays a child of the field, so it keeps the theme.
 */
function Floating({
  anchor,
  side,
  children,
}: {
  anchor: RefObject<HTMLElement | null>
  side: 'above' | 'below'
  children: ReactNode
}) {
  const layer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = layer.current
    if (!element) return undefined
    if (hasPopover) element.showPopover()
    const place = () => {
      const box = anchor.current?.getBoundingClientRect()
      if (!box) return
      const {offsetWidth: width, offsetHeight: height} = element
      const above = box.top - height
      const fits = {above: above >= 0, below: box.bottom + height <= window.innerHeight}
      const other = side === 'above' ? 'below' : 'above'
      const chosen = fits[side] || !fits[other] ? side : other
      const left = side === 'above' ? box.left + (box.width - width) / 2 : box.right - width
      element.style.top = `${chosen === 'above' ? above : box.bottom}px`
      element.style.left = `${Math.max(4, Math.min(left, window.innerWidth - width - 4))}px`
    }
    place()
    const passive = {capture: true, passive: true}
    window.addEventListener('scroll', place, passive)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, passive)
      window.removeEventListener('resize', place)
      if (hasPopover) element.hidePopover()
    }
  }, [anchor, side])
  return (
    <Layer popover={hasPopover ? 'manual' : undefined} ref={layer}>
      {children}
    </Layer>
  )
}

const TipAnchor = styled.span`
  display: inline-flex;
  flex: none;
`

const appear = keyframes`
  from {
    opacity: 0;
  }
`

const TipText = styled.div`
  padding: 6px 8px;
  /* A pause, so that crossing the bar with the pointer does not flash one tip after another. */
  animation: ${appear} 80ms 300ms both;
`

/** Extra words for the eye only. The control inside carries its full name for a screen reader. */
export function Tip({text, children}: {text: string | undefined; children: ReactNode}) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <TipAnchor
      ref={anchor}
      onPointerEnter={(event) => setOpen(event.pointerType === 'mouse')}
      onPointerLeave={() => setOpen(false)}
      onPointerDown={() => setOpen(false)}
      onFocus={(event) => setOpen(event.target.matches(':focus-visible'))}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open || !text) return
        // Only the tip closes, not a Studio dialog around the field.
        event.stopPropagation()
        setOpen(false)
      }}
    >
      {children}
      {open && text && (
        <Floating anchor={anchor} side="above">
          <TipText aria-hidden>{text}</TipText>
        </Floating>
      )}
    </TipAnchor>
  )
}

export type MenuEntry = {
  key: string
  label: string
  /** Why the entry is switched off. */
  reason?: string
  critical?: boolean
}

const MenuList = styled.div`
  box-sizing: border-box;
  min-width: 180px;
  padding: 4px;

  button {
    display: grid;
    justify-content: start;
    justify-items: start;
    gap: 6px;
    width: 100%;
    padding: 9px 8px;
    text-align: left;
  }
  button:focus {
    background: color-mix(in srgb, currentColor 8%, transparent);
    outline: none;
  }
  button:focus-visible {
    outline: 2px solid var(--card-focus-ring-color, currentColor);
    outline-offset: -2px;
  }
  button[data-critical] {
    color: var(--card-badge-critical-fg-color, #b5210f);
  }
  small {
    font-size: 11px;
    font-weight: 400;
  }
  hr {
    height: 1px;
    margin: 4px 0;
    border: 0;
    background: var(--card-border-color, #ccc);
  }
`

/** The "…" button and its menu, with the keys of a native menu. */
export function MoreMenu({
  entries,
  select,
  buttonRef,
}: {
  entries: MenuEntry[]
  select: (key: string) => void
  buttonRef: RefObject<HTMLButtonElement | null>
}) {
  const id = useId()
  const anchor = useRef<HTMLSpanElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<'first' | 'last' | null>(null)
  const items = () => Array.from(list.current?.querySelectorAll('button') ?? [])

  useEffect(() => {
    if (open)
      items()
        .at(open === 'first' ? 0 : -1)
        ?.focus()
  }, [open])

  function close() {
    setOpen(null)
    buttonRef.current?.focus()
  }

  function move(event: KeyboardEvent) {
    const all = items()
    const current = all.findIndex((item) => item === document.activeElement)
    const next = {
      ArrowDown: (current + 1) % all.length,
      ArrowUp: (current - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[event.key]
    if (next !== undefined) {
      event.preventDefault()
      all[next].focus()
    } else if (event.key === 'Escape') {
      // Only the menu closes, not a Studio dialog around the field.
      event.stopPropagation()
      close()
    } else if (event.key === 'Tab') {
      close()
    } else if (/^\S$/.test(event.key) && !event.metaKey && !event.ctrlKey) {
      const later = [...all.slice(current + 1), ...all.slice(0, current + 1)]
      later
        .find((item) => item.textContent.toLowerCase().startsWith(event.key.toLowerCase()))
        ?.focus()
    }
  }

  return (
    <TipAnchor
      ref={anchor}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null)
      }}
      // Safari moves the focus off the menu on mouse down, which would close it before the click.
      onMouseDown={(event) => open && event.preventDefault()}
    >
      <Button
        ref={buttonRef}
        type="button"
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={Boolean(open)}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close() : setOpen('first'))}
        onKeyDown={(event) => {
          if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
          event.preventDefault()
          setOpen(event.key === 'ArrowDown' ? 'first' : 'last')
        }}
      >
        <Icon name="more" />
      </Button>
      {open && (
        <Floating anchor={anchor} side="below">
          <MenuList id={id} ref={list} role="menu" aria-label="More" onKeyDown={move}>
            {entries.map((entry, index) => (
              <div key={entry.key} role="none">
                {entry.critical && index > 0 && <hr />}
                <Button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-disabled={entry.reason ? true : undefined}
                  data-critical={entry.critical}
                  onClick={() => {
                    if (entry.reason) return
                    close()
                    select(entry.key)
                  }}
                >
                  {entry.label}
                  {entry.reason && <small>{entry.reason}</small>}
                </Button>
              </div>
            ))}
          </MenuList>
        </Floating>
      )}
    </TipAnchor>
  )
}
