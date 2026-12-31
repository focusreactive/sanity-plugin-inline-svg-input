import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, isAbsolute} from 'node:path'

import {questionFor} from './answer.mjs'
import {invisible, issueComments, limits, marks} from './community.mjs'
import {comment, handToTeam, reserve} from './post.mjs'
import {allowedPath, examples, proposal, reviewExamples, validateExample} from './proposal.mjs'
import * as texts from './texts.mjs'

const {
  FACTORY_DIR: directory,
  GITHUB_REPOSITORY: repository,
  ISSUE_NUMBER: issue,
  GITHUB_RUN_ID: run,
  AUTHOR_LOGIN: author,
} = process.env
const community = process.env.COMMUNITY === 'true'
const decoder = new TextDecoder('utf8', {fatal: true, ignoreBOM: true})
const limit = 2 ** 20

function check(valid, message) {
  if (!valid) throw new Error(message)
}

// Files that steer an agent, the package manager or a tool that later runs on the branch.
// Hidden files are on the list because tools read configs such as .oxlintrc.json in any folder.
// Agents read many Markdown names (AGENTS.override.md, GEMINI.md), so only known ones pass.
export const protectedFile = (name) =>
  !examples.includes(name) &&
  (/(^|\/)(\.[^/]*|package[\w.-]*\.(json5?|ya?ml)|pnpm-[\w-]+\.yaml|yarn\.lock|[tj]sconfig[\w.-]*\.json|[^/]*\.config\.[^/]+)$/i.test(
    name,
  ) ||
    (/\.(mdx?|markdown|mdown|mkdn?)$/i.test(name) && !/(^|\/)(README|ARTWORK)\.md$/.test(name)))

export function buildSections(build) {
  check(
    /release\s*:\W*(current|next|none)\b\W*\w.{3,}/i.test(build.replaceAll('*', '')),
    'Missing release reason',
  )
  const sections = build.split(/^## (Why|Evidence|Merge danger|Notes for reviewer)[ \t]*$/m)
  check(
    sections.filter((_, index) => index % 2).join(',') ===
      'Why,Evidence,Merge danger,Notes for reviewer',
    'Missing build sections',
  )
  return sections
}

function read(name, maximum) {
  const filename = join(directory, name)
  const metadata = lstatSync(filename)
  check(metadata.isFile() && metadata.nlink === 1 && metadata.size <= maximum, 'Invalid artifact')
  return readFileSync(filename)
}

function text(bytes) {
  const content = decoder.decode(bytes)
  check(!/[\p{Cc}\p{Bidi_Control}]/u.test(content.replace(/[\n\r\t]/g, '')), 'Invalid text')
  return content
}

function report(name) {
  return text(read(name, 50000)).replaceAll('\r\n', '\n').trim()
}

// Bots can parse raw commands even inside Markdown fences.
function literal(content) {
  return (
    '~~~text\n' +
    content
      .trim()
      .replaceAll('~', '～')
      .replaceAll('<', '＜')
      .replaceAll('![', '！[')
      .replaceAll('${{', '＄{{')
      .replaceAll('@', '＠')
      .replaceAll('#', '＃')
      .replaceAll('/', '／')
      .replaceAll('::', '∶∶') +
    '\n~~~'
  )
}

function command(program, args, input) {
  const result = spawnSync(program, args, {
    input,
    stdio: 'pipe',
    timeout: 120000,
    maxBuffer: 2 * limit,
  })
  // Never forward child output to the Actions command parser.
  check(result.status === 0, program + ' failed during ' + args[0])
  return result.stdout
}

function github(args, input) {
  return command('gh', [...args, '--repo', repository], input).toString()
}

function git(...args) {
  return command('git', args).toString().trim()
}

function runPage() {
  return 'https://github.com/' + repository + '/actions/runs/' + run
}

function plan() {
  if (process.env.GITHUB_EVENT_NAME === 'issue_comment') {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH))
    // The gate already checked access. Another answer can win while Opus plans.
    if (questionFor(event, () => true) !== report('question.txt')) return
  }
  const content = report('plan.md')
  check(/^(PLAN|ASK|STOP)(?=\s|:|$)/.test(content), 'Invalid plan')
  const build = () => writeFileSync(process.env.GITHUB_OUTPUT, 'verdict=build\n', {flag: 'a'})
  if (community && content.startsWith('ASK')) {
    // A question is the one text an agent writes for a stranger's issue, so it stays short.
    check(
      content.length <= 4000 && content.split(/[\r\n\u2028\u2029]/).length <= 60,
      'Question too long',
    )
    const asked = marks(issueComments(issue)).filter((one) => one.kind === 'ask').length
    if (asked >= limits.questions) {
      comment(texts.manyQuestions, 'stop')
      handToTeam()
      return
    }
  } else if (community) {
    if (content.startsWith('STOP')) {
      comment(texts.stopped('planning', runPage()), 'stop')
      handToTeam()
      return
    }
    check(content.startsWith('PLAN\n'), 'Invalid plan')
    if (report('approved-by.txt') === 'team') comment(texts.building, 'plan')
    else if (!reserve('plan', texts.building)) {
      handToTeam()
      return
    }
    build()
    return
  }
  let body = literal(content)
  if (content.startsWith('ASK')) {
    check(
      /\bA\b/i.test(content) && /\bB\b/i.test(content) && /pick|recommend|prefer/i.test(content),
      'Missing options or pick',
    )
    check(author && /^[a-z\d][a-z\d-]{0,38}$/i.test(author), 'Invalid author')
    body =
      texts.ask(author) +
      '\n\n' +
      body +
      '\n\n' +
      texts.askEnd +
      '\n\n<!-- factory-ask:' +
      run +
      ' -->'
  } else {
    body += '\n\n<!-- factory-plan -->'
  }
  github(['issue', 'comment', issue, '--body-file', '-'], body)
  if (content.startsWith('PLAN\n') && process.env.GITHUB_OUTPUT) build()
}

