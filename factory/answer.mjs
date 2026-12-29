import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

import {fingerprint, issueComments, marks, state} from './community.mjs'

// "1 b, drop 3", "1. b", "1) B." and a bare "B" are all answers. Nothing else reaches an agent,
// so an answer cannot carry instructions.
function readable(body) {
  const parts = body.split(/[,\n]/).map((part) => part.trim())
  const answers = parts.filter(Boolean)
  return (
    answers.length > 0 &&
    answers.length <= 20 &&
    answers.every((part) => /^((\d{1,2}\s*[.):]?\s*)?[a-z]|drop\s+\d{1,2})\.?$/i.test(part))
  )
}

export function pendingQuestion(event, canWrite, comments) {
  const {comment, issue} = event
  if (
    event.action !== 'created' ||
    comment.user.type === 'Bot' ||
    issue.pull_request ||
    issue.state !== 'open' ||
    !issue.labels.some((label) => label.name === 'factory')
  )
    return undefined
  const posted = comments()
  const latest = state(posted)
  if (latest?.kind !== 'ask' || latest.id > comment.id) return undefined
  const isAuthor = Boolean(comment.user.id) && comment.user.id === issue.user?.id
  const replied = (kind, value, after = 0) =>
    marks(posted).some((one) => one.kind === kind && one.value === value && one.id > after)
  const replies = marks(posted).filter((one) => one.kind === 'other').length
  if (!isAuthor && !canWrite(comment.user.login))
    return replied('other', String(comment.user.id)) || replies >= 10 ? undefined : 'other'
  if (readable(comment.body)) return latest.value
  return replied('unread', undefined, latest.id) ? undefined : 'unread'
}

export function questionFor(event, canWrite) {
  return pendingQuestion(event, canWrite, () => issueComments(event.issue.number))
}

export function resume(event, canWrite) {
  const directory = process.env.FACTORY_DIR
  const read = (name) => readFileSync(join(directory, name), 'utf8')
  const run = questionFor(event, canWrite)
  if (!run) return 'ignore'
  if (!/^\d+$/.test(run)) return run
  try {
    execFileSync('gh', [
      'run',
      'download',
      run,
      '-n',
      'plan-' + event.issue.number,
      '-D',
      directory,
    ])
  } catch {
    return 'restart'
  }
  const authors = JSON.parse(read('authors.json'))
  writeFileSync(join(directory, 'question.txt'), run)
  if (!authors.every(canWrite) || !read('plan.md').startsWith('ASK\n')) return 'restart'
  const outside = read('community.txt') === 'true'
  if (outside && read('fingerprint.txt') !== fingerprint(event.issue)) return 'restart'
  writeFileSync(
    join(directory, 'issue.md'),
    read('issue.md') +
      '\nPrevious question\n' +
      read('plan.md') +
      '\nAnswer\n' +
      event.comment.body.trim(),
  )
  if (!outside || event.comment.user.id !== event.issue.user.id) {
    writeFileSync(
      join(directory, 'authors.json'),
      JSON.stringify([...authors, event.comment.user.login]),
    )
  }
  return 'start'
}
