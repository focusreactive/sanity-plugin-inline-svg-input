// Puts the test dataset back to one known state: every test document goes, the SVG library comes in.
// Usage: node dev/studio/reset.mjs (needs the SANITY_E2E_* variables, see e2e/README.md)
import {readdirSync, readFileSync} from 'node:fs'

const {
  SANITY_E2E_PROJECT_ID: project,
  SANITY_E2E_DATASET: dataset,
  SANITY_E2E_SESSION_TOKEN: token,
} = process.env
// This deletes documents, so it runs on the test dataset and nowhere else.
if (!project || !token || dataset !== 'e2e')
  throw new Error('Set SANITY_E2E_*, with the dataset named e2e')

const api = `https://${project}.api.sanity.io/v2025-02-19/data`
const headers = {'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json'}

async function call(endpoint, body) {
  const response = await fetch(`${api}/${endpoint}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${endpoint}: ${response.status} ${await response.text()}`)
  return response.json()
}

const mutate = (mutations) => call(`mutate/${dataset}?visibility=sync`, {mutations})
const read = async (query) => (await call(`query/${dataset}?perspective=raw`, {query})).result

const types = [
  'libraryPage',
  'svgAsset',
  'inlineSvgBackground',
  'inlineSvgTest',
  'iconExample',
  'editableIcon',
  'fieldWidths',
]
const strangers = (await read('array::unique(*[]._type)')).filter(
  (type) => !types.includes(type) && !type.startsWith('system.'),
)
if (strangers.length)
  throw new Error(`Unknown types in the dataset, add them to reset.mjs first: ${strangers}`)

const fixtures = new URL('../../test/fixtures/', import.meta.url)
const icons = (folder, prefix) =>
  readdirSync(new URL(folder, fixtures))
    .filter((file) => file.endsWith('.svg'))
    .map((file) => ({
      create: {
        _id: `icon-${prefix}${file.replace('.svg', '')}`,
        _type: 'editableIcon',
        name: `${prefix}${file}`,
        icon: readFileSync(new URL(folder + file, fixtures), 'utf8'),
      },
    }))
const drawings = [...icons('./', ''), ...icons('unsafe/', 'unsafe-')]
const isLarge = ({create}) => create.icon.length > 200_000
const drawing = (name) => readFileSync(new URL(name, fixtures), 'utf8')
const logo = drawing('logo.svg')
const widths = (id, title, artwork) => ({
  create: {
    _id: `widths-${id}`,
    _type: 'fieldWidths',
    title,
    wide: artwork,
    half: artwork,
    plain: artwork,
  },
})

const testDocuments = `*[_type in ${JSON.stringify(types)}]`
const before = await read(`count(${testDocuments})`)
await mutate(types.map((type) => ({delete: {query: `*[_type == "${type}"]`}})))

// The large drawings go one per request, because together they pass the request size limit.
// They go first, because the Studio lists the newest documents on top.
await Promise.all(drawings.filter(isLarge).map((large) => mutate([large])))
await mutate(drawings.filter((entry) => !isLarge(entry)))
const reference = {_type: 'svgReference', _ref: 'shared-brand-mark'}
const examples = [
  {create: {_id: 'shared-brand-mark', _type: 'svgAsset', title: 'Brand mark', artwork: logo}},
  {create: {_id: 'page-about', _type: 'libraryPage', title: 'About', header: reference}},
  {
    create: {
      _id: 'page-home',
      _type: 'libraryPage',
      title: 'Home page',
      header: reference,
      footer: reference,
    },
  },
  {create: {_id: 'example-icon', _type: 'iconExample', title: 'Logo', icon: logo}},
  {create: {_id: 'example-inline', _type: 'inlineSvgTest', title: 'Inline example', logo}},
  widths('still', 'Still logo', logo),
  widths('artboard', 'Logo with empty space', drawing('artboard-logo.svg')),
  widths('moving', 'Moving drawing', drawing('bounce.svg')),
]
await mutate(examples)

const after = await read(`count(${testDocuments})`)
if (after !== drawings.length + examples.length)
  throw new Error(`Expected ${drawings.length + examples.length}, found ${after}`)
process.stdout.write(`Removed ${before} documents, added ${after}\n`)
