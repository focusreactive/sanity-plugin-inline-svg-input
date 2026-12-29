import {useEffect, useMemo, useRef, useState} from 'react'
import {set, unset, useClient, type SanityClient, type StringInputProps} from 'sanity'
import {styled} from 'styled-components'

import {formatComparison, formatSize, warningThreshold} from './fileSize'
import {inspectSvg, readSvgFile} from './svg'
import {optimizeSvg, withTextColor} from './svgActions'
import {backgrounds, useSvgBackground} from './svgBackground'
import {previewDraft} from './svgDraft'
import {SvgEditor} from './SvgEditor'
import {playbackImage, preparePlayback, unstyledMarkup, useReducedMotion} from './svgPlayback'
import {backdrop, useSvgVisibility} from './svgVisibility'

const Container = styled.div`
  position: relative;
  border: 1px solid var(--card-border-color, currentColor);
  border-radius: 4px;
  color: var(--card-fg-color, inherit);
  background: var(--card-bg-color, transparent);
  font-size: 0.875rem;
  overflow-wrap: anywhere;

  &:focus-within {
    border-color: var(--card-focus-ring-color, currentColor);
  }

  p {
    margin: 0;
    padding: 0 12px 12px;
  }
`

const Surface = styled.div`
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
  &[data-sample-background='Light'] {
    background: white;
    color: #171717;
  }
  &[data-sample-background='Dark'] {
    background: #171717;
    color: white;
  }
`

const Samples = styled(Surface)`
  margin: 0;
  border: 0;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 16px;
  padding: 8px;
  font-size: 12px;
  span {
    display: flex;
    align-items: center;
    gap: 6px;
  }
`

const Preview = styled(Surface)`
  /* Derived from the surrounding Studio card, so the checkerboard follows light and dark mode
     without reading the theme in JavaScript. */
  --svg-bg-color: color-mix(in srgb, var(--card-fg-color, #171717) 7%, transparent);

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
  display: flex;
  justify-content: center;
  align-items: center;

  height: 240px;
  overflow: hidden;
  contain: paint;

  &[data-background='Light'] {
    background: white;
    color: #171717;
  }
  &[data-background='Dark'] {
    background: #171717;
    color: white;
  }

  > img,
  > svg {
    width: 90%;
    height: 85%;
  }
`

