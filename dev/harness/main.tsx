import '@sanity/ui/styles.css'
import {Box, Card, Flex, Stack, Text, ThemeProvider} from '@sanity/ui'
import {buildTheme} from '@sanity/ui/theme'
import {StrictMode, useState} from 'react'
import {createRoot} from 'react-dom/client'
import type {StringInputProps} from 'sanity'

import {InlineSvgPreviewComponent, InlineSvgPreviewItem} from '../../src'
import {InlineSvgInput} from '../../src/InlineSvgInput'
import currentColorIcon from '../../test/fixtures/currentcolor-icon.svg?raw'
import logo from '../../test/fixtures/logo.svg?raw'
import hostile from '../../test/fixtures/unsafe/hostile.svg?raw'
import wordmark from '../../test/fixtures/wordmark.svg?raw'
import {applyPatches} from './applyPatches'

const fixtures: Record<string, string> = {logo, wordmark, hostile, icon: currentColorIcon}
const params = new URLSearchParams(window.location.search)
const scheme = params.get('scheme') === 'dark' ? 'dark' : 'light'
const initialValue = fixtures[params.get('value') ?? '']
const theme = buildTheme()

function Harness() {
  const [value, setValue] = useState<string | undefined>(initialValue)
  const [focused, setFocused] = useState(false)

  // Only the props InlineSvgInput reads are real; the rest of StringInputProps belongs to
  // the Studio form and is not used by the input.
  const inputProps = {
    id: 'logo-field',
    value,
    focused,
    onChange: (patch: Parameters<StringInputProps['onChange']>[0]) =>
      setValue((current) => applyPatches(current, patch)),
    schemaType: {name: 'inlineSvg', jsonType: 'string', title: 'Logo'},
  } as unknown as StringInputProps

  return (
    <ThemeProvider theme={theme} scheme={scheme}>
      <Card height="fill" tone="default" style={{minHeight: '100vh'}}>
        <Box padding={[3, 4, 5]} style={{maxWidth: 960, margin: '0 auto'}}>
          <Stack gap={5}>
            <Stack gap={3}>
              <Text size={1} weight="medium">
                Logo
              </Text>
              <Text size={1} muted>
                Inline SVG field, rendered by the plugin's input inside Sanity UI v4 cards, the same
                wrappers the Studio form uses.
              </Text>
              <Card data-testid="field" onFocus={() => setFocused(true)}>
                <InlineSvgInput {...inputProps} />
              </Card>
            </Stack>

            <Stack gap={3}>
              <Text size={1} weight="medium">
                Array preview (InlineSvgPreviewItem)
              </Text>
              <Card border radius={2} padding={2} data-testid="array-preview">
                <Stack gap={2}>
                  <InlineSvgPreviewItem icon={value ?? null} title="Logo" subtitle="Header" />
                  <InlineSvgPreviewItem icon={currentColorIcon} title="Star icon" />
                  <InlineSvgPreviewItem icon={null} />
                </Stack>
              </Card>
            </Stack>

            <Stack gap={3}>
              <Text size={1} weight="medium">
                Frontend render (InlineSvgPreviewComponent), icon in currentColor
              </Text>
              <Flex gap={3} align="center" data-testid="frontend-preview">
                <InlineSvgPreviewComponent
                  value={currentColorIcon}
                  style={{width: 32, height: 32, color: '#f03e2f'}}
                />
                <InlineSvgPreviewComponent
                  value={currentColorIcon}
                  style={{width: 32, height: 32, color: '#4285f4'}}
                />
                <Text size={1}>Same stored SVG, two text colours</Text>
              </Flex>
            </Stack>

            <Stack gap={3}>
              <Text size={1} weight="medium">
                Stored value
              </Text>
              <Card border radius={2} padding={3} tone="transparent">
                <pre
                  data-testid="stored-value"
                  style={{
                    margin: 0,
                    whiteSpace: 'pre-wrap',
                    fontSize: 11,
                    maxHeight: 160,
                    overflow: 'auto',
                  }}
                >
                  {value === undefined ? '(unset)' : value}
                </pre>
              </Card>
            </Stack>
          </Stack>
        </Box>
      </Card>
    </ThemeProvider>
  )
}

const root = document.querySelector('#root')
if (!root) throw new Error('Missing #root')
createRoot(root).render(
  <StrictMode>
    {params.has('gradients') ? (
      ['red', 'blue'].map((color) => (
        <InlineSvgPreviewComponent
          key={color}
          style={{width: 40, height: 40}}
          value={`<svg viewBox="0 0 1 1">
            <linearGradient id="paint"><stop stop-color="${color}"/></linearGradient>
            ${
              params.get('gradients') === 'class'
                ? '<style>.cls-1{fill:url(#paint)}</style><rect width="1" height="1" class="cls-1"/>'
                : '<rect width="1" height="1" fill="url(#paint)"/>'
            }
          </svg>`}
        />
      ))
    ) : (
      <Harness />
    )}
  </StrictMode>,
)