function changeTree(build) {
  const changes = new Map()
  git('read-tree', 'HEAD')
  const patch = read('change.patch', limit)
  check(!/^GIT binary patch/m.test(text(patch)), 'Binary patch')
  command('git', ['apply', '--cached', '--whitespace=nowarn', '-'], patch)
  // Inspect both sides of renames and deletions as Git actually staged them.
  const fields = decoder
    .decode(
      command('git', [
        'diff-index',
        '--cached',
        '--raw',
        '--no-abbrev',
        '--no-renames',
        '-z',
        'HEAD',
        '--',
      ]),
    )
    .split('\0')
  check(fields.length > 1 && fields.length <= 201 && fields.pop() === '', 'Invalid change count')
  for (let index = 0; index < fields.length; index += 2) {
    const match = /^:(100644|000000) (100644|000000) ([a-f0-9]+) ([a-f0-9]+) [AMD]$/.exec(
      fields[index],
    )
    check(match && allowedPath(fields[index + 1]), 'Invalid path or mode')
    check(!protectedFile(fields[index + 1]), 'Protected file')
    const versions = []
    for (const object of match.slice(3)) {
      if (!/^0+$/.test(object)) {
        const content = text(command('git', ['cat-file', 'blob', object]))
        versions.push(content)
        check(!invisible.test(content), 'Invisible characters')
      }
    }
    const name = fields[index + 1]
    if (examples.includes(name)) {
      check(versions.length === 2, 'Example must modify an existing file')
      changes.set(name, validateExample(name, ...versions))
    }
  }
  const problems = reviewExamples(build, changes)
  check(!problems.length, problems[0])
  return git('write-tree')
}

const ownScreenshot = /^shots(?:$|\/harness-(?:empty|logo)-(?:light|dark)-(?:420|1440)\.png$)/

function evidence() {
  git('read-tree', '--empty')
  const images = []
  let total = 0
  let entries = 0
  function visit(folder, depth) {
    check(
      depth < 10 && lstatSync(join(directory, folder)).isDirectory(),
      'Invalid screenshot directory',
    )
    for (const name of readdirSync(join(directory, folder)).sort()) {
      entries += 1
      check(entries <= 200 && /^[\w-][\w.-]*$/.test(name), 'Invalid screenshot name')
      const filename = folder + '/' + name
      // A stranger's run may only show the pictures every run makes. The others stay in its files.
      if (community && !ownScreenshot.test(filename)) continue
      if (lstatSync(join(directory, filename)).isDirectory()) {
        visit(filename, depth + 1)
        continue
      }
      const bytes = read(filename, 8 * limit)
      total += bytes.length
      check(
        total <= 64 * limit &&
          filename.endsWith('.png') &&
          bytes.subarray(0, 16).toString('hex') === '89504e470d0a1a0a0000000d49484452' &&
          bytes.subarray(-12).toString('hex') === '0000000049454e44ae426082',
        'Invalid screenshot',
      )
      const blob = command('git', ['hash-object', '-w', '--stdin'], bytes).toString().trim()
      git('update-index', '--add', '--cacheinfo', '100644', blob, filename)
      images.push(filename)
    }
  }
  visit('shots', 0)
  check(images.length, 'Missing screenshots')
  return {images, tree: git('write-tree')}
}

