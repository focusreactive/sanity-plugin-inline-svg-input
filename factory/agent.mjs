import {spawnSync} from 'node:child_process'
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {isAbsolute, join} from 'node:path'

import {invisible} from './community.mjs'
import {
  allowedPath,
  examples,
  paths,
  permissions,
  reviewExamples,
  validateExample,
} from './proposal.mjs'
import {buildSections, protectedFile} from './publish.mjs'

const stage = process.argv[2]
const directory = process.env.FACTORY_DIR
if (!directory || !isAbsolute(directory) || !['judge', 'plan', 'build', 'review'].includes(stage)) {
  throw new Error('Expected absolute FACTORY_DIR and judge, plan, build or review')
}

// Messages of this class are fixed text, safe for a public log. Never put child output in one.
class StageFailure extends Error {}
const token = process.env.CLAUDE_CODE_OAUTH_TOKEN

function refuseToken(content) {
  if (!token) return
  // Whole groups of three encode the same way whatever the model put after the token.
  const start = Buffer.from(token.slice(0, token.length - (token.length % 3)))
  const packed = content.replace(/\s/g, '')
  if (
    [token, start.toString('base64'), start.toString('base64url')].some((f) => packed.includes(f))
  )
    throw new StageFailure('the output held the Claude token and was discarded')
}

function failure(result) {
  if (result.error?.code === 'ETIMEDOUT') return 'no answer in 15 minutes'
  if (result.error) return 'claude did not run, ' + result.error.code
  const output = result.stdout + result.stderr
  if (/(usage|rate|session) limit|hit your .*limit|\b429\b/i.test(output))
    return 'usage limit reached'
  if (/authentication|oauth|api key|\/login|\b401\b/i.test(output)) return 'login rejected'
  return 'claude exit ' + result.status
}

const read = (name) => readFileSync(join(directory, name), 'utf8')
const optional = (name) => (existsSync(join(directory, name)) ? read(name) : undefined)
const save = (name, content) => writeFileSync(join(directory, name + '.md'), content + '\n')
const prompt = (name) => readFileSync(new URL('./prompts/' + name + '.md', import.meta.url), 'utf8')

function run(role, data) {
  const builder = role === 'build'
  const allowed = role === 'judge' ? [] : ['Read', 'Glob', 'Grep']
  const tools = [...allowed]
  if (builder) {
    tools.push('Edit', 'Write')
    allowed.push(...permissions)
  }
  const settings = {
    disableAllHooks: true,
    autoMemoryEnabled: false,
    permissions: {
      blockReadsOutsideWorkingDirectories: true,
      deny: [
        'Read(./.*/**)',
        'Read(./node_modules/**)',
        'Read(**/.*)',
        'Read(**/auth.json)',
        'Read(**/secrets/**)',
      ],
    },
  }
  const environment = {
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
  }
  for (const key of ['HOME', 'PATH', 'USER', 'TMPDIR', 'LANG', 'CLAUDE_CODE_OAUTH_TOKEN']) {
    if (process.env[key]) environment[key] = process.env[key]
  }
  const result = spawnSync(
    'claude',
    [
      '-p',
      '--model',
      builder ? 'sonnet' : 'opus',
      '--effort',
      'high',
      '--setting-sources',
      '',
      '--settings',
      JSON.stringify(settings),
      '--strict-mcp-config',
      '--mcp-config',
      '{"mcpServers":{}}',
      '--no-session-persistence',
      '--disable-slash-commands',
      '--permission-mode',
      'dontAsk',
      '--tools',
      tools.join(','),
      '--allowedTools',
      allowed.join(','),
      '--system-prompt',
      role === 'judge' ? prompt(role) : prompt('common') + '\n' + prompt(role),
    ],
    {env: environment, input: JSON.stringify(data), encoding: 'utf8', timeout: 900000},
  )
  if (result.status !== 0 || !result.stdout.trim())
    throw new StageFailure(role + ': ' + failure(result))
  refuseToken(result.stdout)
  return result.stdout.trim()
}

