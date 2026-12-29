import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import type {StringInputProps} from 'sanity'

import {applyPatches} from '../dev/harness/applyPatches'
import {InlineSvgInput} from '../src/InlineSvgInput'

function Field({initialValue}: {initialValue: string}) {
  const [value, setValue] = useState<string | undefined>(initialValue)
  const [patches, setPatches] = useState(0)
  const props = {
    id: 'playback-field',
    value,
    onChange: (patch: Parameters<StringInputProps['onChange']>[0]) => {
      setPatches((count) => count + 1)
      setValue((current) => applyPatches(current, patch))
    },
    schemaType: {name: 'inlineSvg', jsonType: 'string', options: {playback: true}},
  } as unknown as StringInputProps

  return (
    <>
      <InlineSvgInput {...props} />
      <output data-testid="patch-count" hidden>
        {patches}
      </output>
      <pre data-testid="playback-stored" hidden>
        {value}
      </pre>
    </>
  )
}

/** The harness cannot pass field options, so browser tests mount their own field beside it. */
export function mountPlayback(value: string) {
  const host = document.createElement('div')
  host.dataset.testid = 'playback'
  document.querySelector('[data-testid="field"]')?.after(host)
  createRoot(host).render(<Field initialValue={value} />)
}
