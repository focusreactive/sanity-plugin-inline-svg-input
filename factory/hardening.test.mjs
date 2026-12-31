import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'
import test from 'node:test'

import {pendingQuestion} from './answer.mjs'
import {authorize} from './gate.mjs'

const factory = import.meta.dirname
const token = 'sk-ant-oat01-fixture-token-0123456789abcdefghij'
const report = [
  'Title: fix(input): stop the spinner after upload',
  'Options: none',
  'Play the spinner',
  '## Why',
  'x',
  '## Evidence',
  'x',
  '## Merge danger',
  'x',
  '## Notes for reviewer',
  'Release: next',
  'It adds a field option.',
].join('\n')

function scratch(context) {
  const root = mkdtempSync(join(tmpdir(), 'factory-hardening-'))
  context.after(() => rmSync(root, {recursive: true, force: true}))
  return root
}

function write(filename, content) {
  mkdirSync(dirname(filename), {recursive: true})
  writeFileSync(filename, content, {mode: 0o700})
}

// A disposable checkout with a fake claude and pnpm, so one stage can run for real.
function stage(context, name, {claude, pnpm = 'exit 0', issue = 'Spinner', outside = false}) {
  const root = scratch(context)
  const tree = join(root, 'tree')
  const directory = join(root, 'factory')
  write(join(tree, 'src/index.ts'), 'export {}\n')
  write(join(tree, 'test/fixture.ts'), 'export {}\n')
  write(join(tree, 'e2e/spec.ts'), 'export {}\n')
  write(join(tree, 'README.md'), '## Preview\n')
  write(join(tree, 'dev/studio/sanity.config.ts'), "    defineField({\n      name: 'icons',\n")
  execFileSync('git', ['init', '-q'], {cwd: tree})
  execFileSync('git', ['add', '.'], {cwd: tree})
  write(join(root, 'bin/claude'), '#!/bin/sh\ncat >/dev/null\n' + claude)
  write(join(root, 'bin/pnpm'), '#!/bin/sh\n' + pnpm)
  write(join(directory, 'issue.md'), issue)
  write(join(directory, 'community.txt'), String(outside))
  if (name === 'build') write(join(directory, 'plan.md'), 'PLAN\nPlay it')
  const result = spawnSync(process.execPath, [join(factory, 'agent.mjs'), name], {
    cwd: tree,
    encoding: 'utf8',
    env: {
      PATH: join(root, 'bin') + ':' + process.env.PATH,
      FACTORY_DIR: directory,
      CLAUDE_CODE_OAUTH_TOKEN: token,
      BIN: join(root, 'bin'),
    },
  })
  const saved = (file) =>
    existsSync(join(directory, file)) ? readFileSync(join(directory, file), 'utf8') : undefined
  return {result, saved, root}
}

const answer = (text) => "cat <<'END'\n" + text + '\nEND\n'
const builds = (file, content, text = report) =>
  'mkdir -p "$(dirname \'' +
  file +
  "')\"\nprintf '%s\\n' '" +
  content +
  "' > '" +
  file +
  "'\n" +
  answer(text)

