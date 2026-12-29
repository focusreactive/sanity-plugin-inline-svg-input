import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

import {gh, isOver, issueComments, limits, state, used} from './community.mjs'
import * as texts from './texts.mjs'

const {
  ISSUE_NUMBER: issue,
  AUTHOR_ID: author,
  GITHUB_REPOSITORY: repository,
  FACTORY_DIR: directory,
} = process.env

const say = (name) =>
  typeof texts.wait[name] === 'function' ? texts.wait[name](repository) : texts.wait[name]

export function comment(text, marker) {
  const body = text + (marker ? '\n\n<!-- factory-' + marker + ' -->' : '')
  const path = 'repos/{owner}/{repo}/issues/' + issue + '/comments'
  return Number(gh(['api', path, '--input', '-', '--jq', '.id'], JSON.stringify({body})))
}

function rewrite(id, text, marker) {
  gh(
    ['api', '--method', 'PATCH', 'repos/{owner}/{repo}/issues/comments/' + id, '--input', '-'],
    JSON.stringify({body: text + '\n\n<!-- factory-' + marker + ' -->'}),
  )
}

export function labels({add, remove}) {
  const path = 'repos/{owner}/{repo}/issues/' + issue + '/labels'
  gh(['api', path, '--input', '-'], JSON.stringify({labels: [add]}))
  const current = JSON.parse(gh(['api', path + '?per_page=100', '--jq', '[.[].name]']))
  if (current.includes(remove)) gh(['api', '--method', 'DELETE', path + '/' + remove])
}

export function handToTeam() {
  labels({add: 'needs-triage', remove: 'factory'})
}

function waitFor(reason) {
  const last = state(issueComments(issue))
  if (last?.kind !== 'wait' || last.value !== reason) comment(say(reason), 'wait:' + reason)
  handToTeam()
}

// Two runs can both see the last free place. The comment takes it, and the later one gives it back.
export function reserve(kind, text) {
  if (isOver(used(kind, author), limits[kind])) return false
  const id = comment(text, kind + ':' + author)
  if (!isOver(used(kind, author, id), limits[kind])) return true
  rewrite(id, say('limit'), 'wait:limit')
  return false
}

export function verdict(content) {
  const match = /^(GO|WAIT) ([a-z-]+)$/.exec(content.trim())
  if (match?.[1] === 'GO' && Object.hasOwn(texts.go, match[2])) return {go: match[2]}
  if (match?.[1] === 'WAIT' && Object.hasOwn(texts.wait, match[2])) return {wait: match[2]}
  return {wait: 'unsure'}
}

const actions = {
  judged() {
    const file = join(directory, 'judge.md')
    const {go, wait} =
      process.env.DECISION === 'judge' && existsSync(file)
        ? verdict(readFileSync(file, 'utf8'))
        : {wait: verdict('WAIT ' + process.env.DECISION).wait}
    if (wait) return waitFor(wait)
    if (!reserve('go', texts.go[go])) return waitFor('limit')
    labels({add: 'factory', remove: 'needs-triage'})
    return writeFileSync(process.env.GITHUB_OUTPUT, 'start=true\n', {flag: 'a'})
  },
  reply() {
    const name = process.env.DECISION
    if (!Object.hasOwn(texts.reply, name)) throw new Error('Unknown reply')
    comment(
      texts.reply[name],
      // "stop" closes the question, so the same reply cannot be asked for again.
      {other: 'other:' + process.env.COMMENTER_ID, unread: 'unread', restart: 'stop'}[name] ??
        'note',
    )
  },
  stopped() {
    comment(texts.stopped(process.env.STAGE, process.env.RUN_URL), 'stop')
    if (process.env.COMMUNITY === 'true') handToTeam()
  },
}

if (import.meta.main) actions[process.argv[2]]()