function exampleChanges() {
  const changes = new Map()
  for (const name of examples) {
    const original = spawnSync('git', ['show', ':' + name], {
      encoding: 'utf8',
      env: {PATH: process.env.PATH},
    })
    if (original.status !== 0 || !existsSync(name))
      throw new StageFailure('Missing original example file')
    const after = readFileSync(name, 'utf8')
    if (after !== original.stdout) {
      try {
        changes.set(name, validateExample(name, original.stdout, after))
      } catch (error) {
        throw new StageFailure(error.message)
      }
    }
  }
  return changes
}

function writePatch() {
  const env = {...process.env}
  delete env.CLAUDE_CODE_OAUTH_TOKEN
  const command = (program, args) => spawnSync(program, args, {env, maxBuffer: 2 ** 24})
  const git = (...args) => {
    const result = command('git', [...args, '--', ...paths])
    if (result.status !== 0) throw new StageFailure('git ' + args[0] + ' failed')
    return result.stdout
  }
  // A parse error must not stop here: format:check in the harness records the message for repair.
  command('pnpm', ['exec', 'oxfmt', '--config', 'oxfmt.config.ts', '--write', ...paths])
  exampleChanges()
  git('add', '-N')
  const patch = git('diff', '--no-ext-diff')
  if (!patch.length) throw new StageFailure('the builder changed nothing')
  refuseToken(patch.toString())
  if (
    /^\+/m.test(patch) &&
    patch
      .toString()
      .split('\n')
      .some((line) => line[0] === '+' && invisible.test(line))
  )
    throw new StageFailure('the patch adds invisible characters')
  const names = git('diff', '--name-only', '-z').toString().split('\0')
  if (names.some((name) => name && (!allowedPath(name) || protectedFile(name))))
    throw new StageFailure('the patch touches an instruction file, manifest or tool config')
  writeFileSync(join(directory, 'change.patch'), patch)
}

function main() {
  const issue = read('issue.md')
  let report
  if (stage === 'judge') {
    const page = (name) => readFileSync(name, 'utf8')
    // Whatever else the judge writes is dropped here, so its words cannot reach a public page.
    const answer = run(stage, {issue, readme: page('README.md'), glossary: page('GLOSSARY.md')})
    report = /^(GO|WAIT) [a-z-]+$/.test(answer) ? answer : 'WAIT unsure'
  } else if (stage === 'plan') {
    report = run(stage, {issue})
    if (!/^(PLAN|ASK|STOP)\n/.test(report))
      throw new StageFailure('the report did not start with PLAN, ASK or STOP')
    // Reports are public files, and a stranger's issue may describe a security problem.
    if (report.startsWith('STOP') && optional('community.txt') === 'true') report = 'STOP\n'
  } else if (stage === 'build') {
    const plan = read('plan.md')
    if (!plan.startsWith('PLAN\n')) throw new StageFailure('a plan is required')
    report = run(stage, {issue, plan, review: optional('review.md'), checks: optional('checks.md')})
  } else {
    const problems = reviewExamples(read('build.md'), exampleChanges())
    if (problems.length) {
      save('review', 'FIX\n' + problems.join('\n'))
      return
    }
    const observations = run('observe', {task: 'Upload and inspect an SVG in Studio.'})
    save('observations', observations)
    report = run(stage, {
      issue,
      observations,
      diff: read('change.patch'),
      checks: optional('checks.md'),
      plan: read('plan.md'),
      build: read('build.md'),
    })
    if (!/^(PASS|FIX|STOP)\n/.test(report))
      throw new StageFailure('the report did not start with PASS, FIX or STOP')
  }
  save(stage, report)
  if (stage !== 'build') return
  if (report.split('\n')[0] === 'STOP') throw new StageFailure('the builder returned STOP')
  try {
    buildSections(report)
  } catch (error) {
    throw new StageFailure(error.message)
  }
  writePatch()
}

try {
  main()
} catch (error) {
  const reason = error instanceof StageFailure ? error.message : (error.code ?? error.name)
  console.error('::error::' + stage + ' stage failed: ' + reason)
  process.exitCode = 1
}