const Controls = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px;

  output {
    flex-basis: 100%;
  }

  input {
    position: absolute;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }

  label,
  button {
    background: transparent;
    border: 1px solid var(--card-border-color, currentColor);
    border-radius: 4px;
    font: inherit;
    font-weight: 500;
    color: inherit;
    padding: 8px 12px;
    cursor: pointer;
  }

  label:hover,
  button:hover {
    background: color-mix(in srgb, currentColor 7%, transparent);
  }

  button[aria-pressed='true'] {
    background: var(--card-fg-color, #171717);
    color: var(--card-bg-color, white);
  }

  input:focus-visible + label,
  button:focus-visible {
    outline: 2px solid var(--card-focus-ring-color, currentColor);
    outline-offset: 2px;
  }

  input:disabled + label,
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  span {
    margin-right: auto;
  }
`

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
  } | null>(null)
  const [comparison, setComparison] = useState<{
    id: string
    original: string
    markup: string
    bytes: number
  } | null>(null)
  if (
    comparison &&
    (comparison.id !== id ||
      comparison.original !== value ||
      readOnly ||
      options?.optimize !== true)
  )
    setComparison(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const visualButton = useRef<HTMLButtonElement>(null)
  const codeButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<'edit' | 'editCode' | null>(null)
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
  const [fix, setFix] = useState<{
    id: string
    original: string
    markup: string
    applied: boolean
  } | null>(null)
  if (
    fix &&
    (readOnly ||
      id !== fix.id ||
      (value !== fix.original && value !== fix.markup) ||
      (!fix.applied && value !== fix.original))
  )
    setFix(null)
  const pending = fix && !fix.applied ? fix : null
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
  const {warning, sample} = visibility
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
  const playbackMessage =
    animation?.kind === 'static'
      ? 'No animation found in this SVG.'
      : animation?.kind === 'unsupported'
        ? "This animation can't play here. It may need a script, a click or a hover."
        : reducedMotion
          ? 'Playback is off because your system asks for reduced motion.'
          : playback?.blocked
            ? 'Playback was blocked. The still preview is shown.'
            : null
  const surface = {...visibility.attributes, 'data-background': background, 'ref': visibility.host}
  useEffect(() => {
    if (focused) inputRef.current?.focus()
  }, [focused])

  useEffect(() => {
    if (editing || !returnFocus.current) return
    const button = returnFocus.current === 'edit' ? visualButton : codeButton
    returnFocus.current = null
    button.current?.focus()
  }, [editing])

  function closeEditor() {
    returnFocus.current = editing?.mode ?? null
    setEditing(null)
  }

  useEffect(() => {
    revision.current++
  }, [id, value, readOnly, options?.optimize])

  const applyMarkup = (markup: string, source: 'edit' | 'replacement') => {
    setComparison(null)
    setFix(null)
    if (!inspectSvg(markup)) {
      setError({
        id,
        value,
        message: 'Choose a valid SVG file or paste complete SVG markup starting with <svg>.',
      })
      return
    }
    setError(null)
    if (source === 'edit') carryBackground(markup)
    onChange(set(markup))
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
    if (readOnly || editing.id !== id || editing.original !== value || !options[editing.mode])
      setEditing(null)
    else
      return (
        <SvgEditor
          mode={editing.mode}
          original={value}
          cancel={closeEditor}
          apply={(markup) => {
            closeEditor()
            applyMarkup(markup, 'edit')
          }}
        />
      )
  }

  function startEditing(mode: 'edit' | 'editCode') {
    if (!value || readOnly) return
    revision.current++
    setError(null)
    setEditing({mode, id, original: value})
  }

  return (
    <Container
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        event.stopPropagation()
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
      {value && (
        <>
          {animationImage ? (
            <Preview {...surface}>
              <img
                key="playing"
                alt="SVG animation"
                src={animationImage}
                onError={() => setPlayback(playing && {...playing, blocked: true})}
              />
            </Preview>
          ) : unstyled !== null ? (
            <Preview {...surface} dangerouslySetInnerHTML={{__html: unstyled}} />
          ) : visibility.image ? (
            <Preview {...surface}>
              <img
                key="still"
                alt="SVG preview"
                src={visibility.image}
                onError={options.playback ? () => setBrokenStill(displayed) : undefined}
              />
            </Preview>
          ) : (
            <Preview {...surface} dangerouslySetInnerHTML={{__html: visibility.markup}} />
          )}
          {animation?.kind === 'playable' && (
            <Controls>
              <button
                type="button"
                disabled={reducedMotion}
                onClick={() =>
                  setPlayback(
                    playing ? null : {id, markup: displayed, play: ++plays.current, blocked: false},
                  )
                }
              >
                {playing ? 'Stop animation' : 'Play animation'}
              </button>
            </Controls>
          )}
          {animation && playbackMessage && (
            <p>
              <output>{playbackMessage}</output>
            </p>
          )}
          {sample && (
            <Samples
              as="fieldset"
              data-contrast={visibility?.contrast}
              data-sample-background={background}
              aria-label="Actual sizes"
            >
              {[16, 24, 32].map((size) => (
                <span key={size}>
                  <img alt="" data-svg-size={size} width={size} height={size} src={sample} />
                  {size} px
                </span>
              ))}
            </Samples>
          )}
          <Controls
            as="fieldset"
            style={{border: 0, margin: 0, minWidth: 0}}
            aria-label="Preview background"
          >
            {backgrounds.map((choice) => (
              <button
                key={choice}
                type="button"
                aria-pressed={background === choice}
                onClick={() => setBackground(choice)}
              >
                {choice}
              </button>
            ))}
          </Controls>
          {backgroundClient && !readOnly && !failed && <p>Shared for this SVG.</p>}
          {failed && <output>Could not share this background. It applies only here.</output>}
          {!comparison && warning && <p>{warning}</p>}
          {!comparison &&
            !readOnly &&
            metadata &&
            (pending ? (
              <Controls>
                <span>Preview of the fix. Check the actual sizes before applying.</span>
                <button
                  type="button"
                  onClick={() => {
                    revision.current++
                    applyMarkup(pending.markup, 'edit')
                    setFix({...pending, applied: true})
                  }}
                >
                  Apply fix
                </button>
                <button type="button" onClick={() => setFix(null)}>
                  Cancel fix
                </button>
              </Controls>
            ) : fix?.applied && fix.markup === value ? (
              <Controls>
                <button
                  type="button"
                  onClick={() => {
                    revision.current++
                    applyMarkup(fix.original, 'edit')
                  }}
                >
                  Restore original
                </button>
              </Controls>
            ) : (
              visibility?.repair && (
                <Controls>
                  <button
                    type="button"
                    onClick={() => {
                      if (visibility.repair) {
                        revision.current++
                        setError(null)
                        setFix({id, original: value, markup: visibility.repair, applied: false})
                      }
                    }}
                  >
                    {visibility.action}
                  </button>
                </Controls>
              )
            ))}
          {metadata &&
            !pending &&
            !readOnly &&
            (options?.optimize === true || textColor || options.edit || options.editCode) && (
              <Controls>
                {comparison ? (
                  <>
                    <output>
                      {comparison.bytes < metadata.bytes
                        ? formatComparison(metadata.bytes, comparison.bytes)
                        : 'No smaller version available.'}
                    </output>
                    {comparison.bytes < metadata.bytes && (
                      <button
                        type="button"
                        onClick={() => {
                          revision.current++
                          applyMarkup(comparison.markup, 'edit')
                        }}
                      >
                        Use smaller version
                      </button>
                    )}
                    <button type="button" onClick={() => setComparison(null)}>
                      Keep original
                    </button>
                  </>
                ) : (
                  <>
                    {options.edit && !canEditVisually && (
                      <span>
                        Visual editing requires a valid static SVG without styles or links.{' '}
                        {options.editCode
                          ? 'Replace the file or choose Edit code.'
                          : 'Replace the file to edit it.'}
                      </span>
                    )}
                    {canEditVisually && (
                      <button ref={visualButton} type="button" onClick={() => startEditing('edit')}>
                        Edit SVG
                      </button>
                    )}
                    {options.editCode && (
                      <button
                        ref={codeButton}
                        type="button"
                        onClick={() => startEditing('editCode')}
                      >
                        Edit code
                      </button>
                    )}
                    {options?.optimize === true && (
                      <button
                        type="button"
                        onClick={async () => {
                          const request = ++revision.current
                          setError(null)
                          const original = {
                            id,
                            original: value,
                            markup: value,
                            bytes: metadata.bytes,
                          }
                          try {
                            const markup = await optimizeSvg(value)
                            if (request !== revision.current) return
                            const result = inspectSvg(markup)
                            if (inputRef.current)
                              setComparison(
                                result && result.bytes < metadata.bytes
                                  ? {...original, markup, bytes: result.bytes}
                                  : original,
                              )
                          } catch {
                            if (request === revision.current && inputRef.current)
                              setError({
                                id,
                                value,
                                message: 'Could not optimize this SVG. Try again.',
                              })
                          }
                        }}
                      >
                        Optimize SVG
                      </button>
                    )}
                    {textColor && (
                      <button
                        type="button"
                        onClick={() => {
                          revision.current++
                          applyMarkup(textColor, 'edit')
                        }}
                      >
                        Use text color
                      </button>
                    )}
                  </>
                )}
              </Controls>
            )}
        </>
      )}
      <Controls>
        <input
          accept=".svg"
          disabled={readOnly}
          id={id}
          ref={inputRef}
          type="file"
          aria-describedby={readOnly ? undefined : id + '-hint'}
          onChange={(event) => {
            void upload(event.currentTarget.files?.[0])
            event.currentTarget.value = ''
          }}
          name="inline-svg"
        />
        <label htmlFor={id}>{value ? 'Replace SVG' : 'Upload SVG'}</label>
        {metadata && (
          <span>
            {[
              comparison && comparison.bytes < metadata.bytes ? null : formatSize(metadata.bytes),
              metadata.dimensions,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        )}
        {value && (
          <button
            type="button"
            disabled={readOnly}
            onClick={() => {
              if (!readOnly && confirm('Are you sure you want to remove the SVG?')) {
                revision.current++
                setError(null)
                onChange(unset())
              }
            }}
          >
            Remove SVG
          </button>
        )}
      </Controls>
      {!readOnly && <p id={id + '-hint'}>Drop an SVG file here or paste SVG markup.</p>}
      {error && <p role="alert">{error.message}</p>}
      {metadata && metadata.bytes > warningThreshold && (
        <p>
          Consider optimizing this SVG because each query that includes this field returns the full
          markup.
        </p>
      )}
    </Container>
  )
}