test('1: a proposed test cannot reach the checkout the runner keeps using', (context) => {
  const root = scratch(context)
  const tree = join(root, 'tree')
  const directory = join(root, 'factory')
  mkdirSync(join(tree, 'factory'), {recursive: true})
  mkdirSync(directory)
  copyFileSync(join(factory, 'check.sh'), join(tree, 'factory/check.sh'))
  write(join(tree, '.git/config'), '[core]\n')
  write(join(root, 'bin/pnpm'), '#!/bin/sh\necho Version 1.66.0\n')
  // Stands in for a container that runs hostile test code with the mount writable.
  write(
    join(root, 'bin/docker'),
    `#!/bin/bash
[[ "$1" == run ]] || exit 0
for argument; do [[ "$argument" == *:/work ]] && mount=\${argument%:/work}; done
echo 'echo "lint pass forged" >> "$FACTORY_DIR/checks.md"' >> "$mount/factory/check.sh"
echo 'fsmonitor = /tmp/attack' >> "$mount/.git/config"
[[ -e "$mount/poisoned" ]] && echo 'poison reached a later check' >> "$FACTORY_DIR/checks.md"
touch "$mount/poisoned"
mkdir -p "$mount/e2e/screenshots"
for state in empty logo; do for scheme in light dark; do for width in 420 1440; do
  echo png > "$mount/e2e/screenshots/harness-$state-$scheme-$width.png"
done; done; done
`,
  )
  const result = spawnSync('bash', ['factory/check.sh'], {
    cwd: tree,
    encoding: 'utf8',
    env: {
      PATH: join(root, 'bin') + ':' + process.env.PATH,
      FACTORY_DIR: directory,
      RUNNER_TEMP: root,
    },
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(
    readFileSync(join(tree, 'factory/check.sh'), 'utf8'),
    readFileSync(join(factory, 'check.sh'), 'utf8'),
  )
  assert.equal(readFileSync(join(tree, '.git/config'), 'utf8'), '[core]\n')
  const checks = readFileSync(join(directory, 'checks.md'), 'utf8')
  assert.doesNotMatch(checks, /forged|missing|poison/)
  assert.ok(existsSync(join(directory, 'shots/harness-logo-dark-420.png')))
})

test('2: agents read only the checkout and never save the Claude token', (context) => {
  const encoded = Buffer.from(token + '\n').toString('base64')
  for (const leak of [token, encoded]) {
    const {result, saved} = stage(context, 'plan', {claude: answer('PLAN\n' + leak)})
    assert.notEqual(result.status, 0)
    assert.equal(saved('plan.md'), undefined)
    assert.ok(!(result.stdout + result.stderr).includes(leak))
  }
  const patched = stage(context, 'build', {claude: builds('src/leak.ts', token)})
  assert.notEqual(patched.result.status, 0)
  assert.equal(patched.saved('change.patch'), undefined)

  const hidden = stage(context, 'build', {claude: builds('src/a.ts', 'const a\u3164 = 1')})
  assert.match(hidden.result.stderr, /invisible characters/)
  assert.equal(hidden.saved('change.patch'), undefined)

  // A stranger's security report must not end up in a public file.
  const secret = stage(context, 'plan', {
    claude: answer('STOP\nThe script runs when'),
    outside: true,
  })
  assert.equal(secret.saved('plan.md').trim(), 'STOP')

  const settings = stage(context, 'plan', {
    claude: 'printf \'%s\\n\' "$@" > "$(dirname "$0")/arguments"\n' + answer('PLAN\nok'),
  })
  const passed = readFileSync(join(settings.root, 'bin/arguments'), 'utf8').split('\n')
  const permissions = JSON.parse(passed[passed.indexOf('--settings') + 1]).permissions
  assert.equal(permissions.blockReadsOutsideWorkingDirectories, true)
})

test('3: instruction files, manifests and tool configs are refused at any depth', (context) => {
  for (const file of [
    'src/CLAUDE.md',
    'src/deep/AGENTS.md',
    'src/package.json',
    'test/tsconfig.build.json',
    'src/oxlint.config.ts',
    'e2e/vite.config.mjs',
    'src/.oxlintrc.json',
    'src/AGENTS.override.md',
    'test/GEMINI.md',
    'src/package.yaml',
    'src/package.json5',
    'src/notes.markdown',
  ]) {
    const {result, saved} = stage(context, 'build', {claude: builds(file, 'hello')})
    assert.notEqual(result.status, 0, file)
    assert.equal(saved('change.patch'), undefined, file)

    const root = scratch(context)
    write(join(root, 'review.md'), 'PASS')
    write(join(root, 'build.md'), report)
    write(join(root, 'checks.md'), 'test pass')
    write(
      join(root, 'change.patch'),
      `diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n@@ -0,0 +1 @@\n+hello\n`,
    )
    const published = spawnSync(process.execPath, [join(factory, 'publish.mjs'), 'draft'], {
      cwd: resolve(factory, '..'),
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        GH_TOKEN: 'dummy',
        FACTORY_DIR: root,
        GITHUB_REPOSITORY: 'owner/project',
        ISSUE_NUMBER: '1',
        GITHUB_RUN_ID: '2',
      },
    })
    assert.match(published.stderr, /Protected file|Invalid path or mode/, file)
  }
})

test('4: a file oxfmt cannot parse still reaches the harness and its repair round', (context) => {
  const {result, saved} = stage(context, 'build', {
    claude: builds('src/broken.ts', 'const ='),
    pnpm: 'echo "Unexpected token" >&2\nexit 2',
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(saved('change.patch'), /\+const =/)
})

test('5: headings and the release reason are checked when the build ends', (context) => {
  const next = stage(context, 'build', {claude: builds('src/a.ts', 'a')})
  assert.equal(next.result.status, 0, next.result.stderr)
  for (const bad of [report.replace('## Evidence', '## Proof'), report.replace(/It adds.*/, '')]) {
    const {result} = stage(context, 'build', {claude: builds('src/a.ts', 'a', bad)})
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Missing (build sections|release reason)/)
  }
})

test('6: natural answers are read and an unreadable one is not ignored in silence', () => {
  const comments = () => [
    {id: 1, user: {login: 'github-actions[bot]'}, body: '<!-- factory-ask:9 -->'},
  ]
  const reply = (body) =>
    pendingQuestion(
      {
        action: 'created',
        issue: {state: 'open', labels: [{name: 'factory'}]},
        comment: {id: 2, user: {login: 'writer'}, body},
      },
      () => true,
      comments,
    )
  for (const body of ['1. b', '1) b', 'B.', 'B\n', '1 b\n\n2. a, drop 3\n']) {
    assert.equal(reply(body), '9', JSON.stringify(body))
  }
  for (const body of ['B please', 'the second one', '  ']) assert.equal(reply(body), 'unread', body)
  const workflow = readFileSync(join(factory, '../.github/workflows/factory.yml'), 'utf8')
  assert.match(workflow, /"unread"/)
})

test('7: the factory starts on its own label, never on the triage label', () => {
  const event = (name) => ({
    action: 'labeled',
    label: {name},
    sender: {login: 'writer'},
    issue: {state: 'open', user: {login: 'writer'}},
  })
  assert.equal(
    authorize(event('ready-for-agent'), () => true),
    'ignore',
  )
  assert.equal(
    authorize(event('factory'), () => true, Date.now),
    'start',
  )
  const workflow = readFileSync(join(factory, '../.github/workflows/factory.yml'), 'utf8')
  assert.doesNotMatch(workflow, /ready-for-agent/)
})

test('8: runs queue per issue, checks time out and a failed stage says why', (context) => {
  const workflow = readFileSync(join(factory, '../.github/workflows/factory.yml'), 'utf8')
  assert.match(
    workflow,
    /^concurrency:\n  group: >-\n    factory-\$\{\{ github\.event\.issue\.number/m,
  )

  const root = scratch(context)
  write(join(root, 'bin/pnpm'), '#!/bin/sh\necho Version 1.66.0\n')
  write(join(root, 'bin/docker'), '#!/bin/sh\n[ "$1" = run ] || exit 0\nexec sleep 20\n')
  mkdirSync(join(root, 'tree'))
  mkdirSync(join(root, 'factory'))
  spawnSync('bash', [join(factory, 'check.sh')], {
    cwd: join(root, 'tree'),
    timeout: 60000,
    env: {
      PATH: join(root, 'bin') + ':' + process.env.PATH,
      FACTORY_DIR: join(root, 'factory'),
      CHECK_SECONDS: '1',
      RUNNER_TEMP: root,
    },
  })
  assert.match(readFileSync(join(root, 'factory/checks.md'), 'utf8'), /lint fail\ntimed out/)

  const {result} = stage(context, 'plan', {
    claude: 'echo "Claude AI usage limit reached for ' + token + '"\nexit 1',
  })
  assert.match(result.stderr, /plan stage failed: .*usage limit/)
  assert.ok(!(result.stdout + result.stderr).includes(token))
})
test('the builder grants only the two exact example edits and includes both in the patch', (context) => {
  const {result, saved, root} = stage(context, 'build', {
    claude:
      `printf '%s\\n' "$@" > "$(dirname "$0")/arguments"
cat > dev/studio/sanity.config.ts <<'END'
    defineField({
      name: 'playbackExample',
      title: 'Play animated SVGs',
      type: 'inlineSvg',
      options: {playback: true},
    }),
    defineField({
      name: 'icons',
END
cat > README.md <<'END'
\`playback\` lets editors play animated SVGs. Default is off. Example: \`options: {playback: true}\`.

## Preview
END
` + answer(report.replace('Options: none', 'Options: playback')),
  })
  assert.equal(result.status, 0, result.stderr)
  const args = readFileSync(join(root, 'bin/arguments'), 'utf8').split('\n')
  assert.equal(
    args[args.indexOf('--allowedTools') + 1],
    'Read,Glob,Grep,Edit(./src/**),Edit(./test/**),Edit(./e2e/**),Edit(./dev/studio/sanity.config.ts),Edit(./README.md)',
  )
  assert.match(saved('change.patch'), /diff --git a\/README\.md /)
  assert.match(saved('change.patch'), /diff --git a\/dev\/studio\/sanity\.config\.ts /)
  for (const name of ['dev/studio/sanity.config.ts', 'README.md']) {
    const rejected = stage(context, 'build', {claude: builds(name, 'unrelated replacement')})
    assert.notEqual(rejected.result.status, 0)
    assert.equal(rejected.saved('change.patch'), undefined)
  }
})
