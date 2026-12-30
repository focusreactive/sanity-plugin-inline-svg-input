import {useEffect, useRef, useMemo, useState} from 'react'
import {styled} from 'styled-components'

import {Button} from './controls'
import {editDrawing, geometryError, previewDraft, visualFields} from './svgDraft'

const Panel = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--card-border-color, currentColor);
  border-radius: 4px;
  color: var(--card-fg-color, inherit);
  font-size: 13px;
  line-height: 1.4;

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
  textarea {
    box-sizing: border-box;
    min-width: 0;
    padding: 8px;
    border: 1px solid var(--card-border-color, currentColor);
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font: inherit;
  }
  textarea {
    font-family: monospace;
    resize: vertical;
  }
`

/* The colors share one line and get narrower before they wrap, so that none drops down alone. */
const Colors = styled.fieldset`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;

  legend {
    margin-bottom: 6px;
    padding: 0;
  }
  input {
    flex: 1 1 28px;
    max-width: 60px;
    height: 32px;
    padding: 2px;
    cursor: pointer;
  }
`

const Actions = styled.div`
  display: flex;
  gap: 8px;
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
          {fields.colors.length > 0 && (
            <Colors>
              <legend>{fields.colors.length > 1 ? 'Colors' : 'Color'}</legend>
              {fields.colors.map((color, index) => (
                <input
                  key={initialFields.colors[index]}
                  type="color"
                  aria-label={`Color ${index + 1}`}
                  value={color}
                  onChange={(event) => {
                    const colors = fields.colors.slice()
                    colors[index] = event.currentTarget.value
                    setFields({...fields, colors})
                  }}
                />
              ))}
            </Colors>
          )}
        </>
      )}
      <Actions>
        <Button
          type="button"
          data-look="solid"
          disabled={!preview}
          onClick={() => {
            if (preview) apply(markup)
          }}
        >
          Apply
        </Button>
        <Button type="button" data-look="outline" onClick={cancel}>
          Cancel
        </Button>
      </Actions>
    </Panel>
  )
}
