import {spawnSync} from 'node:child_process'
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {isAbsolute, join} from 'node:path'

const stage = process.argv[2]
const directory = process.env.FACTORY_DIR
if (!directory || !isAbsolute(directory) || !['plan', 'build', 'review'].includes(stage)) {
  throw new Error('Expected absolute FACTORY_DIR and plan, build or review')
}

const read = (name) => readFileSync(join(directory, name), 'utf8')
const optional = (name) => (existsSync(join(directory, name)) ? read(name) : undefined)
const save = (name, content) => writeFileSync(join(directory, name + '.md'), content + '\n')
const prompt = (name) => readFileSync(new URL('./prompts/' + name + '.md', import.meta.url), 'utf8')

function run(role, data) {
  const builder = role === 'build'
  const allowed = ['Read', 'Glob', 'Grep']
  const tools = [...allowed]
  if (builder) {
    tools.push('Edit', 'Write')
    for (const folder of ['src', 'test', 'e2e']) {
      allowed.push('Edit(./' + folder + '/**)', 'Write(./' + folder + '/**)')
    }
  }
  const settings = {
    disableAllHooks: true,
    autoMemoryEnabled: false,
    permissions: {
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
      prompt('common') + '\n' + prompt(role),
    ],
    {env: environment, input: JSON.stringify(data), encoding: 'utf8', timeout: 900000},
  )
  if (result.status !== 0 || !result.stdout.trim())
    throw new Error(role + ' failed, exit ' + result.status)
  return result.stdout.trim()
}

const issue = read('issue.md')
let report
if (stage === 'plan') {
  report = run(stage, {issue})
  if (!/^(PLAN|ASK|STOP)\n/.test(report)) throw new Error('Invalid plan')
} else if (stage === 'build') {
  const plan = read('plan.md')
  if (!plan.startsWith('PLAN\n')) throw new Error('Plan required')
  report = run(stage, {issue, plan, review: optional('review.md'), checks: optional('checks.md')})
} else {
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
  if (!/^(PASS|FIX|STOP)\n/.test(report)) throw new Error('Invalid review')
}
save(stage, report)