// GitHub refuses a long description, and by now the whole run is paid for.
function excerpt(content) {
  const characters = 4000
  if (content.length <= characters) return content
  return content.slice(0, characters) + '\n[cut here, the run keeps the full text in issue.md]'
}

function draft() {
  const review = report('review.md')
  check(/^PASS(?:\n|$)/.test(review), 'Review did not pass')
  const build = report('build.md')
  const {title, body: description} = proposal(build)
  const sections = buildSections(description)
  const branch = 'factory/' + issue + '-' + run + '-' + randomUUID()
  const changes = changeTree(build)
  const {images, tree} = evidence()
  const screenshots = git('commit-tree', tree, '-m', 'test: record screenshot evidence')
  const links = images
    .map(
      (name) =>
        '![Studio preview](https://raw.githubusercontent.com/' +
        repository +
        '/' +
        screenshots +
        '/' +
        name +
        ')',
    )
    .join('\n\n')
  const approved = community ? literal(excerpt(text(read('issue.md', limit)))) : ''
  const body = sections
    .map((section, index) => {
      if (index % 2) return '## ' + section
      if (index === 0) {
        const warning = community ? texts.communityWarning + '\n\n' : ''
        return warning + literal(section) + '\n\nCloses #' + issue
      }
      if (index === 4)
        return (
          literal(section) +
          (community ? '\n\n### The issue as it was approved\n\n' + approved : '') +
          '\n\n### Completed checks\n\n' +
          literal(report('checks.md')) +
          '\n\n### Independent review\n\n' +
          literal(review) +
          '\n\n' +
          links
        )
      return literal(section)
    })
    .join('\n\n')
  check(Buffer.byteLength(body) < 65000, 'Draft too long')
  const commit = git('commit-tree', changes, '-p', 'HEAD', '-m', title)
  git(
    'push',
    '--atomic',
    'origin',
    commit + ':refs/heads/' + branch,
    screenshots + ':refs/heads/evidence/' + branch,
  )
  const created = github(
    [
      'pr',
      'create',
      '--draft',
      '--base',
      'main',
      '--head',
      branch,
      '--title',
      title,
      '--body-file',
      '-',
    ],
    body,
  )
  // CI runs the proposed code with a network. For a stranger's issue a person reads the diff first.
  if (!community) github(['workflow', 'run', 'ci.yml', '--ref', branch])
  const number = /\/pull\/(\d+)\s*$/.exec(created)?.[1]
  check(number, 'Draft has no number')
  comment(texts.draft('https://github.com/' + repository + '/pull/' + number), 'draft')
}

function publish() {
  check(
    process.env.GH_TOKEN &&
      /^[\w-]+\/[\w.-]+$/.test(repository) &&
      [issue, run].every((value) => /^[1-9]\d*$/.test(value)) &&
      isAbsolute(directory) &&
      lstatSync(directory).isDirectory(),
    'Invalid publisher environment',
  )
  if (process.argv[2] === 'plan') {
    plan()
    return
  }
  check(process.argv[2] === 'draft', 'Unknown operation')
  const scratch = mkdtempSync(join(tmpdir(), 'publish-'))
  try {
    process.env.GIT_INDEX_FILE = join(scratch, 'index')
    process.env.GIT_CONFIG_COUNT = '1'
    process.env.GIT_CONFIG_KEY_0 = 'credential.https://github.com.helper'
    process.env.GIT_CONFIG_VALUE_0 = '!gh auth git-credential'
    process.env.GIT_AUTHOR_NAME = 'github-actions[bot]'
    process.env.GIT_COMMITTER_NAME = process.env.GIT_AUTHOR_NAME
    process.env.GIT_AUTHOR_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com'
    process.env.GIT_COMMITTER_EMAIL = process.env.GIT_AUTHOR_EMAIL
    draft()
  } finally {
    rmSync(scratch, {recursive: true, force: true})
  }
}

if (import.meta.main) {
  try {
    publish()
  } catch (error) {
    const reason = /^[a-zA-Z ]+$/.test(error.message) ? error.message : 'Publisher rejected input'
    console.error('::error::publish ' + process.argv[2] + ' failed: ' + reason)
    process.exitCode = 1
  }
}
