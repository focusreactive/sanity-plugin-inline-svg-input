import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

import {resume} from './answer.mjs'

export function authorize(event, canWrite) {
  if (
    event.action !== 'labeled' ||
    event.label.name !== 'ready-for-agent' ||
    event.issue.state !== 'open' ||
    event.issue.pull_request ||
    !canWrite(event.sender.login)
  )
    return 'ignore'
  return canWrite(event.issue.user.login) ? 'start' : 'copy'
}

if (import.meta.main) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH))
  const canWrite = (login) => {
    const permission = execFileSync(
      'gh',
      [
        'api',
        'repos/{owner}/{repo}/collaborators/' + encodeURIComponent(login) + '/permission',
        '--jq',
        '.permission',
      ],
      {encoding: 'utf8'},
    ).trim()
    return ['write', 'maintain', 'admin'].includes(permission)
  }
  const decision = event.comment ? resume(event, canWrite) : authorize(event, canWrite)
  writeFileSync(process.env.GITHUB_OUTPUT, 'decision=' + decision + '\n', {flag: 'a'})
  if (decision === 'start' && !event.comment) {
    writeFileSync(
      join(process.env.FACTORY_DIR, 'authors.json'),
      JSON.stringify([event.issue.user.login]),
    )
    writeFileSync(
      join(process.env.FACTORY_DIR, 'issue.md'),
      event.issue.title + '\n\n' + (event.issue.body ?? ''),
    )
  }
}
