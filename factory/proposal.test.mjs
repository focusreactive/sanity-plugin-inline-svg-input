import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'

import {
  allowedPath,
  paths,
  permissions,
  proposal,
  readme,
  reviewExamples,
  studio,
  validateExample,
} from './proposal.mjs'
import {protectedFile} from './publish.mjs'

const build =
  'Title: feat(input): play animated svgs in the preview\nOptions: playback\n\nPlay a spinner.'
const field = `    defineField({
      name: 'playbackExample',
      title: 'Play animated SVGs',
      type: 'inlineSvg',
      options: {playback: true},
    }),
`
const paragraph =
  '`playback` lets editors play animated SVGs. Default is off. Example: `options: {playback: true}`.\n\n'

function insert(name, content, before = readFileSync(name, 'utf8')) {
  const anchor = name === studio ? "    defineField({\n      name: 'icons'," : '## Preview\n'
  return before.replace(anchor, content + anchor)
}

function validate(name, content) {
  return validateExample(name, readFileSync(name, 'utf8'), insert(name, content))
}

test('permissions, git paths and publication agree on two exact exceptions', () => {
  assert.deepEqual(paths, ['src', 'test', 'e2e', 'dev/studio/sanity.config.ts', 'README.md'])
  assert.deepEqual(permissions, [
    'Edit(./src/**)',
    'Edit(./test/**)',
    'Edit(./e2e/**)',
    'Edit(./dev/studio/sanity.config.ts)',
    'Edit(./README.md)',
  ])
  for (const name of [studio, readme, 'src/input.ts', 'test/example.svg', 'e2e/example.spec.ts']) {
    assert.ok(allowedPath(name) && !protectedFile(name), name)
  }
  for (const name of [
    'dev/studio/extra.ts',
    studio + '.bak',
    'dev/studio/Sanity.config.ts',
    'dev/README.md',
    'README.mdx',
    'package.json',
    'src/package.json',
    'test/sanity.config.ts',
    'e2e/AGENTS.md',
    '.github/workflows/ci.yml',
    'src/../README.md',
  ]) {
    assert.ok(!allowedPath(name) || protectedFile(name), name)
  }
})

test('the title describes the outcome and cannot carry commands or references', () => {
  assert.deepEqual(proposal(build).problems, [])
  assert.equal(proposal(build).body, 'Play a spinner.')
  for (const title of [
    'chore: propose changes for issue 40',
    'feat(input): make it better',
    'fix(input): fix svg issues',
    'feat(input): do svg work',
    'feat(input): update the plugin',
    'feat(input): fix the issue',
    'feat(input): play svg @team',
    'feat(input): play svg #40',
    'feat(input): play svg.',
    'feat(input): play svg ' + 'x'.repeat(60),
    'feat(input): play svg\n/run',
  ]) {
    assert.match(
      proposal('Title: ' + title + '\nOptions: none').problems.join(),
      /title|declaration/,
    )
  }
})

test('the reviewer names missing evidence and ordinary fixes need no examples', () => {
  const fields = [studio, validate(studio, field)]
  const paragraphs = [readme, validate(readme, paragraph)]
  const complete = new Map([fields, paragraphs])
  assert.deepEqual(reviewExamples(build, complete), [])
  assert.deepEqual(reviewExamples(build, new Map([fields])), ['Missing README example'])
  assert.deepEqual(reviewExamples(build, new Map([paragraphs])), ['Missing Studio field'])
  assert.deepEqual(reviewExamples(build.slice(build.indexOf('Options:')), complete), [
    'Missing or weak title',
  ])
  assert.deepEqual(
    reviewExamples(build.replace('Options: playback', 'Options: none'), new Map()),
    [],
  )
  assert.match(
    reviewExamples(
      build,
      new Map([fields, [readme, validate(readme, paragraph.replace('true', 'false'))]]),
    ).join(),
    /disagree/,
  )
})

test('only literal examples may be added or updated, without duplicates', () => {
  for (const content of [
    field + field,
    field.replace('true', 'callback()'),
    field.replace('true', 'true, extra: true'),
    field.replace('playbackExample', 'other'),
    field.replace('Play animated SVGs', 'Test'),
  ])
    assert.throws(() => validate(studio, content))
  for (const content of [
    paragraph + paragraph,
    paragraph + '![image](url)\n',
    paragraph.replace('off', '<b>off</b>'),
    paragraph.replace('Default is off. ', ''),
  ])
    assert.throws(() => validate(readme, content))
  const before = insert(studio, field)
  assert.equal(
    validateExample(
      studio,
      before,
      before.replace('Play animated SVGs', 'Preview animated SVGs'),
    ).get('playback'),
    'true',
  )
  assert.throws(() => validateExample(studio, before, readFileSync(studio, 'utf8')))
  assert.throws(() =>
    validateExample(studio, readFileSync(studio, 'utf8'), before.replace('e2e-unset', 'changed')),
  )
})
