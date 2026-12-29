import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import * as texts from './texts.mjs'

const factory = import.meta.dirname
export const people = {
  writer: {id: 1, login: 'writer', type: 'User'},
  author: {id: 50, login: 'some-author', type: 'User'},
  guest: {id: 60, login: 'guest', type: 'User'},
  robot: {id: 70, login: 'helper[bot]', type: 'Bot'},
}

// Stands in for GitHub: keeps comments, labels and runs in a file and applies the real jq filters.
const fakeGitHub = `#!/usr/bin/env node
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const file = process.env.STORE
const store = JSON.parse(fs.readFileSync(file, 'utf8'))
const args = process.argv.slice(2)
const save = () => fs.writeFileSync(file, JSON.stringify(store))
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const input = () => JSON.parse(fs.readFileSync(0, 'utf8'))
const print = (value) => {
  const filter = option('--jq')
  process.stdout.write(
    filter
      ? execFileSync('jq', ['-rc', filter], {input: JSON.stringify(value), encoding: 'utf8'})
      : JSON.stringify(value),
  )
}
if (args[0] === 'run' && args[1] === 'download') {
  const saved = store.artifacts[args[2]]
  if (!saved) process.exit(1)
  fs.cpSync(saved, option('-D'), {recursive: true})
} else if (args[0] === 'pr') {
  store.drafts.push(fs.readFileSync(0, 'utf8'))
  save()
  console.log('https://github.com/owner/project/pull/99')
} else if (args[0] === 'issue') {
  const user = {id: 9, login: 'github-actions[bot]', type: 'Bot'}
  const body = fs.readFileSync(0, 'utf8')
  store.comments.push({id: store.next++, issue: Number(args[2]), body, user, created_at: new Date().toISOString()})
  save()
} else if (args[0] === 'workflow') {
  store.dispatched.push(args)
  save()
} else {
  const target = args.find((argument) => argument.startsWith('repos/') || argument === 'graphql')
  const method = option('--method') ?? (args.includes('--input') ? 'POST' : 'GET')
  const issue = Number(/issues\\/(\\d+)\\//.exec(target)?.[1])
  if (target === 'graphql') {
    const time = (value) => value && {createdAt: value}
    const labeled = [{label: {name: 'other'}, ...time(store.edited)}, {label: {name: 'factory'}, actor: {login: 'writer'}, ...time(store.labeled)},
      {label: {name: 'factory'}, actor: {login: 'github-actions'}, ...time(store.botLabeled)}]
    print({data: {repository: {issue: {
      lastEditedAt: store.edited,
      renamed: {nodes: []},
      labeled: {nodes: store.labeled ? labeled : []},
    }}}})
  } else if (target.includes('/collaborators/')) {
    if (target.includes('/deleted/')) {
      console.error('gh: deleted is not a user (HTTP 404)')
      process.exit(1)
    }
    print({permission: target.includes('/writer/') ? 'write' : 'read'})
  } else if (target.includes('/runs')) {
    const actor = args.find((argument) => argument.startsWith('actor='))?.slice(6)
    const page = Number(args.find((argument) => argument.startsWith('page=')).slice(5))
    const found = store.runs.filter((run) => !actor || run.actor.login === actor).toReversed()
    print({workflow_runs: found.slice(100 * page - 100, 100 * page)})
  } else if (/issues\\/\\d+$/.test(target)) {
    print({...store.issue, body_text: store.shown ?? store.issue.body})
  } else if (target.includes('/labels')) {
    const current = (store.labels[issue] ??= [])
    if (method === 'POST') store.labels[issue] = [...new Set([...current, ...input().labels])]
    if (method === 'DELETE') store.labels[issue] = current.filter((l) => !target.endsWith('/' + l))
    save()
    print(store.labels[issue].map((name) => ({name})))
  } else if (target.includes('/comments')) {
    if (method === 'GET') {
      print(store.comments.filter((one) => !issue || one.issue === issue))
    } else if (method === 'PATCH') {
      store.comments.find((one) => target.endsWith('/' + one.id)).body = input().body
      save()
    } else {
      const user = {id: 9, login: 'github-actions[bot]', type: 'Bot'}
      const one = {id: store.next++, issue, body: input().body, user, created_at: new Date().toISOString()}
      store.comments.push(one)
      store.comments.push(...store.race.splice(0).map((other) => ({...one, ...other})))
      store.comments.sort((left, right) => left.id - right.id)
      save()
      print(one)
    }
  } else process.exit(1)
}
`

