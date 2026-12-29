import assert from 'node:assert/strict'
import {spawnSync, execFileSync} from 'node:child_process'
import {mkdtempSync, writeFileSync, mkdirSync, rmSync, symlinkSync, readFileSync} from 'node:fs'
const root = mkdtempSync('/tmp/factory-publish-')
const git = execFileSync('which', ['git'], {encoding: 'utf8'}).trim()
function write(name, data) {
  writeFileSync(root + '/' + name, data, {mode: 0o700})
}
write(
  'git',
  `#!/bin/sh
case " $* " in
*' push '*) echo "$*" >> "$FACTORY_DIR/log";;
*' commit-tree '*) echo "$*" >> "$FACTORY_DIR/log"; echo aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa;;
*) exec "${git}" "$@";;
esac`,
)
write(
  'gh',
  `#!/bin/sh
echo "$*" >> "$FACTORY_DIR/log"
cat >> "$FACTORY_DIR/log"
[ "$1" = pr ] && echo https://github.com/owner/project/pull/99 || echo 7`,
)
write('review.md', 'PASS\nlooks good')
write('checks.md', 'test pass\n40 passed')
write(
  'build.md',
  'Fix it\n## Why\n## Evidence\n## Merge danger\n## Notes for reviewer\nRelease: next because new feature\n@bad\n/run\nCloses #888\n![x](https://bad)',
)
write('plan.md', 'ASK\nA. first\nB. second\nPick A\n::warning::\n@bad')
mkdirSync(root + '/shots/sub', {recursive: true})
write(
  'shots/sub/sample.png',
  Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082',
    'hex',
  ),
)
function run(success, mode = 'draft', community = 'false') {
  write('log', '')
  const result = spawnSync(process.execPath, ['factory/publish.mjs', mode], {
    env: {
      PATH: root + ':' + process.env.PATH,
      GH_TOKEN: 'dummy',
      FACTORY_DIR: root,
      GITHUB_REPOSITORY: 'owner/project',
      ISSUE_NUMBER: '12',
      AUTHOR_LOGIN: 'some-author',
      COMMUNITY: community,
      GITHUB_RUN_ID: '34',
      GIT_OBJECT_DIRECTORY: root + '/objects',
      GIT_ALTERNATE_OBJECT_DIRECTORIES: execFileSync(
        git,
        ['rev-parse', '--path-format=absolute', '--git-path', 'objects'],
        {encoding: 'utf8'},
      ).trim(),
    },
  })
  assert.equal(result.status === 0, success, result.stderr.toString())
  const log = readFileSync(root + '/log', 'utf8')
  if (!success) assert.equal(log, '')
  assert.doesNotMatch(log, /@bad|::warning|\/run\b|#888|!\[x\]/)
  return log
}
mkdirSync(root + '/objects')
function patch(name, mode = '100644', data = 'hello') {
  write(
    'change.patch',
    `diff --git a/${name} b/${name}
new file mode ${mode}
--- /dev/null
+++ b/${name}
@@ -0,0 +1 @@
+${data}
`,
  )
}
try {
  assert.match(
    run(true, 'plan'),
    /^@some-author, [\s\S]*new comment.*\n\n<!-- factory-ask:34 -->$/m,
  )
  for (const status of ['PLAN', 'STOP']) {
    write('plan.md', status + '\n<!-- factory-ask:99 -->')
    const body = run(true, 'plan')
    assert.match(body, /<!-- factory-plan -->$/)
    assert.doesNotMatch(body, /<!-- factory-ask/)
  }
  for (const name of [
    '.github/workflows/x.yml',
    'src/.gitattributes',
    'src/../file',
    'test/.git/config',
    'e2e/x;touch',
  ]) {
    patch(name)
    run(false)
  }
  for (const mode of ['120000', '100755']) {
    patch('src/new.ts', mode)
    run(false)
  }
  patch('src/new.ts', '100644', 'bad\0data')
  run(false)
  patch('src/new.ts', '100644', 'a\u200Bb')
  run(false)
  patch('src/new.ts')
  const log = run(true)
  for (const token of [
    '40 passed',
    'Closes #12',
    'ci.yml',
    'raw.githubusercontent.com',
    '--draft',
    '--ref',
  ])
    assert.ok(log.includes(token), token)
  // A stranger's issue: a person reads the diff before CI runs it with a network.
  write('issue.md', 'Judged text')
  assert.throws(() => run(true, 'draft', 'true'), /Missing screenshots/)
  writeFileSync(
    root + '/shots/harness-logo-dark-420.png',
    readFileSync(root + '/shots/sub/sample.png'),
  )
  const outside = run(true, 'draft', 'true')
  assert.match(outside, /Judged text/)
  assert.equal(outside.match(/!\[Studio preview\]/g).length, 1)
  assert.doesNotMatch(outside, /ci\.yml/)
  assert.match(outside, /From a community issue/)
  assert.match(outside, /project\/pull\/99/)
  write('review.md', 'PASSING')
  run(false)
  write('review.md', 'PASS\nlooks good')
  symlinkSync('/dev/null', root + '/shots/sub/link.png')
  run(false)
} finally {
  rmSync(root, {recursive: true})
}
