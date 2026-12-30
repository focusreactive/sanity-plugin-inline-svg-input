import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import type {StringInputProps} from 'sanity'

import {applyPatches} from '../dev/harness/applyPatches'
import {InlineSvgPreviewItem} from '../src'
import {InlineSvgInput} from '../src/InlineSvgInput'

export type FieldSetup = {
  value?: string
  options?: Record<string, boolean>
  readOnly?: boolean
  width?: number
}

function Field({value: initialValue, options, readOnly}: FieldSetup) {
  const [value, setValue] = useState<string | undefined>(initialValue)
  const [patches, setPatches] = useState(0)
  const props = {
    id: 'mounted-field',
    value,
    readOnly,
    onChange: (patch: Parameters<StringInputProps['onChange']>[0]) => {
      setPatches((count) => count + 1)
      setValue((current) => applyPatches(current, patch))
    },
    schemaType: {name: 'inlineSvg', jsonType: 'string', options: options ?? {playback: true}},
  } as unknown as StringInputProps

  return (
    <>
      <InlineSvgInput {...props} />
      <output data-testid="patch-count" hidden>
        {patches}
      </output>
      <pre data-testid="mounted-value" hidden>
        {value}
      </pre>
    </>
  )
}

/** The harness cannot pass field options, so browser tests mount their own field beside it. */
export function mountField(setup: FieldSetup) {
  const host = document.createElement('div')
  host.dataset.testid = 'mounted'
  if (setup.width) host.style.width = `${setup.width}px`
  document.querySelector('[data-testid="field"]')?.after(host)
  createRoot(host).render(<Field {...setup} />)
}

/** Drawings in one React root, as in a Studio. The last one always stands in the same place. */
export function mountDrawings(values: string[], place: 'field' | 'list') {
  const host = document.createElement('div')
  document.body.append(host)
  createRoot(host).render(
    values.map((value, index) => (
      <div
        key={value}
        data-testid="mounted"
        style={{
          position: 'fixed',
          top: 0,
          left: (values.length - 1 - index) * 620,
          width: 600,
          background: 'white',
        }}
      >
        {place === 'field' ? (
          <Field value={value} options={{}} />
        ) : (
          <InlineSvgPreviewItem icon={value} title="Drawing" />
        )}
      </div>
    )),
  )
}
