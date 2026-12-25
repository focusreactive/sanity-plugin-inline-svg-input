import {useEffect, useRef, useMemo, useState} from 'react'
import {styled} from 'styled-components'

import {editDrawing, geometryError, previewDraft, visualFields} from './svgDraft'

const Panel = styled.div`
  padding: 12px;
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
  font-size: 0.875rem;
  color: var(--card-fg-color, inherit);
  border: 1px solid var(--card-border-color, currentColor);
  border-radius: 4px;
  img {
    width: 100%;
    height: 180px;
    object-fit: contain;
    background: color-mix(in srgb, currentColor 5%, transparent);
  }
  label {
    display: grid;
    gap: 6px;
  }
  input,
  textarea,
  button {
    background: transparent;
    color: inherit;
    border: 1px solid var(--card-border-color, currentColor);
    border-radius: 4px;
    padding: 8px;
    font: inherit;
    min-width: 0;
  }
  textarea {
    font-family: monospace;
    resize: vertical;
  }
  div {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  input[type='color'] {
    height: 36px;
    width: 60px;
    padding: 2px;
    cursor: pointer;
  }
  button {
    cursor: pointer;
    padding: 8px 14px;
  }
  button:first-child {
    background: var(--card-fg-color, #171717);
    color: var(--card-bg-color, white);
  }
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

export function SvgEditor({
  original,
  mode,
  apply,
  cancel,
}: {
  original: string
  mode: 'edit' | 'editCode'
  apply: (markup: string) => void
  cancel: () => void
}) {
  const [code, setCode] = useState(original)
  const initialFields = useMemo(() => visualFields(original), [original])
  const [fields, setFields] = useState(initialFields)
  const markup = useMemo(
    () => (mode === 'editCode' ? code : editDrawing(original, fields)),
    [mode, code, original, fields],
  )
  const error = useMemo(() => geometryError(markup), [markup])
  const preview = useMemo(() => previewDraft(markup, error), [markup, error])
  const titleField = useRef<HTMLInputElement>(null)
  const codeField = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    ;(titleField.current ?? codeField.current)?.focus()
  }, [])
  return (
    <Panel
      onPaste={(event) => event.stopPropagation()}
      onDrop={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      {preview ? (
        <img alt="Draft preview" src={preview} />
      ) : (
        <span role="alert">
          {error ??
            'Enter a complete SVG with supported elements. Scripts, styles and external links are blocked.'}
        </span>
      )}
      {mode === 'editCode' ? (
        <label>
          SVG code
          <textarea
            ref={codeField}
            rows={10}
            spellCheck={false}
            value={code}
            onChange={(event) => setCode(event.currentTarget.value)}
          />
        </label>
      ) : (
        <>
          <label>
            Title
            <input
              ref={titleField}
              type="text"
              value={fields.title}
              onChange={(event) => setFields({...fields, title: event.currentTarget.value})}
            />
          </label>
          <div>
            {fields.colors.map((color, index) => (
              <label key={initialFields.colors[index]}>
                Color {index + 1}
                <input
                  type="color"
                  value={color}
                  onChange={(event) => {
                    const colors = fields.colors.slice()
                    colors[index] = event.currentTarget.value
                    setFields({...fields, colors})
                  }}
                />
              </label>
            ))}
          </div>
        </>
      )}
      <div>
        <button
          type="button"
          disabled={!preview}
          onClick={() => {
            if (preview) apply(markup)
          }}
        >
          Apply
        </button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </Panel>
  )
}
