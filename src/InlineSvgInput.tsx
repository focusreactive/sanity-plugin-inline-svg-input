import {useEffect, useRef, type ChangeEvent} from 'react'
import {set, unset, type StringInputProps} from 'sanity'
import {css, styled} from 'styled-components'

import {readSvgFile, sanitizeSvg} from './svg'

const Container = styled.div`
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
  min-height: 250px;
  border: 1px solid var(--card-border-color);
  border-radius: 3px;
  position: relative;
  container-type: inline-size;

  &:focus-within {
    border-color: var(--card-focus-ring-color);
  }

  input[type='file'] {
    opacity: 0;
    z-index: -1;
    position: absolute;
  }

  input[type='file']:focus + label {
    outline: 2px solid;
  }

  input[type='file']:disabled + label,
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  * {
    box-sizing: border-box;
  }
`

const SvgWrapper = styled.div`
  display: flex;
  max-height: 320px;

  /* In a narrow pane the centred image reaches under the remove button, so keep a strip free for
     it. The width is the field's, not the window's: a Studio pane can be narrow on a wide screen. */
  @container (max-width: 600px) {
    padding-top: 66px;
  }

  > div {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  svg {
    max-height: 80%;
    max-width: 80%;
    display: flex;
    margin: auto;
    width: 100%;
    height: 100%;
  }
`

const ButtonStyle = css`
  border-radius: 0.1875rem;
  font: inherit;
  outline: none;
  border: 0;
  padding: 0.85rem 1.75rem;
  margin: 0;
  color: #fff;
  cursor: pointer;
  font-size: 1rem;
  font-weight: 500;
`

const AddButton = styled.label`
  ${ButtonStyle};
  color: #fff;
  background-color: #4285f4;

  &:hover {
    background-color: #3a6fc8;
  }
`

const RemoveButton = styled.button`
  ${ButtonStyle};
  position: absolute;
  top: 10px;
  right: 10px;
  color: #fff;
  background-color: #db4437;

  &:hover {
    background-color: #b43b31;
  }
`

export const InlineSvgInput = ({id, value, onChange, focused, readOnly}: StringInputProps) => {
  const inputRef = useRef<HTMLInputElement>(null)

  const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    onChange(set(await readSvgFile(file)))
  }

  useEffect(() => {
    if (focused) inputRef.current?.focus()
  }, [focused])

  const clickedRemoveSvg = () => {
    if (confirm('Are you sure you want to remove the SVG?')) {
      onChange(unset())
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <Container>
      {/* The Studio also marks the form read-only while it opens a document, and throws away an
          upload that arrives then. A field with readOnly set would still take it. */}
      <input
        accept=".svg"
        disabled={readOnly}
        id={id}
        ref={inputRef}
        type="file"
        onChange={handleChange}
        name="inline-svg"
      />

      {!value && <AddButton htmlFor={id}>Upload SVG</AddButton>}

      {value && (
        <SvgWrapper>
          <div dangerouslySetInnerHTML={{__html: sanitizeSvg(value)}} />

          <RemoveButton type="button" disabled={readOnly} onClick={clickedRemoveSvg}>
            Remove SVG
          </RemoveButton>
        </SvgWrapper>
      )}
    </Container>
  )
}