export function world(context) {
  const root = mkdtempSync(join(tmpdir(), 'factory-community-'))
  context.after(() => rmSync(root, {recursive: true, force: true}))
  const path = join(root, 'store')
  const initial = {
    comments: [],
    labels: {},
    runs: [],
    artifacts: {},
    drafts: [],
    dispatched: [],
    race: [],
    edited: null,
    labeled: null,
    issue: null,
    next: 1000,
  }
  writeFileSync(path, JSON.stringify(initial))
  mkdirSync(join(root, 'bin'))
  writeFileSync(join(root, 'bin/gh'), fakeGitHub, {mode: 0o700})
  let number = 0
  const store = () => JSON.parse(readFileSync(path, 'utf8'))
  const change = (update) => writeFileSync(path, JSON.stringify({...store(), ...update}))

  // Runs one GitHub event through the same scripts, in the order of factory.yml.
  function happen(payload, {judge = 'WAIT unsure', plan} = {}) {
    number += 1
    const directory = join(root, 'run-' + number)
    mkdirSync(directory)
    const {issue} = payload
    issue.labels = (store().labels[issue.number] ?? []).map((name) => ({name}))
    const event = join(root, 'event-' + number)
    const output = join(root, 'output-' + number)
    writeFileSync(event, JSON.stringify(payload))
    writeFileSync(output, '')
    const values = () =>
      Object.fromEntries(
        readFileSync(output, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => line.split('=')),
      )
    const node = (script, extra = {}) => {
      const result = spawnSync(process.execPath, [join(factory, script[0]), ...script.slice(1)], {
        cwd: root,
        encoding: 'utf8',
        env: {
          PATH: join(root, 'bin') + ':' + process.env.PATH,
          STORE: path,
          GH_TOKEN: 'dummy',
          FACTORY_DIR: directory,
          GITHUB_EVENT_PATH: event,
          GITHUB_EVENT_NAME: payload.comment ? 'issue_comment' : 'issues',
          GITHUB_OUTPUT: output,
          GITHUB_REPOSITORY: 'owner/project',
          GITHUB_RUN_ID: String(number),
          GITHUB_RUN_NUMBER: String(number),
          ISSUE_NUMBER: String(issue.number),
          AUTHOR_ID: String(issue.user.id),
          AUTHOR_LOGIN: issue.user.login,
          COMMENTER_ID: String(payload.comment?.user.id),
          DECISION: values().decision,
          COMMUNITY: values().community,
          ...extra,
        },
      })
      assert.equal(result.status, 0, result.stderr)
    }
    if (!payload.comment) {
      const title = 'Factory issue ' + issue.number + ' ' + payload.action
      const run = {run_number: number, display_title: title, actor: payload.sender}
      change({runs: [...store().runs, run]})
    }
    change({issue: store().newer ?? {title: issue.title, body: issue.body}})
    if (payload.action === 'labeled')
      change({labeled: store().approved ?? new Date().toISOString()})
    node(['gate.mjs'])
    const {decision} = values()
    if (decision === 'judge') writeFileSync(join(directory, 'judge.md'), judge + '\n')
    if (['judge', 'long', 'limit'].includes(decision)) node(['post.mjs', 'judged'])
    if (Object.hasOwn(texts.reply, decision)) node(['post.mjs', 'reply'])
    if (decision === 'start' || values().start === 'true') {
      if (plan) {
        writeFileSync(join(directory, 'plan.md'), plan)
        node(['publish.mjs', 'plan'])
      }
      cpSync(directory, join(root, 'saved-' + number), {recursive: true})
      change({artifacts: {...store().artifacts, [number]: join(root, 'saved-' + number)}})
    }
    const issueText = existsSync(join(directory, 'issue.md'))
      ? readFileSync(join(directory, 'issue.md'), 'utf8')
      : undefined
    return {decision, issueText, start: values().start === 'true', verdict: values().verdict}
  }

  const bodies = (issue = 5) =>
    store()
      .comments.filter((one) => one.issue === issue && one.user.login === 'github-actions[bot]')
      .map((one) => one.body)
  const say = (user, body, issue) => {
    const {comments, next} = store()
    const comment = {
      id: next,
      issue: issue.number,
      user,
      body,
      created_at: new Date().toISOString(),
    }
    change({comments: [...comments, comment], next: next + 1})
    return {action: 'created', issue, comment, sender: user}
  }
  return {happen, store, change, bodies, say}
}

export const newIssue = (over = {}) => ({
  number: 5,
  title: 'Upload crashes',
  body: 'Drop a file twice.',
  user: people.author,
  state: 'open',
  ...over,
})
export const opened = (issue) => ({action: 'opened', issue, sender: issue.user})
export const edited = (issue, sender = issue.user) => ({
  action: 'edited',
  changes: {body: {from: 'before'}},
  issue,
  sender,
})
export const labeled = (issue, sender = people.writer) => ({
  action: 'labeled',
  label: {name: 'factory'},
  issue,
  sender,
})
export const question = 'ASK\n1. Which one?\nA. first\nB. second\nI recommend A'
