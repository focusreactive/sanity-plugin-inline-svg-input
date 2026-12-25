import {useEffect, useMemo, useRef, useState} from 'react'
import {set, unset, type StringInputProps} from 'sanity'
import {styled} from 'styled-components'

import {inspectSvg, readSvgFile, sanitizeSvg} from './svg'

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

const Preview = styled.div`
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

export const InlineSvgInput = ({id, value, onChange, focused, readOnly}: StringInputProps) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const revision = useRef(0)
  const [error, setError] = useState<{id: string; value?: string; message: string} | null>(null)
  if (error && (error.id !== id || error.value !== value || readOnly)) setError(null)
  const metadata = useMemo(() => (value ? inspectSvg(value) : null), [value])
  const preview = useMemo(() => (value ? sanitizeSvg(value) : ''), [value])

  useEffect(() => {
    if (focused) inputRef.current?.focus()
  }, [focused])

  useEffect(() => {
    revision.current++
  }, [id, value, readOnly])

  const applyMarkup = (markup: string) => {
    if (!inspectSvg(markup)) {
      setError({
        id,
        value,
        message: 'Choose a valid SVG file or paste complete SVG markup starting with <svg>.',
      })
      return
    }
    setError(null)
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
      applyMarkup(markup)
    }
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
        applyMarkup(event.clipboardData.getData('text/plain'))
      }}
    >
      {value && <Preview dangerouslySetInnerHTML={{__html: preview}} />}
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
            {metadata.bytes} bytes{metadata.dimensions && ', ' + metadata.dimensions}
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
      {metadata && metadata.bytes > 100 * 1024 && (
        <p>
          Over 100 KiB. Consider optimizing this SVG because each query that includes this field
          returns the full markup.
        </p>
      )}
    </Container>
  )
}
