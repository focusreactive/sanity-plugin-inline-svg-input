import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import type {StringInputProps} from 'sanity'

import {applyPatches} from '../dev/harness/applyPatches'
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
