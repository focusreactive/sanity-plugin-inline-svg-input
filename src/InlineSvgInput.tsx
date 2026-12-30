import {useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from 'react'
import {set, unset, useClient, type SanityClient, type StringInputProps} from 'sanity'
import {styled} from 'styled-components'

import {Button} from './controls'
import {formatComparison, formatSize, warningThreshold} from './fileSize'
import {inspectSvg, readSvgFile} from './svg'
import {optimizeSvg, withTextColor} from './svgActions'
import {useSvgBackground} from './svgBackground'
import {previewDraft} from './svgDraft'
import {SvgEditor} from './SvgEditor'
import {SvgPicture, type Room, type Surface} from './SvgPicture'
import {playbackImage, preparePlayback, unstyledMarkup, useReducedMotion} from './svgPlayback'
import {SvgToolbar, type Tool} from './SvgToolbar'
import {useSvgVisibility, type TrimState} from './svgVisibility'

const Container = styled.div`
  position: relative;
  border: 1px solid var(--card-border-color, currentColor);
  border-radius: 4px;
  color: var(--card-fg-color, inherit);
  background: var(--card-bg-color, transparent);
  font-size: 13px;
  line-height: 1.4;
  overflow-wrap: anywhere;

  &:focus-within {
    border-color: var(--card-focus-ring-color, currentColor);
  }
`

/* What the field says stands under the picture, always at the same left edge. */
const Line = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 11px 12px;
  border-top: 1px solid var(--card-border-color, currentColor);

  > :first-child {
    flex: 1;
    min-width: min(180px, 100%);
  }
  &[data-tone='caution'] {
    background: var(--card-badge-caution-bg-color, transparent);
    color: var(--card-badge-caution-fg-color, inherit);
  }
  &[data-tone='critical'] {
    background: var(--card-badge-critical-bg-color, transparent);
    color: var(--card-badge-critical-fg-color, inherit);
  }
  &[data-tone='primary'] {
    background: var(--card-badge-primary-bg-color, transparent);
    color: var(--card-badge-primary-fg-color, inherit);
  }
`

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`

const Facts = styled(Line)`
  flex-direction: column;
  align-items: stretch;
  color: var(--card-muted-fg-color, inherit);
`

const Drop = styled.div`
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  background: color-mix(in srgb, var(--card-bg-color, white) 88%, transparent);
  font-weight: 500;
  outline: 2px dashed var(--card-focus-ring-color, currentColor);
  outline-offset: -6px;
  pointer-events: none;
`

function Message({
  text,
  tone,
  children,
}: {
  text: string
  tone?: 'caution' | 'critical' | 'primary'
  children?: ReactNode
}) {
  return (
    <Line data-tone={tone}>
      {tone === 'critical' ? <span role="alert">{text}</span> : <output>{text}</output>}
      {children && <Actions>{children}</Actions>}
    </Line>
  )
}

function useRoom() {
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [room, setRoom] = useState<Room>('wide')
  useLayoutEffect(() => {
    if (!element) return undefined
    const measure = () => {
      const width = element.offsetWidth
      // Zero means a hidden field group, not a narrow field.
      if (!width) return
      // The wide field is taller and can bring a scrollbar, which makes it narrow again. A few
      // pixels between the two limits stop that from repeating.
      setRoom((room) =>
        width < 270 ? 'slim' : width < (room === 'wide' ? 440 : 460) ? 'narrow' : 'wide',
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return {room, container: element, setContainer: setElement}
}

const invalid =
  'That was not a valid SVG. Choose an .svg file, or paste SVG code that starts with <svg>.'
const done = {
  edit: 'Changes applied.',
  editCode: 'Changes applied.',
  textColor: 'The icon now takes the color of the text around it.',
  optimize: 'File size reduced.',
}
const repairs = {
  fixedSize: {
    warning: 'This SVG may not resize on your site.',
    action: 'Make it resize',
    done: 'The SVG can resize now.',
  },
  tiny: {
    warning:
      'Most of this SVG is empty space. On your site it may look tiny, as in the small boxes.',
    action: 'Trim empty space',
    done: 'Empty space trimmed.',
  },
}

const refused = 'Not possible in this file'
const trimReasons: Record<TrimState, string | undefined> = {
  measuring: 'Checking the file',
  moving: 'Not possible in a moving file',
  unknown: 'Could not check this file',
  fixedSize: 'Make it resize first',
  filled: 'No empty space to cut',
  refused,
  ready: undefined,
}

const unbroken = (dimensions: string) => dimensions.replaceAll(' ', '\u00a0')

/** The control that takes the focus back when the button that was pressed is gone. */
type Origin = Tool['key'] | 'background' | 'file'

type Change = {
  id: string
  original: string
  markup: string
  origin: Origin
  done: string
}

export function InlineSvgInput(props: StringInputProps) {
  // The standalone preview harness has no Studio provider.
  return Object.hasOwn(props, 'renderDefault') ? <StudioInput {...props} /> : <Input {...props} />
}

function StudioInput(props: StringInputProps) {
  const client = useClient({apiVersion: '2025-02-19'})
  return <Input {...props} backgroundClient={client} />
}

const Input = ({
  backgroundClient,
  id,
  value,
  onChange,
  focused,
  readOnly,
  schemaType,
}: StringInputProps & {backgroundClient?: SanityClient}) => {
  const fieldOptions = schemaType.options
  const options = {
    edit: fieldOptions && 'edit' in fieldOptions && fieldOptions.edit === true,
    editCode: fieldOptions && 'editCode' in fieldOptions && fieldOptions.editCode === true,
    optimize: fieldOptions && 'optimize' in fieldOptions && fieldOptions.optimize === true,
    currentColor:
      fieldOptions && 'currentColor' in fieldOptions && fieldOptions.currentColor === true,
    playback: Boolean(fieldOptions && 'playback' in fieldOptions && fieldOptions.playback === true),
  }
  const [editing, setEditing] = useState<{
    mode: 'edit' | 'editCode'
    id: string
    original: string
    surface: Surface
    color: string
  } | null>(null)
  const [comparison, setComparison] = useState<{
    id: string
    original: string
    markup: string
    bytes: number
  } | null>(null)
  if (
    comparison &&
    (comparison.id !== id || comparison.original !== value || readOnly || options.optimize !== true)
  )
    setComparison(null)
  const {room, container, setContainer} = useRoom()
  const inputRef = useRef<HTMLInputElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<Origin | null>(null)
  const [dragging, setDragging] = useState(false)
  const canEditVisually = useMemo(
    () => options.edit && !readOnly && value && Boolean(previewDraft(value)),
    [options.edit, readOnly, value],
  )
  const revision = useRef(0)
  const [error, setError] = useState<{id: string; value?: string; message: string} | null>(null)
  if (error && (error.id !== id || error.value !== value || readOnly)) setError(null)
  const metadata = useMemo(() => (value ? inspectSvg(value) : null), [value])
  const textColor = useMemo(
    () =>
      value && metadata && !readOnly && options.currentColor === true ? withTextColor(value) : null,
    [value, metadata, readOnly, options.currentColor],
  )
  const [pending, setPending] = useState<Change | null>(null)
  if (pending && (readOnly || id !== pending.id || value !== pending.original)) setPending(null)
  // It outlives a moment without a connection, in which the Studio locks the document.
  const [applied, setApplied] = useState<Change | null>(null)
  if (applied && (id !== applied.id || (value !== applied.original && value !== applied.markup)))
    setApplied(null)
  const last = applied?.markup === value ? applied : null
  const repaired = pending?.markup
  const newDimensions = useMemo(
    () => (repaired ? inspectSvg(repaired)?.dimensions : undefined),
    [repaired],
  )
  const displayed = pending?.markup ?? comparison?.markup ?? value
  const {background, setBackground, carryBackground, failed} = useSvgBackground(
    backgroundClient,
    value,
    readOnly,
  )
  const visibility = useSvgVisibility(
    editing ? undefined : displayed,
    false,
    background,
    options.playback,
  )
  const surface = {...visibility.attributes, 'data-background': background}
  const problem = visibility.problem ? repairs[visibility.problem] : null
  const animation = useMemo(
    () => (options.playback && displayed ? preparePlayback(displayed) : null),
    [options.playback, displayed],
  )
  const reducedMotion = useReducedMotion()
  const plays = useRef(0)
  const [playback, setPlayback] = useState<{
    id: string
    markup: string | undefined
    play: number
    blocked: boolean
  } | null>(null)
  // Cleared rather than hidden, so returning to an earlier drawing never resumes it.
  if (
    playback &&
    (!options.playback ||
      editing ||
      playback.id !== id ||
      playback.markup !== displayed ||
      (reducedMotion && !playback.blocked))
  )
    setPlayback(null)
  const playing = playback && !playback.blocked ? playback : null
  const animationImage =
    playing && animation?.kind === 'playable'
      ? playbackImage(animation.root, visibility.color, playing.play)
      : null
  const [brokenStill, setBrokenStill] = useState<string>()
  const unstyled = useMemo(
    () =>
      options.playback && displayed && brokenStill === displayed ? unstyledMarkup(displayed) : null,
    [options.playback, displayed, brokenStill],
  )
  const [brokenSample, setBrokenSample] = useState<string>()
  const sampleBlocked = Boolean(displayed) && brokenSample === displayed
  const playable = animation?.kind === 'playable'
  const playbackMessage =
    animation?.kind === 'unsupported'
      ? 'This animation can’t play here. It may wait for a click or for the pointer.'
      : animation?.kind === 'script'
        ? 'This file has a script. Scripts never run here.'
        : playable && reducedMotion
          ? 'The animation is off because your computer is set to reduce motion.'
          : playback?.blocked
            ? sampleBlocked
              ? 'This Studio blocks the animation and the small sizes. You see the still picture.'
              : 'This Studio blocks the animation. You see the still picture.'
            : sampleBlocked
              ? 'This Studio blocks the small sizes.'
              : null
  useEffect(() => {
    if (focused) inputRef.current?.focus()
  }, [focused])

  // Answering a question removes the button that was pressed. The focus goes back to the tool the
  // question came from, or to the menu that holds it.
  useEffect(() => {
    const origin = returnFocus.current
    // The field is not back yet in the first pass after the edit panel closes.
    if (editing || !origin || !container) return
    returnFocus.current = null
    const control = container.querySelector<HTMLElement>(
      origin === 'background'
        ? 'button[aria-pressed=true]'
        : origin === 'file' && room !== 'slim'
          ? 'input[type=file]'
          : `:not([data-off]) > * > [data-tool=${origin}]`,
    )
    ;(control ?? moreButton.current ?? inputRef.current)?.focus()
  })

  function closeEditor() {
    returnFocus.current = editing?.mode ?? null
    setEditing(null)
  }

  useEffect(() => {
    revision.current++
  }, [id, value, readOnly, options?.optimize])

  const applyMarkup = (markup: string, source: 'edit' | 'replacement') => {
    setComparison(null)
    setPending(null)
    if (!inspectSvg(markup)) {
      setError({id, value, message: invalid})
      return
    }
    setError(null)
    if (markup !== value) setApplied(null)
    if (source === 'edit') carryBackground(markup)
    onChange(set(markup))
  }

  /** Every change a tool makes goes through here, so that each can be taken back. */
  function applyChange(change: Change) {
    revision.current++
    returnFocus.current = change.origin
    applyMarkup(change.markup, 'edit')
    if (change.markup !== change.original) setApplied(change)
  }

  const upload = async (file?: File) => {
    if (!file || readOnly) return
    // A later paste, removal or change of document supersedes an unfinished read.
    const request = ++revision.current
    let markup
    try {
      markup = await readSvgFile(file)
    } catch {
      if (request === revision.current && inputRef.current)
        setError({id, value, message: 'Could not read the file. Try another SVG.'})
      return
    }
    if (request === revision.current && inputRef.current && !inputRef.current.disabled) {
      applyMarkup(markup, 'replacement')
    }
  }

  if (editing) {
    const {mode, original} = editing
    if (readOnly || editing.id !== id || original !== value || !options[mode]) setEditing(null)
    else
      return (
        <SvgEditor
          mode={mode}
          original={original}
          surface={editing.surface}
          color={editing.color}
          cancel={closeEditor}
          apply={(markup) => {
            setEditing(null)
            applyChange({id, original, markup, origin: mode, done: done[mode]})
          }}
        />
      )
  }

  function startEditing(mode: 'edit' | 'editCode') {
    if (!value || readOnly) return
    revision.current++
    setError(null)
    setEditing({mode, id, original: value, surface, color: visibility.color})
  }

  /** The button is the one in the message, which goes away when the answer comes. */
  async function optimize(pressed?: HTMLElement) {
    if (!value || !metadata) return
    const request = ++revision.current
    setError(null)
    const original = {id, original: value, markup: value, bytes: metadata.bytes}
    try {
      const markup = await optimizeSvg(value)
      if (request !== revision.current) return
      const result = inspectSvg(markup)
      // Someone who has moved on meanwhile keeps the focus where it is.
      if (pressed && document.activeElement === pressed) returnFocus.current = 'optimize'
      if (inputRef.current)
        setComparison(
          result && result.bytes < metadata.bytes
            ? {...original, markup, bytes: result.bytes}
            : original,
        )
    } catch {
      if (request === revision.current && inputRef.current)
        setError({id, value, message: 'Could not make this SVG smaller. Try again.'})
    }
  }

  function previewRepair(origin: Origin, done: string) {
    if (!value || !visibility.repair) return
    revision.current++
    returnFocus.current = origin
    setError(null)
    setPending({id, original: value, markup: visibility.repair, origin, done})
  }

  function runTool(tool: Tool['key']) {
    if (tool === 'edit' || tool === 'editCode') startEditing(tool)
    else if (tool === 'optimize') void optimize()
    else if (tool === 'trim') previewRepair('trim', repairs.tiny.done)
    else if (value && textColor)
      applyChange({
        id,
        original: value,
        markup: textColor,
        origin: 'textColor',
        done: done.textColor,
      })
  }

  const answering = pending || comparison ? 'Choose below first' : undefined
  const tools: Tool[] = []
  if (metadata && value && !readOnly) {
    if (options.edit)
      tools.push({
        key: 'edit',
        label: 'Edit title and colors',
        short: 'Edit',
        hint: 'Title and colors',
        reason: answering ?? (canEditVisually ? undefined : refused),
      })
    if (options.editCode) tools.push({key: 'editCode', label: 'Edit code', reason: answering})
    // After use the tool stays, switched off, so that no other tool moves under the pointer.
    const matched = last?.origin === 'textColor'
    if (textColor || matched)
      tools.push({
        key: 'textColor',
        label: 'Match text color',
        reason: answering ?? (matched ? 'It takes the text color now' : undefined),
      })
    tools.push({
      key: 'trim',
      label: repairs.tiny.action,
      short: 'Trim',
      hint: 'Cut the empty space around the drawing',
      reason: answering ?? trimReasons[visibility.trim],
    })
    if (options.optimize)
      tools.push({key: 'optimize', label: 'Reduce file size', reason: answering})
  }

  const facts = metadata && [
    formatSize(metadata.bytes),
    metadata.dimensions && unbroken(metadata.dimensions),
    animation?.kind === 'static' && 'no\u00a0animation',
  ]
  const shared = Boolean(backgroundClient) && !readOnly

  return (
    <Container
      ref={setContainer}
      onDragOver={(event) => {
        event.preventDefault()
        // Dragged text or a picture from another page cannot be uploaded.
        if (!readOnly && event.dataTransfer.types.includes('Files')) setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!(
          event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
        ))
          setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        event.stopPropagation()
        setDragging(false)
        void upload(event.dataTransfer.files[0])
      }}
      onPaste={(event) => {
        if (readOnly) return
        event.preventDefault()
        event.stopPropagation()
        revision.current++
        applyMarkup(event.clipboardData.getData('text/plain'), 'replacement')
      }}
    >
      <SvgToolbar
        room={room}
        hasValue={Boolean(value)}
        readOnly={Boolean(readOnly)}
        play={
          playable && !reducedMotion
            ? {
                playing: Boolean(playing),
                toggle: () =>
                  setPlayback(
                    playing ? null : {id, markup: displayed, play: ++plays.current, blocked: false},
                  ),
              }
            : null
        }
        background={{choice: background, shared, choose: setBackground}}
        tools={tools}
        use={runTool}
        remove={() => {
          if (!confirm('Are you sure you want to remove the SVG?')) return
          revision.current++
          returnFocus.current = 'file'
          setError(null)
          onChange(unset())
        }}
        fileInput={{
          id,
          ref: inputRef,
          onChange: (event) => {
            void upload(event.currentTarget.files?.[0])
            event.currentTarget.value = ''
          },
        }}
        moreButton={moreButton}
      />
      {value && (
        <SvgPicture
          room={room}
          host={visibility.host}
          surface={surface}
          markup={unstyled ?? visibility.markup}
          sample={sampleBlocked ? null : visibility.sample}
          onSampleError={() => setBrokenSample(displayed)}
        >
          {animationImage ? (
            <img
              key="playing"
              alt="SVG animation"
              src={animationImage}
              onError={() => setPlayback(playing && {...playing, blocked: true})}
            />
          ) : unstyled === null && visibility.image ? (
            <img
              key="still"
              alt="SVG preview"
              src={visibility.image}
              onError={options.playback ? () => setBrokenStill(displayed) : undefined}
            />
          ) : null}
        </SvgPicture>
      )}
      {error && <Message tone="critical" text={error.message} />}
      {pending && (
        <Message
          tone="primary"
          text={
            'This is how it looks after the change, in the small boxes too.' +
            (metadata?.dimensions && newDimensions && newDimensions !== metadata.dimensions
              ? ` ${unbroken(metadata.dimensions)} becomes ${unbroken(newDimensions)}.`
              : '')
          }
        >
          <Button type="button" data-look="solid" onClick={() => applyChange(pending)}>
            Apply
          </Button>
          <Button
            type="button"
            data-look="outline"
            onClick={() => {
              returnFocus.current = pending.origin
              setPending(null)
            }}
          >
            Cancel
          </Button>
        </Message>
      )}
      {last && !readOnly && !pending && !comparison && (
        <Message text={last.done}>
          <Button
            type="button"
            data-look="outline"
            onClick={() => {
              revision.current++
              returnFocus.current = last.origin
              // The original has its own saved background. One that could not be saved exists only
              // here, so it stays.
              applyMarkup(last.original, failed ? 'edit' : 'replacement')
            }}
          >
            Restore original
          </Button>
        </Message>
      )}
      {comparison && metadata && (
        <Message
          tone={comparison.bytes < metadata.bytes ? 'primary' : undefined}
          text={
            comparison.bytes < metadata.bytes
              ? `${formatComparison(metadata.bytes, comparison.bytes)}. It looks the same.`
              : 'This file is as small as it gets.'
          }
        >
          {comparison.bytes < metadata.bytes && (
            <Button
              type="button"
              data-look="solid"
              onClick={() =>
                applyChange({
                  id,
                  original: comparison.original,
                  markup: comparison.markup,
                  origin: 'optimize',
                  done: done.optimize,
                })
              }
            >
              Apply
            </Button>
          )}
          <Button
            type="button"
            data-look="outline"
            onClick={() => {
              returnFocus.current = 'optimize'
              setComparison(null)
            }}
          >
            {comparison.bytes < metadata.bytes ? 'Cancel' : 'OK'}
          </Button>
        </Message>
      )}
      {failed && (
        <Message tone="caution" text={`${background} background not saved. Only you see it.`}>
          <Button
            type="button"
            data-look="outline"
            onClick={() => {
              returnFocus.current = 'background'
              setBackground(background)
            }}
          >
            Try again
          </Button>
        </Message>
      )}
      {problem && !pending && !comparison && (
        <Message tone="caution" text={problem.warning}>
          {visibility.repair && !readOnly && (
            <Button
              type="button"
              data-look="outline"
              onClick={() =>
                previewRepair(visibility.problem === 'tiny' ? 'trim' : 'file', problem.done)
              }
            >
              {problem.action}
            </Button>
          )}
        </Message>
      )}
      {metadata && metadata.bytes > warningThreshold && !pending && !comparison && (
        <Message tone="caution" text="This file is large and can slow down your site.">
          {options.optimize && !readOnly && (
            <Button
              type="button"
              data-look="outline"
              onClick={(event) => void optimize(event.currentTarget)}
            >
              Reduce file size
            </Button>
          )}
        </Message>
      )}
      {facts && (
        <Facts>
          <span>{facts.filter(Boolean).join(', ')}</span>
          {playbackMessage && <output>{playbackMessage}</output>}
          {shared && !failed && background !== 'Auto' && (
            <output>{background} background saved for everyone</output>
          )}
        </Facts>
      )}
      {dragging && <Drop>{value ? 'Drop to replace' : 'Drop to upload'}</Drop>}
    </Container>
  )
}
